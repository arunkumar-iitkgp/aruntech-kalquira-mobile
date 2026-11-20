#!/usr/bin/env node
/**
 * Bootstraps the Worker's modules for the owner CLI scripts, which run on your
 * machine (Node) rather than on Cloudflare.
 *
 * Values come from, in order: the real environment, `server/.env`, then
 * `server/.dev.vars`. A service-account *file* is inlined into
 * FIREBASE_SERVICE_ACCOUNT_JSON, which is what the Worker bindings use.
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

const credentialFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON && credentialFile) {
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = fs.readFileSync(credentialFile, 'utf8');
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

// The public Firebase web API key; the same non-secret value as wrangler.jsonc.
if (!process.env.FIREBASE_API_KEY) {
  process.env.FIREBASE_API_KEY = 'REDACTED-FIREBASE-API-KEY';
}

configure(process.env);

export const ready = true;
