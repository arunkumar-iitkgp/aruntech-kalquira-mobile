#!/usr/bin/env node
/**
 * Bootstraps the Worker's modules for the owner CLI scripts, which run on your
 * machine (Node) rather than on Cloudflare.
 *
 * Values come from, in order: the real environment, `server/.env`, then
 * `server/.dev.vars`. A service-account *file* is inlined into the matching
 * JSON binding, which is what the Worker modules read.
 *
 * The recommended local pattern is to keep key material in JSON files OUTSIDE
 * the repository and point to them with `*_FILE` variables, instead of pasting
 * a multiline JSON private key into `.env` (which the line-based parser above
 * cannot read). The Worker itself cannot read files; production secrets live in
 * Cloudflare, never here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { configure } from '../src/lib/config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

function readEnvFile(file) {
  const values = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf('=');
    if (at < 1) continue;
    const key = trimmed.slice(0, at).trim();
    let value = trimmed.slice(at + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

const local = {
  ...readEnvFile(path.join(root, '.env')),
  ...readEnvFile(path.join(root, '.dev.vars')),
};

for (const [key, value] of Object.entries(local)) {
  if (process.env[key] === undefined) process.env[key] = value;
}

/**
 * Inline a service-account JSON file into the binding the code expects. The
 * established `GOOGLE_APPLICATION_CREDENTIALS` name still works; the `*_FILE`
 * aliases make it explicit that the value is a path, not JSON.
 */
const JSON_FILE_BINDINGS = [
  ['FIREBASE_SERVICE_ACCOUNT_JSON', 'FIREBASE_SERVICE_ACCOUNT_JSON_FILE'],
  ['FIREBASE_SERVICE_ACCOUNT_JSON', 'GOOGLE_APPLICATION_CREDENTIALS'],
  ['GOOGLE_PLAY_SERVICE_ACCOUNT_JSON', 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_FILE'],
];

for (const [binding, fileVariable] of JSON_FILE_BINDINGS) {
  const file = process.env[fileVariable];
  if (process.env[binding] || !file) continue;
  try {
    process.env[binding] = fs.readFileSync(file, 'utf8');
  } catch {
    // Do not print the path or file contents: a missing key should fail when
    // the binding is used, with the same message as a Worker misconfiguration.
    console.error(`[secrets] ${fileVariable} is set but its file could not be read.`);
  }
}

if (!process.env.FIREBASE_PROJECT_ID) {
  try {
    process.env.FIREBASE_PROJECT_ID = JSON.parse(
      process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '{}',
    ).project_id;
  } catch {
    // Left empty; the script reports it when it needs the project.
  }
}

// The Firebase web API key comes from the environment or `server/.env` only.
// No committed fallback: a key in source is a key nobody rotates. The Worker
// modules that need it already fail with a clear ConfigError when it is absent.
if (!process.env.FIREBASE_API_KEY) {
  console.error(
    '[secrets] FIREBASE_API_KEY is not set. Add it to server/.env (the public ' +
      'Firebase web API key) or export it before running this script.',
  );
}

configure(process.env);

export const ready = true;
