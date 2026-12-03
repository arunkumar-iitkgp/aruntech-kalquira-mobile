#!/usr/bin/env bash
#
# Remove secrets from this repository's Git history — safely, without touching
# the files on disk.
#
#   bash scripts/purge-history.sh            # audit only; changes nothing
#   bash scripts/purge-history.sh --apply    # rewrite history (local, no push)
#
# `--apply` refuses to run with uncommitted changes, writes a `git bundle`
# backup outside the repository, then runs git-filter-repo to drop sensitive
# paths and replace credential-shaped strings in every commit. It never pushes:
# pushing a rewritten history needs a deliberate force-push, described at the
# end of the run.
#
# Rotation is still mandatory. A rewrite cleans up what the next clone sees; it
# does not un-expose a value that was already pushed, forked, cached or indexed.
#
# Portability: POSIX bash, tested on Git Bash (Windows) and WSL2/Linux. Needs
# `git`, `grep`, `sort`, `uniq` and git-filter-repo (`pip install git-filter-repo`).
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage: bash scripts/purge-history.sh [--apply]

  (no flag)   Audit history and print what would be removed.
  --apply     Rewrite history locally after a backup. Never pushes.

Extra literal secrets can be supplied in .purge-secrets.txt (gitignored), one
git-filter-repo expression per line, for example:
  literal:my-old-webhook-token==>REDACTED
  regex:internal-[0-9a-f]{32}==>REDACTED
USAGE
}

mode=audit
for argument in "$@"; do
  case "$argument" in
    --apply) mode=apply ;;
    -h | --help) usage; exit 0 ;;
    *)
      printf 'error: unknown argument: %s\n\n' "$argument" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if ! git rev-parse --git-dir >/dev/null 2>&1; then
  printf 'error: not inside a Git repository.\n' >&2
  exit 1
fi
cd "$(git rev-parse --show-toplevel)"

# Credential shapes worth redacting anywhere in history. Each replacement is a
# constant, so the expressions file itself never contains a real secret.
# AWS's documented placeholder is not a credential: it is the value the hook's
# test recipe stages on purpose, so it must survive the rewrite and must not fail
# verification. `grep -E` has no lookahead, so the exact literal is filtered out
# of the match list instead.
ALLOWED_EXAMPLES='AKIAIOSFODNN7EXAMPLE'

scan_pattern() {
  grep -oE "$1" "$2" 2>/dev/null | grep -vx "$ALLOWED_EXAMPLES" || true
}

SECRET_PATTERNS=(
  'AIza[0-9A-Za-z_-]{35}'
  'sk_live_[0-9A-Za-z]{20,}'
  'AKIA[0-9A-Z]{16}'
  'gh[pousr]_[A-Za-z0-9]{30,}'
  'xox[baprs]-[A-Za-z0-9-]{10,}'
)

# Paths that must never appear in a commit, whatever their content. The empty
# example templates are excluded: they are the only tracked files of that shape.
PATH_PATTERN='(^|/)(\.env|\.env\..*|\.dev\.vars|\.dev\.vars\..*)$|(^|/)(google-services\.json|GoogleService-Info\.plist)$|(^|/)(.*adminsdk.*|.*service[-_]?account.*|serviceAccount.*)\.json$|\.(jks|keystore|p12|p8|pem|key|der|mobileprovision)$'

is_template() {
  case "$1" in
    *.example | *.sample | *.template) return 0 ;;
    *) return 1 ;;
  esac
}

tmpdir=$(mktemp -d 2>/dev/null || mktemp -d -t purge)
trap 'rm -rf "$tmpdir"' EXIT

# One pass over the whole history; reused by the audit and by verification.
git log -p --all >"$tmpdir/history.diff" 2>/dev/null || true

find_sensitive_paths() {
  # `grep` exits 1 when history is clean; under `pipefail` that would abort the
  # script, so the whole pipeline reports success either way.
  {
    git log --all --pretty=format: --name-only --diff-filter=A -z 2>/dev/null |
      tr '\0' '\n' |
      grep -E "$PATH_PATTERN" |
      while IFS= read -r candidate; do
        [ -n "$candidate" ] || continue
        is_template "$candidate" && continue
        printf '%s\n' "$candidate"
      done |
      sort -u
  } || true
}

paths=$(find_sensitive_paths)

printf 'History audit\n=============\n'
printf 'Repository: %s\n' "$(pwd)"
# `--all` covers branches, tags, remote-tracking refs, the stash and agent
# checkpoint refs. A rewrite rewrites every one of them, so count them all.
printf 'Commits:    %s across %s refs\n\n' \
  "$(git rev-list --all --count)" \
  "$(git for-each-ref --format='%(refname)' | wc -l | tr -d ' ')"

if [ -z "$paths" ]; then
  printf 'Sensitive paths: none found in history.\n'
else
  printf 'Sensitive paths found in history (will be removed with --apply):\n'
  while IFS= read -r candidate; do
    [ -n "$candidate" ] || continue
    printf '  %-46s %3s commit(s)\n' "$candidate" \
      "$(git log --all --oneline -- "$candidate" | wc -l | tr -d ' ')"
  done <<EOF
$paths
EOF
fi
printf '\n'

found_secret=0
for pattern in "${SECRET_PATTERNS[@]}"; do
  occurrences=$(scan_pattern "$pattern" "$tmpdir/history.diff" | sort -u)
  [ -n "$occurrences" ] || continue
  found_secret=1
  distinct=$(printf '%s\n' "$occurrences" | wc -l | tr -d ' ')
  while IFS= read -r value; do
    [ -n "$value" ] || continue
    # Pickaxe counts the commits whose blob count for this value changed, so it
    # includes the commit that added the file holding it, not just the diff lines
    # this audit happened to sample. The value itself is never printed in full.
    printf 'Credential in history: %s… (%s distinct value(s), reachable from %s commit(s))\n' \
      "$(printf '%s' "$value" | cut -c1-6)" \
      "$distinct" \
      "$(git log --all --oneline -S "$value" | wc -l | tr -d ' ')"
  done <<EOF
$occurrences
EOF
done

if [ -f .purge-secrets.txt ]; then
  printf 'Extra patterns: .purge-secrets.txt (%s line(s))\n' \
    "$(grep -cve '^[[:space:]]*$' .purge-secrets.txt || true)"
fi

if [ "$found_secret" -eq 0 ] && [ -z "$paths" ]; then
  printf 'Nothing to purge: history has no sensitive paths or known credential shapes.\n'
fi
printf '\n'

if [ "$mode" = audit ]; then
  cat <<'NEXT'
Audit only — nothing was changed.

To rewrite history locally:
  bash scripts/purge-history.sh --apply

Before you force-push the rewritten history:
  1. Rotate every credential listed above in its provider console. Treat each as
     compromised: anyone who cloned, forked or cached this repository may still
     hold it. Rewriting history does not revoke anything.
  2. Commit or stash your work first (--apply refuses a dirty tree).
  3. Tell collaborators to stop pushing, then finish the push before they resume.
  4. Check forks, open pull requests and cached CI artifacts — the old objects
     remain reachable there until they are deleted or expire.
NEXT
  exit 0
fi

# ---------------------------------------------------------------- apply mode --

if ! git diff --quiet || ! git diff --cached --quiet; then
  printf 'error: the working tree or index has uncommitted changes.\n' >&2
  printf '       git-filter-repo rewrites the checkout; commit or stash first:\n' >&2
  printf '         git stash push -u -m "before history purge"\n' >&2
  git status --short | head -20 >&2
  exit 1
fi

if [ -n "$(git status --porcelain --untracked-files=normal | grep -v '^??' || true)" ]; then
  printf 'error: tracked files still differ from HEAD; refusing to rewrite.\n' >&2
  exit 1
fi

if [ -z "$paths" ] && [ "$found_secret" -eq 0 ] && [ ! -f .purge-secrets.txt ]; then
  printf 'Nothing to rewrite.\n'
  exit 0
fi

run_filter_repo() {
  if [ -n "${GIT_FILTER_REPO:-}" ]; then
    "$GIT_FILTER_REPO" "$@"
    return
  fi
  if command -v git-filter-repo >/dev/null 2>&1; then
    git-filter-repo "$@"
    return
  fi
  for interpreter in python3 python; do
    if command -v "$interpreter" >/dev/null 2>&1 &&
      "$interpreter" -c 'import git_filter_repo' >/dev/null 2>&1; then
      "$interpreter" -m git_filter_repo "$@"
      return
    fi
  done
  if [ -f scripts/tools/git-filter-repo.py ]; then
    python scripts/tools/git-filter-repo.py "$@"
    return
  fi

  printf 'error: git-filter-repo is not installed.\n\n' >&2
  printf '  pip install git-filter-repo      # or: pipx install git-filter-repo\n' >&2
  printf '  # then re-run: bash scripts/purge-history.sh --apply\n' >&2
  exit 1
}

# Expressions file for `git filter-repo --replace-text`. Kept in the temporary
# directory so no real value is ever written into the repository.
{
  cat <<'EXPRESSIONS'
regex:AIza[0-9A-Za-z_-]{35}==>REDACTED-FIREBASE-API-KEY
regex:sk_live_[0-9A-Za-z]{20,}==>REDACTED-STRIPE-SECRET-KEY
regex:AKIA(?!IOSFODNN7EXAMPLE)[0-9A-Z]{16}==>REDACTED-AWS-ACCESS-KEY
regex:gh[pousr]_[A-Za-z0-9]{30,}==>REDACTED-GITHUB-TOKEN
regex:xox[baprs]-[A-Za-z0-9-]{10,}==>REDACTED-SLACK-TOKEN
regex:-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----==>REDACTED-PRIVATE-KEY
EXPRESSIONS
  # A leading blank line or a comment-free line could break filter-repo, so only
  # pass through non-empty lines.
  if [ -f .purge-secrets.txt ]; then
    grep -ve '^[[:space:]]*$' .purge-secrets.txt || true
  fi
} >"$tmpdir/expressions.txt"

repository_name=$(basename "$(pwd)")
backup="../${repository_name}-pre-purge-$(date +%Y%m%d-%H%M%S).bundle"
printf 'Backing up every ref to %s\n' "$backup"
git bundle create "$backup" --all >/dev/null
git bundle verify "$backup" >/dev/null
printf 'Backup verified. Restore with:\n  git clone "%s" "%s-restored"\n\n' \
  "$backup" "$repository_name"

origin_url=$(git remote get-url origin 2>/dev/null || true)

filter_args=(--force)
if [ -n "$paths" ]; then
  filter_args+=(--invert-paths)
  while IFS= read -r candidate; do
    [ -n "$candidate" ] || continue
    filter_args+=(--path "$candidate")
  done <<EOF
$paths
EOF
fi
filter_args+=(--replace-text "$tmpdir/expressions.txt")

printf 'Rewriting history with git-filter-repo…\n'
run_filter_repo "${filter_args[@]}"

# filter-repo deletes `origin` and the remote-tracking refs; restore the URL so
# the next fetch/push works, but do not fetch automatically.
if [ -n "$origin_url" ] && ! git remote get-url origin >/dev/null 2>&1; then
  git remote add origin "$origin_url"
  printf 'Restored remote origin -> %s\n' "$origin_url"
fi

# ------------------------------------------------------------- verification --

printf '\nVerifying the rewritten history…\n'
problems=0

if [ -n "$paths" ]; then
  while IFS= read -r candidate; do
    [ -n "$candidate" ] || continue
    remaining=$(git log --all --oneline -- "$candidate" | wc -l | tr -d ' ')
    if [ "$remaining" -ne 0 ]; then
      printf '  FAIL %s still appears in %s commit(s)\n' "$candidate" "$remaining" >&2
      problems=1
    else
      printf '  ok   %s removed from every commit\n' "$candidate"
    fi
  done <<EOF
$paths
EOF
else
  printf '  ok   no sensitive paths to remove\n'
fi

git log -p --all >"$tmpdir/rewritten.diff" 2>/dev/null || true
for pattern in "${SECRET_PATTERNS[@]}"; do
  if [ -n "$(scan_pattern "$pattern" "$tmpdir/rewritten.diff")" ]; then
    printf '  FAIL history still matches /%s/\n' "$pattern" >&2
    problems=1
  fi
done
if [ -f .purge-secrets.txt ]; then
  printf '  note extra patterns from .purge-secrets.txt are not re-verified automatically\n'
fi
[ "$problems" -eq 0 ] && printf '  ok   no known credential shapes remain in history\n'

if [ "$problems" -ne 0 ]; then
  printf '\nHistory rewrite did not fully verify. Restore the backup:\n' >&2
  printf '  git clone "%s" "%s-restored"\n' "$backup" "$repository_name" >&2
  exit 1
fi

cat <<NEXT

History rewritten locally. Nothing has been pushed.

Next steps, in this order:
  1. Rotate every credential above in its provider console. The rewritten
     commits are new objects; the old ones are still on the remote until the
     force-push completes, and still in every clone, fork and CI cache.
  2. Force-push the rewritten branches and tags. \`--force-with-lease\` needs a
     remote-tracking ref, which the rewrite removed, so fetch once first:
       git fetch origin
       git push --force-with-lease origin --all
       git push --force origin --tags
  3. Ask every collaborator to discard their old clone:
       git clone <remote-url> <dir>        # or:
       git fetch --prune && git reset --hard origin/main
  4. Delete stale forks, cached CI artifacts and any pull request that still
     shows the old commits: GitHub keeps unreachable objects reachable through
     them, and they expire only when they are gone.
  5. Confirm the result:
       npm run secret:scan
       node scripts/secret-scan.mjs
     Then open the repository in GitHub and let its secret scanning report clear.

The pre-rewrite backup is at:
  $backup
Keep it until the force-push and the rotation are confirmed, then delete it.
NEXT
