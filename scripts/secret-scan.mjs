#!/usr/bin/env node
/**
 * Lightweight, dependency-free secret scan.
 *
 * CI runs gitleaks (with `.gitleaks.toml`) as the authoritative scanner. This
 * script is the fallback used by the pre-commit hook when gitleaks is not
 * installed, and a deterministic second pass in CI. It scans tracked files, or
 * only the staged index with `--staged`, and exits 1 on any finding.
 *
 * It deliberately favours a small set of high-signal rules over broad regexes:
 * a false positive that blocks every commit is worse than a few extra gitleaks
 * catches. Never put a real credential in this file.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const STAGED = process.argv.includes('--staged');
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const SKIP_PATHS = [
  /(^|\/)node_modules\//,
  /(^|\/)package-lock\.json$/,
  /(^|\/)scripts\/secret-scan\.mjs$/,
  /\.(png|jpe?g|gif|webp|wav|mp3|ttf|otf|pdf|zip|jar|apk|aab|keystore|jks|p12|p8|der)$/i,
];

/**
 * Files that must never be tracked, whatever they contain. Content rules miss
 * an empty `.env`, a keystore (binary), or a key file whose value is on one
 * long line below a scanner's threshold; the path alone is the finding.
 *
 * Only the empty templates (`.env.example`, `.dev.vars.example`) are tracked.
 * Firebase client config (`google-services.json`, `GoogleService-Info.plist`) is
 * not a credential, but it is ignored as well, so a tracked copy is a finding.
 */
function forbiddenPath(file) {
  const base = file.split('/').pop() ?? file;
  if (base === '.env.example' || base === '.dev.vars.example') {
    return null;
  }
  if (base === '.env' || base.startsWith('.env.')) return 'environment file';
  if (base === '.dev.vars' || base.startsWith('.dev.vars.')) return 'Wrangler secret file';
  if (base === 'google-services.json' || base === 'GoogleService-Info.plist') {
    return 'Firebase client config (keep it local or in CI secrets)';
  }
  if (/\.(jks|keystore|p8|p12|pem|key)$/i.test(base)) return 'signing or private-key material';
  if (/adminsdk/i.test(base) && base.endsWith('.json')) return 'Firebase service-account key';
  if (/^service[-_]?account.*\.json$/i.test(base)) return 'service-account key';
  return null;
}

const RULES = [
  {
    name: 'private key',
    re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/g,
  },
  {
    name: 'Firebase service-account private key',
    re: /"private_key"\s*:\s*"-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
  },
  {
    name: 'AWS access key',
    re: /\bAKIA[0-9A-Z]{16}\b/g,
    // AWS's own documentation placeholder (and GitHub's allowlisted example).
    // It is the value this repository's hook test recipe uses, so flagging it
    // would make every documented test fail. No other AWS-shaped value passes.
    ignore: (match) => match === 'AKIAIOSFODNN7EXAMPLE',
  },
  {
    name: 'GitHub token',
    re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g,
  },
  {
    name: 'Slack token',
    re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
  },
  {
    name: 'Stripe live secret',
    re: /\bsk_live_[A-Za-z0-9]{20,}\b/g,
  },
  {
    name: 'generic quoted credential',
    // Long quoted values assigned to a secret-looking name. Environment
    // lookups, placeholders and obvious test values are ignored. There is no
    // exemption for the Firebase web API key any more: it lives in the build
    // environment, not in a tracked file.
    re: /(?:password|passwd|secret|api[_-]?key|access[_-]?token|private[_-]?key)\s*[:=]\s*['"]([^'"\s]{32,})['"]/gi,
    ignore: (match) =>
      /process\.env|example|placeholder|changeme|your[-_]|xxxx|\$\{|redacted|test/i.test(match),
  },
];

const git = (args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

function listFiles() {
  const args = STAGED
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z']
    : // Tracked plus new, non-ignored files, so a secret in a file that has
      // not been committed yet is caught by `npm run secret:scan` too.
      ['ls-files', '--cached', '--others', '--exclude-standard', '-z'];
  return git(args).split('\0').filter(Boolean);
}

function readFile(file) {
  if (STAGED) {
    return git(['show', `:${file}`]);
  }
  return fs.readFileSync(file, 'utf8');
}

function lineNumberAt(content, index) {
  return content.slice(0, index).split('\n').length;
}

function scanFile(file) {
  if (SKIP_PATHS.some((pattern) => pattern.test(file))) return [];

  let content;
  try {
    content = readFile(file);
  } catch {
    // A binary file, a submodule or a file removed between listing and reading.
    return [];
  }
  if (typeof content !== 'string' || content.length > MAX_FILE_BYTES) return [];
  if (content.includes('\0')) return [];

  const findings = [];
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    for (const match of content.matchAll(rule.re)) {
      if (rule.ignore?.(match[0])) continue;
      findings.push({
        file,
        line: lineNumberAt(content, match.index ?? 0),
        rule: rule.name,
      });
    }
  }
  return findings;
}

const files = listFiles();
const findings = files.flatMap((file) => {
  const pathRule = forbiddenPath(file);
  if (pathRule) return [{ file, line: 0, rule: pathRule }];
  return scanFile(file);
});

if (findings.length === 0) {
  console.log(`secret scan: clean (${files.length} ${STAGED ? 'staged' : 'tracked'} files)`);
  process.exit(0);
}

console.error('secret scan: potential secrets found');
for (const finding of findings) {
  const where = finding.line > 0 ? `${finding.file}:${finding.line}` : finding.file;
  console.error(`  ${where}  ${finding.rule}`);
}
console.error(
  '\nRemove the value, rotate the credential, and re-commit. Do not just amend ' +
    'the message; a committed secret must be treated as compromised.',
);
process.exit(1);
