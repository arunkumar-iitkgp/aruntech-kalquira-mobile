# Incident Response — Personal Data Breach

This runbook covers the kalquira mobile app (`src/`), the Cloudflare Worker in
`server/`, and the Firebase project (`kidsplay-a7433`) it uses. It follows
India's Digital Personal Data Protection Act, 2023 (DPDP Act) and the DPDP
Rules, 2025, plus Google Play's security requirements.

It is written to be used under pressure: each section is a checklist, not an
essay. Keep a timestamped incident log from the first minute; every regulatory
filing asks when something was discovered and what was done.

> **Before an incident:** fill in the owners and contacts at the bottom of this
> file, confirm the log destination in `wrangler.jsonc` is shipping, and make
> sure at least two people can reach the Cloudflare, Firebase and Google Play
> consoles. A runbook nobody can execute is not a runbook.

---

## 0. Roles and first 30 minutes

| Role | Responsibility |
| --- | --- |
| Incident lead | Owns the log, decisions and external communication. |
| Technical lead | Contains the system, rotates credentials, collects evidence. |
| Privacy/grievance officer | Assesses personal-data impact and files with the Board. |
| Owner (app publisher) | Approves user notifications and public statements. |

1. **Record** the time of discovery, who found it, and how.
2. **Classify** the event: security incident without personal data, suspected
   breach, or confirmed breach. When unsure, treat it as a confirmed breach.
3. **Freeze evidence** before changing anything: export the relevant Worker
   logs, Sentry events, Firebase Auth audit records and Firestore documents.
   Store them in a restricted location outside the repository.
4. **Open a private channel** (not the public issue tracker). Do not paste
   tokens, passwords, payment payloads or child/family details into a ticket.
5. **Start the 72-hour clock** from the moment the breach is known. The deadline
   is a maximum, not a target: notify as soon as the facts are reasonably clear.

Not every alert is a personal-data breach. A failed webhook signature, a blocked
brute-force attempt, or a 500 with no data exposure is a security event — log it,
investigate it, but do not file it as a breach. Record the decision and why.

---

## 1. Contain and rotate

Rotate every credential that could have been exposed, even if you believe it was
not used. Rotation is cheap; a second compromise is not.

### 1.1 Cloudflare Worker secrets (all server secrets)

List and replace, in this order:

```bash
cd server
npx wrangler secret list
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
npx wrangler secret put GOOGLE_PLAY_SERVICE_ACCOUNT_JSON
npx wrangler secret put RTDN_WEBHOOK_SECRET
npx wrangler secret put CONTENT_SIGNING_SECRET
npx wrangler secret put RESEND_API_KEY
# SENTRY_DSN is an ingest URL, not an auth token; rotate if abuse is suspected.
npx wrangler deploy
```

`wrangler secret put` takes effect on the next request; deploy anyway so the
release label and code are known-good. Confirm with `/health` and one signed-in
read (`GET /api/entitlement`).

| Secret | Where to revoke/regenerate |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Firebase Console → Project settings → Service accounts → **Generate new private key**, then delete the old key in Google Cloud Console → IAM → Service accounts → Keys. This key bypasses every Firestore rule. |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Google Play Console → Setup → API access → the service account → revoke/delete its key in Google Cloud Console; re-grant only the Play Developer API scope. |
| `RTDN_WEBHOOK_SECRET` | Generate 32 random bytes, set the Worker secret, then update the Pub/Sub push subscription URL to `https://<worker>/api/rtdn?token=<new>`. |
| `CONTENT_SIGNING_SECRET` | Generate 32 random bytes. All existing offline test-paper licences become invalid; families re-download (the app falls back to the online paper list). |
| `RESEND_API_KEY` | Resend dashboard → API Keys → revoke, create a new key, set the secret. Check the account's sent-mail log for abuse. |

### 1.2 Firebase, sessions and JWTs

Firebase ID tokens are short-lived (about an hour) and cannot be recalled
individually, so contain a session compromise by revoking refresh tokens:

- **Per account:** Firebase Console → Authentication → Users → the account's
  menu → **Revoke refresh tokens**. The next token refresh fails and the app
  returns to the sign-in screen.
- **Project-wide (suspected service-account compromise):** run this from a
  machine with the new service-account key, in a throwaway directory
  (`npm init -y && npm i firebase-admin`):
  ```js
  import { initializeApp, cert } from 'firebase-admin/app';
  import { getAuth } from 'firebase-admin/auth';

  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) });

  // Every session in the project signs in again.
  const auth = getAuth();
  let pageToken;
  do {
    const page = await auth.listUsers(1000, pageToken);
    await Promise.all(page.users.map((u) => auth.revokeRefreshTokens(u.uid).catch(() => {})));
    pageToken = page.pageToken;
  } while (pageToken);
  ```
- **Disable a compromised account:** `auth.updateUser(uid, { disabled: true })`
  (or the toggle in the console). Disabling also blocks the Worker, because
  `verifyIdToken` checks the account state.
- **Firebase web API key:** it is public client configuration (it ships in
  `google-services.json`), not a secret. If it is being abused, restrict it in
  Google Cloud Console → APIs & Services → Credentials → API key restrictions,
  and check Firebase Authentication → Settings → **User actions** for sign-up
  abuse.
- **Owner access:** remove a suspected owner address from `OWNER_EMAILS` in
  `server/wrangler.jsonc` and deploy; owner routes re-check the email on every
  call. Rotate the account's password and revoke its refresh tokens.

### 1.3 Android signing material

If the upload keystore (`/keys/`, `*.jks`) or its passwords were exposed:

1. In Google Play Console → Test and release → Setup → **App signing**, request
   an upload-key reset and register the new key.
2. Generate a new keystore offline, store it in the password manager and the
   secure CI secret store, and never commit it (`.gitignore` already blocks
   `*.jks`, `*.keystore`, `/keys/`).
3. Re-run `npm run fingerprints` and update the SHA-1/SHA-256 entries in
   Firebase Authentication (Google sign-in breaks without them).

If the Play **app signing** key itself were compromised (Google-held), follow
Play Console's account-takeover process; that is out of this repository's hands.

### 1.4 Repository and local secrets

1. **Rotate first.** A value that reached a commit is compromised even if a
   later commit deletes it. Use the tables in §1.1–§1.3; rotation is the step
   that actually stops abuse.
2. **Audit the blast radius**, then rewrite history locally:
   ```bash
   npm run secret:purge-history              # paths + credential shapes + counts
   npm run secret:purge-history -- --apply   # bundle backup, rewrite, verify
   ```
   The rewrite needs a clean tree (stash first) and never pushes; it prints the
   `git fetch origin` + `git push --force-with-lease` sequence.
3. **Force-push with team agreement**, then tell every collaborator to reclone
   (or `git fetch --prune && git reset --hard origin/<branch>`). Delete stale
   forks and cached CI artifacts — GitHub keeps old commits reachable through
   them until they expire.
4. **Confirm:** `npm run secret:scan`, `node scripts/secret-scan.mjs`, and let
   GitHub secret scanning report clear. CI also runs gitleaks over the full
   history on every push.
5. **Delete local `.env` / `server/.dev.vars` copies** from any machine that may
   have been compromised and re-issue the values.

The pre-commit guard (`npm run hooks:install`) blocks a credential before it is
committed in the first place; it is a prevention control, not a substitute for
rotation.

### 1.5 Payments

- Google Play purchases are verified server-side with the Developer API; if the
  Play service account was exposed, revoke it and audit Play Console → Order
  management for refunds/voids.
- The app never holds a payment secret: `EXPO_PUBLIC_*` values are public
  configuration and cannot charge or verify a purchase.

---

## 2. Assess impact

### 2.1 What data exists, and where

| Data | Location | Contains child data? |
| --- | --- | --- |
| Child name, class, stars, best scores, play time, traced characters | **Device only** — AsyncStorage / localStorage, per profile | Yes — never leaves the device |
| Parent sign-in email, Firebase uid, display name | Firebase Authentication | No |
| Plan, trial, classes, purchase history, access requests | Firestore `entitlements/{uid}` | No |
| Parent PIN hash, salt, reset-code hash, attempt counts | Firestore `parentControls/{uid}` | No |
| Consent receipt (notice version, scope, time) | Firestore `consents/{uid}` | No |
| Push token, platform, app version, `lastOpenedAt` | Firestore (`push` tokens, per `server/src/push.js`) | No |
| Test papers | Firestore `testSeries` | No |
| Security and request logs | Cloudflare Worker logs / Logpush | uid, route, status, IP, timestamps |
| Crash reports (opt-in after sign-in) | Sentry | Scrubbed: no email, token, payment key or child data |

Because child data is device-only, a server-side breach cannot expose a child's
name, class or learning record. If a **device** is lost or stolen, treat the
local profiles as exposed — the parent can delete the child profile in-app, and
signing out does not remove it (by design), so advise remote wipe via Google's
Find My Device.

### 2.2 Safe log queries

Worker logs are one JSON object per line. Security events carry
`"type":"security"`; request lines carry `"message":"request"`.

```bash
# Live security events only (no bodies, tokens or PINs are logged).
cd server && npx wrangler tail --format json \
  | jq -c 'select(.type == "security")'

# Rate limits and auth failures in the last export
jq -c 'select(.type == "security" and (.event == "rate_limited" or .event == "authentication_failed"))' worker-logs.ndjson

# Which accounts were targeted (uid is an opaque Firebase id)
jq -r 'select(.type == "security") | [.at, .event, .uid, .route, .status] | @tsv' worker-logs.ndjson | sort
```

Event names currently emitted: `authentication_failed`, `authorization_failed`,
`rate_limited`, `invalid_signature`, `webhook_rejected`, `server_error`,
`account_deleted`. `server_error` lines also produce a Sentry event id.

What the logs deliberately do **not** contain: passwords, parent PINs, reset
codes, bearer/ID tokens, raw payment payloads, emails, or child data. If an
investigation needs a specific request body, reproduce it in a test environment;
do not start logging request bodies in production.

### 2.3 Firestore and Auth checks

Use the Firebase Console (Firestore → Data) or the Admin SDK with the **new**
service account. Read only the documents in scope and record document paths, not
contents, in the incident log.

```js
// Example: which accounts have a consent receipt / PIN / recent access request.
const consent = await db.doc(`consents/${uid}`).get();
const pin = await db.doc(`parentControls/${uid}`).get();
const entitlement = await db.doc(`entitlements/${uid}`).get();
```

Questions to answer:

1. **Which records were readable or writable?** Check `firestore.rules` and
   `storage.rules` were deployed (Console → Rules → last published). The rules
   only allow an account to read its own `entitlements/{uid}`; every other read
   and every client write is denied. Storage denies everything.
2. **Which accounts were affected?** Match `uid`s from logs to Firebase Auth
   users. Export just uid, creation time and last sign-in time.
3. **Was integrity affected?** Compare `entitlements` documents with Google Play
   records. `purchases[]` holds the raw receipts; grants made through
   the owner dashboard have `source: "owner"`.
4. **Was availability affected?** Check `/health` and Cloudflare analytics.
5. **Was payment data exposed?** No card data or payment secret is stored by
   us. Google Play purchase tokens and order ids appear in
   `entitlements.purchases`; treat them as confidential transaction references,
   not card data.

### 2.4 Severity and notification decision

| Severity | Example | Board notification |
| --- | --- | --- |
| Critical | Service-account key leak, Firestore/Auth data exfiltration, owner account takeover | Yes, within 72 hours; notify users |
| High | Session/token theft affecting specific accounts, payment-credential leak | Yes, if personal data was involved |
| Medium | Single-account data exposure, misconfigured rule found and fixed before exploitation | Usually yes if personal data was accessed |
| Low | Failed attack, no data accessed, no personal data involved | No; record internally |

When in doubt, notify. The DPDP Board can ask for the assessment later, and an
unreported breach is worse than an over-reported one.

---

## 3. 72-hour breach notification and user rights

### 3.1 Statutory duties (DPDP Act 2023 / Rules 2025)

- **Data Protection Board of India:** intimate any personal data breach without
  delay, and in any case within **72 hours** of becoming aware, in the form and
  manner prescribed by the Board. Include the facts, the likely impact and the
  mitigation already taken.
- **Affected Data Principals (parents/guardians):** inform them without delay,
  in plain language, about the breach, its likely consequences and the steps
  they should take. For this app that means the parent's email address, never
  the child.
- **Record keeping:** keep an internal register of every breach (even
  non-notifiable ones), the assessment, the decision and the actions taken.
- **Grievance redressal:** respond to a Data Principal's grievance within the
  period set by the Rules (currently 30 days is the safe internal target).

### 3.2 Notification workflow

| When | Who | What |
| --- | --- | --- |
| T+0h | Incident lead | Start the clock and the incident log; classify. |
| T+2h | Technical lead | Contain, rotate, preserve evidence; confirm the blast radius. |
| T+6h | Privacy officer | Draft the Board intimation and the user notice from the templates below. |
| T+24h | Owner | Approve the filings and the user notice. |
| T+48h | Privacy officer | File with the Board; send user notices. |
| T+72h | Privacy officer | Hard deadline. Record the filing reference in the incident log. |
| T+7d | Incident lead | Post-incident review, rule/config fixes, runbook update. |

Register the Board filing through the DPDP Board's published grievance/breach
channel (the Board's portal is updated by the Ministry of Electronics and
Information Technology; confirm the current URL on meity.gov.in before filing).
Keep the acknowledgement and reference number.

### 3.3 Template — intimation to the Data Protection Board of India

> **Subject:** Intimation of personal data breach — kalquira (Google Play
> application `com.yourname.kidsplay`) — [reference]
>
> 1. **Data Fiduciary:** [legal name], [registered address], [email], [phone].
> 2. **Grievance/Data Protection Officer:** [name], [email], [phone].
> 3. **Date and time of becoming aware:** [IST timestamp].
> 4. **Nature of the breach:** [unauthorised access / disclosure / alteration /
>    loss / availability]. Affected systems: [Cloudflare Worker / Firestore /
>    Firebase Authentication / device].
> 5. **Personal data affected:** [parent email addresses, account identifiers,
>    purchase records, consent receipts]. Child learning data was not stored on
>    our servers and is not affected (confirm or amend after assessment).
> 6. **Number of Data Principals affected:** [number]; [number] children, if any.
> 7. **Likely consequences:** [account takeover, phishing, loss of service].
> 8. **Measures taken:** [containment, credential rotation, session revocation,
>    rule deployment, monitoring].
> 9. **Measures proposed:** [user notices, additional controls, timeline].
> 10. **Contact for follow-up:** [name, email, phone].
>
> We will supplement this intimation as the investigation develops.

### 3.4 Template — notice to affected parents/guardians

> **Subject:** Important security notice about your kalquira account
>
> Dear Parent/Guardian,
>
> We are writing to tell you about a security incident that may have affected
> your kalquira account.
>
> **What happened:** [one or two plain sentences, no jargon].
> **When:** [date/time range, IST].
> **What information was involved:** [e.g. your email address and purchase
> status]. Your child's name, class and learning progress are stored only on
> your device and were **not** involved.
> **What we have done:** [revoked credentials, signed out sessions, fixed the
> cause, notified the Data Protection Board of India].
> **What you can do:** [e.g. sign in again with Google, review Google account
> activity, watch for unexpected emails, contact us with questions].
>
> If you no longer wish to use kalquira, you can delete your account in the app:
> **Parent tab → Parent PIN → Sign out / Delete my account** (also available on
> the Plans screen). Deleting your account removes your sign-in, plan and consent
> receipt.
>
> Questions or requests: [grievance officer name], [email], [phone].
>
> We are sorry this happened and thank you for your patience.

Send to the parent email on the account only. Do not include the child's name,
class or any progress data in the notice.

### 3.5 Handling Data Principal rights requests

| Request | How to verify | Where to act |
| --- | --- | --- |
| **Access** | The request must come from the account's verified email (reply-to match) or from a signed-in session. | `GET /api/consent` returns the consent receipt; `GET /api/entitlement` the plan/purchase record; Firebase Console shows the account. Child data is on the device: export is done in the app by the parent (Progress/Parent screens). |
| **Correction** | Same verification. | Email/display name: Firebase Authentication. Plan/purchase errors: correct the `entitlements/{uid}` record through the owner dashboard or Admin SDK. Child name/class: edited in the app by the parent (device-only, no server action). |
| **Erasure** | Signed-in session in the app, or verified email request. | In-app: **Delete my account** on the Plans screen (parent PIN). It removes the Firebase user, entitlement, parent PIN, consent receipt and push tokens. A support-side erasure uses the same admin calls. |
| **Withdraw consent** | Signed-in session. | Deleting the account withdraws consent and erases the receipt. Stop optional processing (crash reporting) by signing out; Sentry transmission is gated on sign-in. |
| **Grievance** | Any contact from the parent. | Acknowledge within 7 days, resolve within 30 days. Log the request, the decision and the response date. |

Record every request in a rights-request log with the date received, the date
responded and the outcome. Do not keep copies of identity documents beyond
verification.

---

## 4. Log retention and monitoring

| Log | Default retention | Target |
| --- | --- | --- |
| Cloudflare Worker request logs | Short-lived by default (Workers observability / `wrangler tail`) | Ship to a durable destination (Logpush → R2/S3/BigQuery) and keep **30 days** of request logs |
| Security events (`type: "security"`) | Same as Worker logs | **90 days** minimum, restricted access |
| Sentry crash events | Per Sentry plan (default 30 days) | 30 days, scrubbed payloads only |
| Firebase Authentication | Console audit/user records | Keep account records for the life of the account plus the statutory period |
| Incident register | Repository/secure drive | **3 years** after closure (limitation period) |

Configure Logpush once in the Cloudflare dashboard (Workers → Logs → Logpush) or
with a Terraform/API job; `server/wrangler.jsonc` already enables Workers Logs
with full sampling. Limit access to the log destination to the incident lead and
technical lead. Never log request bodies, `Authorization` headers, PINs, reset
codes or payment payloads — the security logger redacts what it is given, but
the rule is not to collect them in the first place.

---

## 5. Contacts (fill in before launch)

| Role | Name | Email | Phone |
| --- | --- | --- | --- |
| Incident lead | | | |
| Technical lead | | | |
| Grievance / Data Protection Officer | | | |
| App owner / publisher | | | |
| Cloudflare account owner | | | |
| Firebase project owner | | | |
| Legal counsel | | | |

External: Data Protection Board of India (breach intimation and grievances),
Google Play Developer Support, Cloudflare Support, Firebase Support, CERT-In (for cyber-security incidents, as applicable).
