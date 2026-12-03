#!/usr/bin/env node
/**
 * Fail if any branch still contains a file that must never be committed,
 * anywhere in its history.
 *
 * `scripts/secret-scan.mjs` looks at what is staged or tracked *now*; gitleaks
 * looks at text. Neither notices that an old branch still points at a commit
 * from before a file was untracked — which is exactly how a purged secret stays
 * reachable: the force-push cleans `main`, a stale branch keeps the old commits
 * alive, and every fork and pull request can still see them.
 *
 * CI runs this on every branch push (`.github/workflows/branch-history.yml`)
 * with a full fetch, so a branch that was never re-written fails until it is
 * deleted or rewritten.
 *
 * Usage: node scripts/check-history.mjs [--ref <refname>]
 */
import { execFileSync } from 'node:child_process';

/**
 * A file is forbidden by its path alone: an empty `.env`, a binary keystore or a
 * key file with one long line can all slip past content rules. The two empty
 * templates are the only tracked files of this shape.
 */
function forbiddenPath(file) {
  const base = file.split('/').pop() ?? file;
  if (base === '.env.example' || base === '.dev.vars.example') return null;
  if (base === '.env' || base.startsWith('.env.')) return 'environment file';
  if (base === '.dev.vars' || base.startsWith('.dev.vars.')) return 'Wrangler secret file';
  if (base === 'google-services.json' || base === 'GoogleService-Info.plist') {
    return 'Firebase client config';
  }
  if (/\.(jks|keystore|p8|p12|pem|key|der|mobileprovision)$/i.test(base)) {
    return 'signing or private-key material';
  }
  if (/adminsdk/i.test(base) && base.endsWith('.json')) return 'Firebase service-account key';
  if (/^service[-_]?account.*\.json$/i.test(base)) return 'service-account key';
  return null;
}

function git(args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
}

function listRefs(explicit) {
  if (explicit) return [explicit];
  const refs = git(['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin']);
  return refs
    .split('\n')
    .map((ref) => ref.trim())
    .filter((ref) => ref && !ref.endsWith('/HEAD'));
}

/** Every path ever added on `ref`, deduplicated. */
function pathsAddedOn(ref) {
  // `-z` keeps names with spaces or newlines intact; `--diff-filter=A` limits the
  // scan to files a commit actually introduced.
  return git(['log', ref, '--pretty=format:', '--name-only', '-z', '--diff-filter=A'])
    .split('\0')
    .filter(Boolean);
}

const args = process.argv.slice(2);
const explicit = args[0] === '--ref' ? args[1] : undefined;
if (args.length > 0 && !explicit) {
  console.error('usage: node scripts/check-history.mjs [--ref <refname>]');
  process.exit(2);
}

let refs;
try {
  refs = listRefs(explicit);
} catch {
  console.error('branch-history: not a Git repository, or no refs to check.');
  process.exit(2);
}

const findings = [];
for (const ref of refs) {
  let paths;
  try {
    paths = pathsAddedOn(ref);
  } catch {
    // A ref deleted between listing and reading.
    continue;
  }
  const seen = new Set();
  for (const file of paths) {
    if (seen.has(file)) continue;
    seen.add(file);
    const reason = forbiddenPath(file);
    if (reason) findings.push({ ref, file, reason });
  }
}

if (findings.length === 0) {
  console.log(`branch-history: clean (${refs.length} ref(s) checked)`);
  process.exit(0);
}

console.error('branch-history: a branch still contains a file that must never be committed');
for (const finding of findings) {
  console.error(`  ${finding.ref}  ${finding.file}  (${finding.reason})`);
}
console.error(
  '\nThese commits predate the file being untracked. Deleting it in a later commit\n' +
    'does not remove it: the branch must be deleted or its history rewritten\n' +
    '(see "Removing a secret from history" in CONTRIBUTING.md). Treat the value as\n' +
    'compromised and rotate it.',
);
process.exit(1);
