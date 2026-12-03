# Contributing to kalquira

This repository uses a **Gitflow** branching model. `main` is always shippable,
`develop` is the integration branch for the next release, and every change reaches
them through a reviewed pull request with green CI.

## Quick start

```bash
git clone https://github.com/arunkumar-iitkgp/aruntech-kalquira-mobile.git
cd aruntech-kalquira-mobile

npm ci                      # app dependencies
cd server && npm ci && cd .. # Worker dependencies

cp .env.example .env        # fill in public EXPO_PUBLIC_* values
cp server/.dev.vars.example server/.dev.vars  # local Worker secrets (never commit)
```

Run the app with `npm run android` (development build) or `npm run web`. See
[`README.md`](README.md) and [`server/README.md`](server/README.md) for the
Firebase, Play and deployment setup.

### Local quality gates

```bash
npm run typecheck           # tsc --noEmit
npm run lint                # ESLint (fails on warnings)
npm test                    # app unit tests (Jest)
npm run secret:scan         # local secret scan of tracked files
npm run secret:check-history # every branch's history for removed secret files

cd server
npm run check               # syntax check
npm test                    # unit + integration suites
npm run test:e2e            # Worker API end-to-end smoke (no network)
```

### TypeScript and lint policy

`tsconfig.json` enables `strict`, `noImplicitOverride`, `noFallthroughCasesInSwitch`,
`noUnusedLocals`, `noUnusedParameters` and consistent filename casing. ESLint
treats unused variables, missing hook dependencies, floating promises and
promises passed where a void callback is expected as **errors**; a warning fails
`npm run lint` (`--max-warnings=0`).

One strictness flag is intentionally not enabled yet: `noUncheckedIndexedAccess`
currently reports 226 errors in array-heavy game, tracing and SVG code. It is a
follow-up migration, not a reason to add `any` or suppress rules. Document any
new exception in the PR instead of hiding it.

### Pre-commit secret guard

`npm ci` installs the repository hooks through the `prepare` script. After a
clone made without npm, or if the hook was disabled, run it by hand:

```bash
npm run hooks:install     # git config core.hooksPath .githooks
```

Every commit then runs, against the **staged files only**:

1. `node scripts/secret-scan.mjs --staged` — key/private-key patterns plus a
   path rule that rejects `.env`, `.dev.vars`, keystores, provisioning profiles
   and service-account JSON even when the file is empty.
2. `gitleaks` with `.gitleaks.toml`, when the binary is installed.

The guard takes well under a second, so it stays out of the way of normal
commits. Example and placeholder values (`.env.example`,
`server/.dev.vars.example`, `changeme`, `your-key`, `${VAR}`, `process.env`) are
not flagged. Test it without committing anything:

```bash
printf 'aws_key = "AKIAIOSFODNN7EXAMPLE"\n' > leak.txt
git add leak.txt
git commit -m "should be blocked"   # exits 1, prints the finding
git restore --staged leak.txt && rm leak.txt
git commit --allow-empty -m "should pass"
```

Emergency bypasses are `SKIP_SECRET_SCAN=1 git commit …` and
`git commit --no-verify`. Neither affects CI: the `Secret scan (gitleaks)` job
replays the full history on every push and pull request, so a bypassed commit
still fails the pull request.

### Removing a secret from history

Deleting the value in a new commit does not remove it — the old commit still has
it. Rotate the credential **first**, then rewrite the local history:

```bash
npm run secret:purge-history              # audit: paths, keys, commit counts
npm run secret:purge-history -- --apply   # backup, then rewrite locally
```

The script refuses a dirty tree, writes a `git bundle` backup outside the
repository, drops sensitive paths from every commit, replaces credential-shaped
strings, re-verifies the result and prints the force-push sequence. It never
pushes. Keep the backup until the force-push and rotation are confirmed, then
delete it. Extra literals can be listed in the gitignored `.purge-secrets.txt`.

After a rewrite, every collaborator must reclone or
`git fetch --prune && git reset --hard origin/<branch>`, and forks plus cached
CI artifacts have to be cleared so the old objects stop being reachable.

## Branch model

| Branch | Created from | Merges into | Purpose |
| --- | --- | --- | --- |
| `main` | — | — | Production-ready code only. Every commit is tagged and deployable. |
| `develop` | `main` (once) | — | Active integration branch for the next release. |
| `feature/<name>` | `develop` | `develop` (PR) | A feature, refactor or test change. |
| `release/<version>` | `develop` | `main` **and** `develop` | Release stabilisation and final testing. |
| `hotfix/<name>` | `main` | `main` **and** `develop` | Urgent production fix. |

Branch names are lowercase kebab-case, e.g. `feature/refund-flow`,
`release/1.2.0`, `hotfix/payment-timeout`.

### Feature flow

```bash
git checkout develop
git pull --ff-only
git checkout -b feature/my-change

# …work, run the local quality gates, commit…

git push -u origin feature/my-change
# Open a Pull Request into `develop`, fill the template, wait for CI + review.
```

### Release flow

```bash
git checkout develop
git pull --ff-only
git checkout -b release/1.2.0

# Stabilise: version bump, final fixes, full manual smoke.
# CI must pass on the release branch.

git push -u origin release/1.2.0
# PR `release/1.2.0` -> `main`; after merge, tag and release.
# Then PR `release/1.2.0` -> `develop` so fixes are not lost.
```

Tag the merged `main` commit with the version from `package.json`:

```bash
git checkout main
git pull --ff-only
git tag -a v1.2.0 -m "kalquira 1.2.0"
git push origin v1.2.0
```

### Hotfix flow

```bash
git checkout main
git pull --ff-only
git checkout -b hotfix/payment-timeout

# Smallest safe fix plus a regression test.

git push -u origin hotfix/payment-timeout
# PR `hotfix/payment-timeout` -> `main`, then tag and release.
# Then PR `hotfix/payment-timeout` -> `develop`.
```

### Creating `develop` for the first time

The repository currently has `main` only. Create the integration branch once,
from `main`, and push it:

```bash
git checkout main
git pull --ff-only
git checkout -b develop
git push -u origin develop
```

Then set `develop` as the **default branch for pull requests** in
GitHub → Settings → General → Default branch (optional; leave `main` as the
default branch for the repository itself if you prefer).

## Pull requests

Every change, including hotfixes, goes through a PR. Direct pushes to `main` and
`develop` are blocked by branch protection.

A PR is mergeable only when:

1. **CI is green** — app typecheck/lint/unit tests, Worker unit/integration tests,
   API E2E smoke, and the gitleaks secret scan.
2. **One approval** from a code owner for the affected paths (see
   [`.github/CODEOWNERS`](.github/CODEOWNERS)).
3. **No unresolved conversations.**
4. The checklist in
   [`.github/pull_request_template.md`](.github/pull_request_template.md) is
   complete.

Use **Squash and merge** so each PR is one reviewable commit on `develop`.
Delete the branch after merging.

## Required GitHub settings (manual, one time)

Local files cannot change repository settings. A repository admin must apply the
following in the GitHub UI.

### A. Create and protect `develop`

1. Push `develop` (see above).
2. Repository → **Settings** → **Rules** → **Rulesets** (or **Branches** →
   **Add branch protection rule** if your plan shows the classic page).
3. Create a rule for `main` and a second rule for `develop` with the same
   settings:
   - **Require a pull request before merging** ✅
   - **Required approvals:** `1`
   - **Dismiss stale pull request approvals when new commits are pushed** ✅
   - **Require review from Code Owners** ✅
   - **Require conversation resolution before merging** ✅
   - **Require status checks to pass before merging** ✅
   - **Require branches to be up to date before merging** ✅
   - Required status checks (select all four):
     - `App — typecheck, lint, unit tests`
     - `Worker — unit + integration tests`
     - `API E2E smoke`
     - `Secret scan (gitleaks)`
   - **Do not allow bypassing the above settings** ✅ (recommended, including
     administrators)
4. For `main`, also enable **Require linear history** (squash merges only) and
   consider **Restrict who can push** to the release managers.

> Status check names appear in the picker after the first CI run on a PR. If the
> names differ, select the names shown by the `ci.yml` jobs rather than copying
> this list blindly.

### B. Code security

Repository → **Settings** → **Code security**:

- **Dependabot alerts** — Enable.
- **Dependabot security updates** — Enable.
- **Secret scanning** — Enable (public repositories are scanned automatically;
  enable **Push protection** so a blocked secret never reaches the remote).
- **Code scanning** — optional; the CI secret scan already covers secrets.

### C. CODEOWNERS

`.github/CODEOWNERS` assigns `@arunkumar-iitkgp` to payments, auth/Firestore
rules, the Worker, CI and app screens. If the team grows, replace the handle with
a GitHub team (`@org/team`) rather than a person, and keep the path list current.

### D. Actions permissions

Repository → **Settings** → **Actions** → **General**:

- **Workflow permissions:** Read repository contents and packages permissions.
- Allow GitHub Actions to create and approve pull requests: **off** unless using
  an automated release bot.

## Secrets policy

- Never commit `.env`, `server/.dev.vars`, service-account JSON, keystores or
  private keys. `.gitignore` covers all of them; the pre-commit hook and CI
  gitleaks job are the second line of defence.
- `google-services.json` is **client configuration**, not a secret, and it is
  gitignored like the rest of the Firebase files: keep the console download at
  the repository root, and give CI the same contents as the
  `GOOGLE_SERVICES_JSON` secret.
- `EXPO_PUBLIC_*` values are inlined into the app bundle. They must be public
  configuration only (Firebase web config, payment server URL). Never put a
  service-account key or private key in an `EXPO_PUBLIC_*` variable.
- Worker secrets are set with `npx wrangler secret put <NAME>` and are documented
  in [`server/README.md`](server/README.md).
- If a secret is committed, rotate it immediately, then remove it from history
  (the scan is not a substitute for rotation).
- `.github/workflows/branch-history.yml` runs on **every** branch push and fails
  when a branch's history still contains one of those files. Rewriting `main`
  does not clean a stale or forgotten branch, and that branch keeps the old
  commits reachable on GitHub. The same check runs locally as
  `npm run secret:check-history`.

## Monitoring

The app reports crashes only after sign-in, through the Sentry Envelope API, when
`EXPO_PUBLIC_SENTRY_DSN` is set. `EXPO_PUBLIC_ENVIRONMENT` and
`EXPO_PUBLIC_APP_RELEASE` tag every event; emails, tokens and secrets are
redacted before sending. The Worker reports unhandled 5xx errors when the
`SENTRY_DSN` Worker secret is set. Both paths no-op safely when the DSN is empty,
so local and CI runs never send events.

## Dependency hygiene

- Dependabot opens weekly PRs for npm (app and `server/`) and GitHub Actions.
- `.github/workflows/security-audit.yml` runs `npm audit --audit-level=high` for
  both package trees every Monday and whenever a lockfile changes.
- Do not merge a PR that introduces a new high/critical advisory. Fix it, or pin
  a patched transitive version with an `overrides` entry and document why.
