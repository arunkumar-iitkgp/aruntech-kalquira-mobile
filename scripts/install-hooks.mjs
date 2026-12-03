#!/usr/bin/env node
/**
 * Install the repository hooks by pointing Git at `.githooks/`.
 *
 * Runs from the `prepare` script, so a fresh `npm ci` / `npm install` in a
 * checkout enables the guard with no extra step. It is idempotent and never
 * overwrites a `core.hooksPath` someone set deliberately.
 *
 * Skipped automatically outside a checkout (tarball installs) and in CI, where
 * the throwaway container has no hooks to run.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const HOOKS_DIR = '.githooks';
const HOOK_FILES = ['pre-commit'];

/** Run git, returning its trimmed stdout, or undefined when the command fails. */
function git(args) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return undefined;
  }
}

function main() {
  if (process.env.CI) return;

  const root = git(['rev-parse', '--show-toplevel']);
  if (!root) return;

  const missing = HOOK_FILES.filter(
    (name) => !fs.existsSync(path.join(root, HOOKS_DIR, name)),
  );
  if (missing.length > 0) {
    console.warn(`hooks: ${missing.join(', ')} not found in ${HOOKS_DIR}/; skipped`);
    return;
  }

  const current = git(['config', '--local', '--get', 'core.hooksPath']);
  if (current && current !== HOOKS_DIR) {
    console.warn(
      `hooks: core.hooksPath is already "${current}"; leaving it alone.\n` +
        `       Run \`git config --local core.hooksPath ${HOOKS_DIR}\` to use the repository guard.`,
    );
    return;
  }

  if (current !== HOOKS_DIR) {
    execFileSync('git', ['config', '--local', 'core.hooksPath', HOOKS_DIR], {
      cwd: root,
    });
  }

  // On POSIX the hook file needs the executable bit. On Windows git runs shell
  // scripts through sh regardless, but the index mode still matters for the
  // Linux and macOS clones of other contributors, so normalise it when the file
  // is already tracked (no index entry is added here).
  for (const name of HOOK_FILES) {
    const relative = `${HOOKS_DIR}/${name}`;
    if (process.platform !== 'win32') {
      try {
        fs.chmodSync(path.join(root, relative), 0o755);
      } catch {
        // Read-only checkout; git will print its own hint if the hook cannot run.
      }
    }
    if (git(['ls-files', '--error-unmatch', relative]) !== undefined) {
      git(['update-index', '--chmod=+x', relative]);
    }
  }

  console.log(
    `hooks: installed (core.hooksPath=${HOOKS_DIR}).\n` +
      '       Test it:  printf \'aws_key = "AKIAIOSFODNN7EXAMPLE"\\n\' > leak.txt \\\n' +
      '                 git add leak.txt && git commit -m test   # blocked\n' +
      '                 git restore --staged leak.txt && rm leak.txt',
  );
}

main();
