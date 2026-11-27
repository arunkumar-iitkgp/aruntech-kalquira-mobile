## Summary

<!-- What changed, why, and which user-visible behaviour it affects. -->

## Type of change

- [ ] Feature
- [ ] Bug fix
- [ ] Refactor / performance
- [ ] Tests / CI / tooling
- [ ] Documentation
- [ ] Hotfix (branched from `main`)

## Verification

- [ ] `npm run typecheck` passes
- [ ] `npm run lint` passes (no warnings)
- [ ] `npm test` passes (app unit tests)
- [ ] `cd server && npm test` passes (unit + integration)
- [ ] `cd server && npm run test:e2e` passes (API smoke)
- [ ] No secrets, keys, tokens or real account data in the diff
- [ ] `.env.example` / `server/.dev.vars.example` updated if a new setting is required

## Manual verification

<!-- Exact steps you ran, device/emulator, account type, and what you saw. -->

1.
2.

## Risk and rollback

<!-- Migrations, store-policy impact, payments, auth or data changes. How to roll back. -->

## Checklist

- [ ] PR targets `develop` (or `main` only for `release/*` / `hotfix/*`)
- [ ] Code owner review requested for payments, auth, Worker or CI paths
- [ ] Documentation updated (`README.md`, `server/README.md`, or this file's setup notes)
- [ ] No direct pushes or force-pushes to protected branches
