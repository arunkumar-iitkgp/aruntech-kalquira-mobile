import fs from 'node:fs';
import path from 'node:path';
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

/**
 * The service-account key never belongs in the app or in git. Supply it either:
 *   - GOOGLE_APPLICATION_CREDENTIALS=/absolute/path/to/kidsplay-...adminsdk....json
 *   - FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}' (for hosts)
 *   - application default credentials (Cloud Run / GCE)
 */
function loadCredential() {
  const inline = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (inline) return cert(JSON.parse(inline));

  const file = process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIREBASE_SERVICE_ACCOUNT;
  if (file) {
    const resolved = path.resolve(file);
    if (!fs.existsSync(resolved)) {
      throw new Error(`Firebase service account file not found: ${resolved}`);
    }
    return cert(JSON.parse(fs.readFileSync(resolved, 'utf8')));
  }

  return applicationDefault();
}

let cached;

export function adminApp() {
  if (cached) return cached;
  cached = getApps().length ? getApp() : initializeApp({ credential: loadCredential() });
  return cached;
}

export const adminAuth = () => getAuth(adminApp());

export async function findUser(identifier) {
  const auth = adminAuth();
  const value = String(identifier ?? '').trim();
  if (!value) throw new Error('Pass an email address or a Firebase uid.');

  if (value.includes('@')) return auth.getUserByEmail(value);
  try {
    return await auth.getUser(value);
  } catch {
    return auth.getUserByEmail(value);
  }
}
