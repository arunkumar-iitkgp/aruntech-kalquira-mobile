import { firebaseProjectId } from './config.js';
import { ConfigError, HttpError } from './errors.js';
import { googleAccessToken, googleFetch } from './google.js';

/**
 * A small Firestore REST client for Workers.
 *
 * `firebase-admin` bundles gRPC and Node internals that do not run in a V8
 * isolate, so this module talks to the same Firestore REST API with the
 * service-account OAuth token. It deliberately mirrors the slice of the Admin
 * SDK the payment server uses, so the entitlement and parent-PIN modules read
 * the same way they did before:
 *
 *   db().collection('entitlements').doc(uid).get()      -> { exists, id, data() }
 *   db().collection('entitlements').doc(uid).set(data)  -> full write
 *   ...set(patch, { merge: true })                      -> field merge
 *   db().collection('x').where('uid', '==', uid).get()  -> { docs: [...] }
 *   db().runTransaction(async (tx) => { tx.get(ref); tx.set(ref, data) })
 */

const SCOPE = 'https://www.googleapis.com/auth/datastore';

const encodeValue = (value) => {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { nullValue: null };
    if (Number.isInteger(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) {
      return { integerValue: String(value) };
    }
    return { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === 'object') return { mapValue: { fields: encodeFields(value) } };
  return { nullValue: null };
};

function encodeFields(object) {
  const fields = {};
  for (const [key, value] of Object.entries(object ?? {})) {
    if (value === undefined) continue;
    fields[key] = encodeValue(value);
  }
  return fields;
}

const decodeValue = (value) => {
  if (!value || typeof value !== 'object') return null;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) {
    return (value.arrayValue?.values ?? []).map(decodeValue);
  }
  if ('mapValue' in value) return decodeFields(value.mapValue?.fields ?? {});
  if ('geoPointValue' in value) return value.geoPointValue;
  if ('referenceValue' in value) return value.referenceValue;
  return null;
};

function decodeFields(fields) {
  const object = {};
  for (const [key, value] of Object.entries(fields ?? {})) {
    object[key] = decodeValue(value);
  }
  return object;
}

const docIdFromName = (name) => String(name ?? '').split('/').pop();

function snapshotFromDocument(document) {
  const data = decodeFields(document?.fields ?? {});
  return {
    exists: true,
    id: docIdFromName(document.name),
    data: () => data,
  };
}

const MISSING = (id) => ({ exists: false, id, data: () => undefined });

class DocumentReference {
  constructor(db, collectionName, id) {
    this.db = db;
    this.collectionName = collectionName;
    this.id = String(id);
  }

  get path() {
    return `${this.collectionName}/${this.id}`;
  }

  get name() {
    return `${this.db.documentsRoot}/${this.path}`;
  }

  async get({ transaction = null } = {}) {
    const result = await this.db.request(`/${this.path}`, {
      method: 'GET',
      query: transaction ? { transaction } : null,
      allowMissing: true,
    });
    if (result.missing) return MISSING(this.id);
    return snapshotFromDocument(result.body);
  }

  async set(data, { merge = false } = {}) {
    const write = this.db.buildSet(this, data, { merge });
    if (write) await this.db.commit([write]);
    return this;
  }

  async delete() {
    await this.db.commit([{ delete: this.name }]);
  }
}

class Query {
  constructor(db, collectionName, filters = []) {
    this.db = db;
    this.collectionName = collectionName;
    this.filters = filters;
  }

  where(field, op, value) {
    return new Query(this.db, this.collectionName, [...this.filters, { field, op, value }]);
  }

  async get() {
    if (this.filters.length === 0) return this.db.listCollection(this.collectionName);

    const structuredQuery = {
      from: [{ collectionId: this.collectionName }],
      where:
        this.filters.length === 1
          ? fieldFilter(this.filters[0])
          : {
              compositeFilter: {
                op: 'AND',
                filters: this.filters.map(fieldFilter),
              },
            },
    };

    const result = await this.db.request(':runQuery', {
      method: 'POST',
      body: { structuredQuery },
    });
    const rows = Array.isArray(result.body) ? result.body : [];
    const docs = rows
      .filter((row) => row.document)
      .map((row) => {
        const snapshot = snapshotFromDocument(row.document);
        snapshot.ref = new DocumentReference(this.db, this.collectionName, snapshot.id);
        return snapshot;
      });
    return { docs, empty: docs.length === 0, size: docs.length };
  }
}

const OPERATORS = {
  '==': 'EQUAL',
  '!=': 'NOT_EQUAL',
  '<': 'LESS_THAN',
  '<=': 'LESS_THAN_OR_EQUAL',
  '>': 'GREATER_THAN',
  '>=': 'GREATER_THAN_OR_EQUAL',
};

function fieldFilter({ field, op, value }) {
  return {
    fieldFilter: {
      field: { fieldPath: String(field) },
      op: OPERATORS[op] ?? 'EQUAL',
      value: encodeValue(value),
    },
  };
}

class CollectionReference {
  constructor(db, name) {
    this.db = db;
    this.name = String(name);
  }

  doc(id) {
    if (!id) throw new Error(`A document id is required for ${this.name}.`);
    return new DocumentReference(this.db, this.name, id);
  }

  where(field, op, value) {
    return new Query(this.db, this.name).where(field, op, value);
  }

  async get() {
    return this.db.listCollection(this.name);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Firestore {
  constructor(projectId) {
    this.projectId = projectId;
    this.baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId,
    )}/databases/(default)/documents`;
    this.documentsRoot = `projects/${projectId}/databases/(default)/documents`;
  }

  collection(name) {
    return new CollectionReference(this, name);
  }

  async token() {
    return googleAccessToken('FIREBASE_SERVICE_ACCOUNT_JSON', [SCOPE]);
  }

  async request(path, { method = 'GET', body = null, query = null, allowMissing = false } = {}) {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
    }

    const { response, body: parsed } = await googleFetch(url.toString(), {
      method,
      token: await this.token(),
      body,
    });

    if (allowMissing && response.status === 404) return { missing: true, body: null };
    if (!response.ok) {
      throw new HttpError(
        `Firestore ${parsed?.error?.status ?? response.status}: ${
          parsed?.error?.message ?? 'request failed'
        }`,
        502,
      );
    }
    return { missing: false, body: parsed };
  }

  buildSet(ref, data, { merge = false } = {}) {
    const fields = encodeFields(data);
    if (!merge) return { update: { name: ref.name, fields } };
    const fieldPaths = Object.keys(fields);
    if (fieldPaths.length === 0) return null;
    return { update: { name: ref.name, fields }, updateMask: { fieldPaths } };
  }

  async commit(writes, transaction = null) {
    const clean = writes.filter(Boolean);
    if (clean.length === 0) return;
    await this.request(':commit', {
      method: 'POST',
      body: { writes: clean, ...(transaction ? { transaction } : {}) },
    });
  }

  async listCollection(name) {
    const docs = [];
    let pageToken = null;
    do {
      const { body } = await this.request(`/${name}`, {
        method: 'GET',
        query: { pageSize: 300, ...(pageToken ? { pageToken } : {}) },
      });
      for (const document of body?.documents ?? []) {
        const snapshot = snapshotFromDocument(document);
        snapshot.ref = new DocumentReference(this, name, snapshot.id);
        docs.push(snapshot);
      }
      pageToken = body?.nextPageToken ?? null;
    } while (pageToken);
    return { docs, empty: docs.length === 0, size: docs.length };
  }

  /**
   * Read-modify-write inside a Firestore transaction, so two devices verifying
   * the same purchase cannot lose an update. Retries a contended transaction.
   */
  async runTransaction(run) {
    let lastError = null;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const begun = await this.request(':beginTransaction', {
        method: 'POST',
        body: { options: { readWrite: {} } },
      });
      const transaction = begun.body?.transaction;
      if (!transaction) throw new HttpError('Firestore did not start the transaction.', 502);

      const writes = [];
      const tx = {
        get: (ref) => ref.get({ transaction }),
        set: (ref, data, options) => {
          const write = this.buildSet(ref, data, options ?? {});
          if (write) writes.push(write);
          return tx;
        },
        delete: (ref) => {
          writes.push({ delete: ref.name });
          return tx;
        },
      };

      try {
        const result = await run(tx);
        await this.commit(writes, transaction);
        return result;
      } catch (error) {
        lastError = error;
        const aborted = error?.status === 502 && /ABORTED|409/.test(error?.message ?? '');
        if (!aborted) throw error;
        await sleep(20 * (attempt + 1));
      }
    }

    throw lastError ?? new HttpError('Firestore transaction could not be committed.', 502);
  }
}

let cached = null;
let cachedProject = null;

/** The Firestore client for this Worker's project. */
export function firestore() {
  const projectId = firebaseProjectId();
  if (!projectId) {
    throw new ConfigError(
      'FIREBASE_PROJECT_ID is not configured, so Firestore cannot be reached.',
      { binding: 'FIREBASE_PROJECT_ID' },
    );
  }
  if (!cached || cachedProject !== projectId) {
    cached = new Firestore(projectId);
    cachedProject = projectId;
  }
  return cached;
}
