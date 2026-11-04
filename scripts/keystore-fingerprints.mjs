#!/usr/bin/env node
/**
 * Prints the signing fingerprints of the keystores this project builds with.
 *
 *   npm run fingerprints                    # every keystore found in the repo
 *   npm run fingerprints -- path/app.jks    # one specific keystore
 *
 * Google matches an Android build by `android.package` + the certificate that
 * signed the APK, so the package from `app.json` is printed next to each SHA-1.
 * Paste the SHA-1 into Firebase Console → Project settings → Your apps → the
 * Android app with that package name ("Add fingerprint").
 *
 * The debug keystore uses the well-known `android` credentials. Any other
 * keystore needs its own, passed as environment variables:
 *
 *   KEYSTORE_PASSWORD=... KEY_ALIAS=... KEY_PASSWORD=... npm run fingerprints
 *
 * EAS builds are signed with a keystore that only lives on Expo's servers, so
 * it cannot be read here: see the note printed at the end.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** The credentials `expo prebuild` writes into `android/app/debug.keystore`. */
const DEBUG_CREDENTIALS = {
  storePassword: 'android',
  alias: 'androiddebugkey',
  keyPassword: 'android',
};

/** For a release keystore the developer keeps outside version control. */
const RELEASE_CREDENTIALS = {
  storePassword: process.env.KEYSTORE_PASSWORD ?? '',
  alias: process.env.KEY_ALIAS ?? '',
  keyPassword: process.env.KEY_PASSWORD ?? process.env.KEYSTORE_PASSWORD ?? '',
};

function androidPackage() {
  try {
    const config = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'app.json'), 'utf8'));
    return config?.expo?.android?.package ?? '(android.package is not set in app.json)';
  } catch {
    return '(app.json could not be read)';
  }
}

/** `keytool` ships with the JDK that Android builds already need. */
function findKeytool() {
  const candidates = [];
  if (process.env.JAVA_HOME) {
    const executable = process.platform === 'win32' ? 'keytool.exe' : 'keytool';
    candidates.push(path.join(process.env.JAVA_HOME, 'bin', executable));
  }
  candidates.push('keytool');

  for (const candidate of candidates) {
    if (spawnSync(candidate, ['-help'], { encoding: 'utf8' }).error === undefined) return candidate;
  }
  return null;
}

function keystores() {
  const found = [];
  const add = (file, credentials, label) => {
    if (!fs.existsSync(file)) return;
    const resolved = path.resolve(file);
    if (found.some((entry) => path.resolve(entry.file) === resolved)) return;
    found.push({ file, credentials, label });
  };

  add(
    path.join(PROJECT_ROOT, 'android', 'app', 'debug.keystore'),
    DEBUG_CREDENTIALS,
    'local debug builds (expo run:android, gradlew)',
  );
  add(
    path.join(os.homedir(), '.android', 'debug.keystore'),
    DEBUG_CREDENTIALS,
    'local debug builds (expo run:android, gradlew)',
  );

  // A release keystore kept inside `android/` — never commit one.
  for (const directory of [path.join(PROJECT_ROOT, 'android'), path.join(PROJECT_ROOT, 'android', 'app')]) {
    if (!fs.existsSync(directory)) continue;
    for (const name of fs.readdirSync(directory)) {
      if (!/\.(keystore|jks)$/i.test(name) || name === 'debug.keystore') continue;
      add(path.join(directory, name), RELEASE_CREDENTIALS, 'release builds signed locally');
    }
  }

  return found;
}

function readFingerprints(keytool, file, credentials) {
  const args = ['-list', '-v', '-keystore', file];
  if (credentials.storePassword) args.push('-storepass', credentials.storePassword);
  if (credentials.alias) args.push('-alias', credentials.alias);

  const result = spawnSync(keytool, args, { encoding: 'utf8' });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;

  if (result.status !== 0) {
    if (!fs.existsSync(file)) return { error: 'no such file' };
    return {
      error: credentials.storePassword
        ? (output.trim().split('\n').pop() ?? 'keytool failed')
        : 'needs its password: set KEYSTORE_PASSWORD and KEY_ALIAS',
    };
  }

  // Older JDKs print "SHA1:", newer ones "SHA-1:".
  const read = (label) => new RegExp(`^\\s*${label}:\\s*([0-9A-F:]+)$`, 'm').exec(output)?.[1] ?? '';
  const sha1 = read('SHA1') || read('SHA-1');
  const sha256 = read('SHA256') || read('SHA-256');
  return sha1 ? { sha1, sha256 } : { error: 'no certificate in this keystore' };
}

const keytool = findKeytool();
if (!keytool) {
  console.error('keytool was not found. Install a JDK (Android Studio bundles one) and set JAVA_HOME.');
  process.exit(1);
}

const requested = process.argv[2];
const entries = requested
  ? [
      {
        file: path.resolve(requested),
        credentials: RELEASE_CREDENTIALS,
        label: 'the keystore you passed',
      },
    ]
  : keystores();

const pkg = androidPackage();
console.log(`Android package: ${pkg}\n`);

let printed = 0;
for (const entry of entries) {
  const show = path.relative(PROJECT_ROOT, entry.file) || entry.file;
  const { sha1, sha256, error } = readFingerprints(keytool, entry.file, entry.credentials);

  if (error) {
    console.log(`${show}\n  skipped — ${error}\n`);
    continue;
  }

  console.log(`${show}   (${entry.label})`);
  console.log(`  SHA-1:   ${sha1}`);
  console.log(`  SHA-256: ${sha256}\n`);
  printed += 1;
}

if (!printed) {
  console.error(
    requested
      ? 'No fingerprint was read. Check the path, KEYSTORE_PASSWORD and KEY_ALIAS.'
      : 'No usable keystore found. Run `npx expo prebuild --platform android` to create\n' +
          'android/app/debug.keystore, or pass a keystore path as an argument.',
  );
  process.exit(1);
}

console.log(
  `Add the SHA-1 above to Firebase Console → Project settings → Your apps → the\n` +
    `Android app whose package is ${pkg} ("Add fingerprint").\n\n` +
    'EAS builds are signed on Expo’s servers, so their keystore is not on disk here.\n' +
    'For an APK built by EAS, connect the phone over USB and run:\n' +
    `  npx @react-native-google-signin/config-doctor --package-name ${pkg}`,
);
