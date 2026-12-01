# kalquira server

Tiny Express service that verifies Google Play and Razorpay payments and writes
one-year class access
(`classAccess`), preserves full-access claims for owner grants and existing
accounts, serves the cloud test series, and signs time-bound offline packs. It
is the **only** place the service-account key is used. The app itself signs in
with Google, so sign-in needs no server call.

## What is inside

| Class | Maths | Alphabet |
| ----- | ----- | -------- |
| 1 | Counting, Addition, Subtraction, Shapes, Time, Money, Compare, Match | Alphabet, Vowels, Spelling, Picture Match |
| 2 | Addition, Subtraction, Multiplication (2, 3, 5, 10), Shapes, Time, Money, Fractions, Compare, Patterns, Match | Alphabet, Vowels, Spelling, Picture Match |
| 3 | Addition, Subtraction, Multiplication tables, Division, Fractions, Shapes, Time, Money, Patterns, Word Problems, Match | Alphabet, Vowels, Spelling, Picture Match, Word Games |
| 4 | Everything, with 4-digit numbers, fraction arithmetic, angles and 24-hour time | All five alphabet games, with dictionary order |
| 5 | Everything, with 5-digit numbers, 2-digit × 2-digit, simplifying fractions and two-step stories | All five alphabet games, with harder words |

- **Addition / Subtraction** — numbers grow with each class (within 18 → 5 digits).
- **Multiplication / Division** — tables first, then 2-digit and 2-digit × 2-digit questions.
- **Match the Following** — tap a sum on the left, then its answer on the right. Five pairs, mistakes counted, stars awarded for accuracy.
- **Compare** — choose `>`, `<` or `=` (expressions such as `12 × 4 + 3` in higher classes).
- **Counting** — count the apples, stars and balloons.
- **Number Patterns** — find the missing number in a sequence.
- **Word Problems** — short maths stories with addition, subtraction, grouping and sharing.
- **Shapes** — sides and corners of 2D shapes, faces/edges/vertices of 3D shapes, and angles in higher classes.
- **Time** — clock reading, half/quarter past, 5-minute intervals, 12/24-hour conversion, durations and journey times.
- **Money** — rupee totals, change from ₹100/₹500/₹1000, multiplication with prices and sharing money.
- **Fractions** — halves and quarters of numbers, equivalent fractions, comparing fractions, like/unlike addition and subtraction, and simplest form.
- **Alphabet** — letters before/after, missing letters, capital/small matching, letter positions and alphabet order.
- **Vowels & Consonants** — identify vowels, count vowels/consonants in words, words that start or end with a vowel, and words containing all five vowels.
- **Spelling** — missing letters with picture hints, choosing the correct spelling, unscrambling, letter counts and first/last letters.
- **Picture Match** — its own tap-to-pair board: tap an emoji picture, then tap the letter it starts with. 4 pairs in Class 1, 5 in Classes 2–3 and 6 in Classes 4–5.
- **Word Games** — dictionary order (first/second/third/last), sorted lists and letter-position puzzles.

Class screens are split into **Maths games** and **Alphabet games**, and all stars feed the same per-class progress. Worded questions use short sentences with big tap targets, and each round mixes several question types for the class.

Progress (stars per activity, best score, games played) appears on the home screen and class screen. A "Play again" button starts a fresh set of questions.

## Run it

```bash
npm install
npm run web       # opens in Chrome at http://localhost:8081
npm run android   # Android emulator
```

Google Sign-In needs native code, so use a development build (`npx expo run:android`)
or the preview APK instead of Expo Go.

## Accounts, free preview and full access

- **Every screen is behind a login.** **Continue with Google** is the only sign-in
  method in the app; the first sign-in creates the account, and its classes and
  stars follow the Google account to every device.
- **Free after login:** the first **2 games of every class** (10 games total).
  Everything else shows a 🔒 and opens the paywall.
- **Ask the owner instead of paying:** the paywall only links to a separate
  **Request full access** page, keeping payment and account actions simple. That
  page records a `pending` access request on the account. The owner's home
  screen shows a red request count, and  **Manage users** lists pending accounts
  first with a highlighted row, and a dedicated **Requests** screen (also opened
  by the notification) shows only the waiting accounts with Approve and Deny
  buttons. Both refresh automatically. The owner picks **Full access**, **Free
  only (2)** or **Leave as it is** for each account. Only the owner can decide;
  the requester's page checks every 30 seconds (and whenever the app returns) so
  an approval unlocks all games without another tap.
- **Owner push alerts:** on Android the owner's phone registers for Firebase
  Cloud Messaging, so a new request pops up as a notification even when the app
  is closed. Tapping it opens **Manage users**. See *Owner setup → Push alerts*
  below for the one-time build and Firebase steps.
- **Per-block access — ₹500 each for one year:** the app's paywall lists Trace
  & Write and Classes 1–5 as separate blocks; no class picker is shown. Paying
  for a class writes its `classAccess` entry, paying for Trace & Write writes
  `traceAccess`, and both unlock immediately with no owner approval. The claims
  are signed by Google, so they cannot be faked by editing the app or local
  storage, and they follow the account to every device. Existing full-access
  `premium` claims remain honoured.

Entitlement lives in the ID token, so it works offline for the token's lifetime
and for up to 7 days from the last successful check after that.

## Build the installable APK

On this machine, with the Android SDK installed (no EAS account needed):

```bash
cd android && ./gradlew assembleRelease   # → android/app/build/outputs/apk/release/app-release.apk
```

Or in the cloud:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Both produce an installable **APK** (`preview` is internal distribution). The Android package is `com.yourname.kidsplay`, which matches the registered Firebase Android app in `google-services.json`. Copy the APK to the phone and open it; the local build is signed with the debug keystore, so allow "install unknown apps" once.

## Signing in

The login screen offers one action: **Continue with Google**.

- **In Chrome** it opens the Google popup and signs in straight away.
- **On a phone** it opens the native Google account picker. This needs the Google
  provider enabled in Firebase, `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` set, and the
  build's SHA-1 fingerprint registered (see *Owner setup* below). Until then the
  screen says Google sign-in is not set up in this build instead of showing a
  button that does nothing.

Sign-in is the only part of the app that needs the Google client; games, stars and
unlocked classes work from the saved Firebase session. Accounts that used the old
email + password form can no longer sign in inside the app — give them a class
from **Manage users** once they are signed in with Google using the same address,
or keep using the server's `/admin` dashboard, which still signs in with a
password.

## Owner setup

### 1. Firebase console

1. **Authentication → Sign-in method → Google** — this is the app's only sign-in
   method, so it must be enabled for `kidsplay-a7433`. Email/Password stays on
   only for the server's `/admin` dashboard.
2. Copy the *Web client ID* into `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (locally in
   `.env`, and in `eas.json → build.preview.env`). Also add the build's SHA-1
   fingerprint (Project settings → Your apps → Android app) or native Google
   sign-in will return no ID token.
3. Nothing else is required: the app never writes to Firestore, and there are no
   security rules to maintain.

### 2. Unlock a buyer — or anyone you choose

```bash
export GOOGLE_APPLICATION_CREDENTIALS="/absolute/path/to/kidsplay-a7433-firebase-adminsdk-fbsvc-XXXXXX.json"
npm --prefix server install          # first time only
npm run admin -- grant parent@example.com
npm run admin -- show  parent@example.com
npm run admin -- list
```

The buyer taps **I have paid — check again** on the paywall and the whole app
opens. `--days 365` gives a time-limited unlock instead of lifetime. This is the
same command the owner uses to give full access to anyone for free — no payment
and no code change.

A user can instead request access from the separate **Request full access** page
(linked from the paywall). In **Manage users** every account has one chip per
class, plus two actions:

- **Class 1 … Class 5** — tap a class to give it for a year. Tap a class marked
  ✓ again to take just that class back; the other classes keep their own expiry.
  On a pending request, granting the requested class also approves it.
- **Free only (2)** — remove every class, leaving only the two free games per
  class. On a pending request this records the denial.
- **Leave as it is** — change nothing; a pending request stays waiting.

A parent's device picks up a removed class the next time the app returns to the
foreground, because it refreshes its token then.

Approval is lifetime access via the `owner-approval` claim; denial leaves the
free preview in place. The server's `/admin` page still offers Grant, Revoke and
Approve/Deny for the same accounts.

### 3. Owner access — free, everywhere

The app owner never pays and never sees a locked game:

- `src/config/owner.ts` lists the owner addresses
  (`arunkumar.m20.iitkgp@gmail.com`). A signed-in account with one of those
  emails is treated as premium on the very first render, before any network
  round-trip, so a fresh install or an offline phone is never locked.
- The same account also has a real, lifetime `premium: true` claim in Firebase
  (set with `npm run admin -- grant arunkumar.m20.iitkgp@gmail.com`), so every
  device — including builds made before the allowlist — unlocks it too.
- To add another email to the allowlist, add it to `src/config/owner.ts` and build
  again; to unlock someone without a new build, use the `grant` command above.

### 4. Push alerts for requests (Android)

`expo-notifications` adds native code, so alerts arrive in a **development or
release build**, not in Expo Go. The app registers the owner's native FCM device
token here; this Worker sends the alert through the FCM HTTP v1 API with the
`FIREBASE_SERVICE_ACCOUNT_JSON` secret above (scope
`firebase.messaging`). No extra FCM key is needed, and no credential ships in
the app.

The Worker stores one Firestore document per token in `pushDevices`, keyed by
`sha256(token)` and carrying `token`, `platform`, `uid`, `email` and `at`.
Registration is owner-only (`POST /api/push/register`); sign-out calls
`/api/push/unregister`, account deletion removes all of that account's tokens,
and FCM errors that mean the token is dead (`UNREGISTERED`/`NOT_FOUND`, or
`INVALID_ARGUMENT` naming the registration token) delete it automatically. A
quota or outage error keeps the token for the next request.

1. Build again after this change: `npx expo run:android`, or
   `npx eas-cli@latest build --platform android --profile preview`.
2. In Firebase Console → Project settings → Cloud Messaging, make sure the
   Firebase Cloud Messaging API is enabled (normally already on).
3. Sign in as an owner on the phone and allow notifications when asked. The
   client registers the token, refreshes it when FCM rotates it, and re-checks
   permission when the app returns to the foreground.
4. Check with `GET /api/push/devices` (owner token) or the server log, or press
   **Send test notification** on the Admin screen (`POST /api/push/test`).
5. Trigger an access request and verify foreground, background, quit, and tap
   behaviour. Push is best effort: the in-app request count still works when
   permission is denied or a token is stale.

### 4b. Parent PIN and email reset

The Parent tab, child profile management and the Google Play purchase actions
sit behind a four-digit parent PIN. The PIN is never stored on the device: the
app sends it to this server, which keeps a salted **scrypt hash** in
`parentControls/{uid}` in Firestore (server-only; `firestore.rules` refuses
client reads and writes). Five wrong PINs lock the gate for 15 minutes, and the
app only holds an in-memory "unlocked" flag while it is open.

A forgotten PIN is reset with a 6-digit code emailed to the account's verified
address. Codes expire after 10 minutes, allow five attempts, and cannot be
requested again within a minute. They are stored only as a salted hash.

```
POST /api/parent/pin/reset/request   -> { sent, email, expiresAt }
POST /api/parent/pin/reset/confirm   { code, pin }
```

Set these as Worker secrets in production (and in `server/.dev.vars` locally):

```
RESEND_API_KEY=re_...
PARENT_EMAIL_FROM=kalquira <noreply@your-domain.example>
```

Mail is sent through [Resend](https://resend.com)'s HTTP API, so no extra npm
dependency is needed. Verify a sending domain first; `onboarding@resend.dev`
only delivers to the Resend account owner's address. Without a key the reset
route answers **503** rather than pretending a code was sent — in development
the message is printed to the server console so the flow can still be tested.

### 5. Purchases (Google Play Billing)

Digital access is sold as seven **Google Play subscriptions** and one
**one-time product** (Lifetime). The app opens the Play purchase sheet with
`expo-iap`, sends the resulting purchase token to this server, and only unlocks
once the token is verified with the Play Developer API.

| Product ID | Type | Unlocks |
| --- | --- | --- |
| `kalquira_nursery_sub` | subscription | Nursery Trace & Write on its own |
| `kalquira_tier_1` | subscription | Class 1 |
| `kalquira_tier_2` | subscription | Class 2 |
| `kalquira_tier_3` | subscription | Class 3 |
| `kalquira_tier_4` | subscription | Class 4 |
| `kalquira_tier_5` | subscription | Class 5 |
| `kalquira_tier_6` | subscription | All 5 classes + Nursery Trace & Write (Family Pass) |
| `kalquira_tier_7` | one-time | All 5 classes + Nursery Trace & Write, no expiry (Lifetime) |

Prices are set in Play Console → Monetize → Subscriptions / In-app products. The
app shows `displayPrice` from Play, so changing a price needs no new build.
The server verifies every token at `POST /api/play/verify`, writes the matching
Firebase claim and acknowledges the purchase with Google. Unacknowledged Play
purchases are refunded automatically after three days, which is why the server
acknowledges as soon as the claim is written.

```
GOOGLE_PLAY_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
GOOGLE_PLAY_PACKAGE_NAME=com.yourname.kidsplay
```

The service account lives in Google Cloud; in Play Console → Users and
permissions give it access to read purchases (*View financial data* or a role
that includes it). Add it to the Worker as the `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`
secret (see §4.2). Then point the app at this server with
`EXPO_PUBLIC_PAYMENT_SERVER_URL` (set in `eas.json` and both Android workflows).

### 6. UPI / cards (Razorpay)

Play Billing is unchanged. When the app build has a public Razorpay Key ID and
`EXPO_PUBLIC_PAYMENT_SERVER_URL`, the paywall also shows **Pay with UPI or card**.
The phone never decides a price: it asks the Worker for the catalogue, the Worker
creates the Razorpay order with the amount in paise and the signed-in uid in the
order notes, and the app opens Razorpay checkout. The plan is granted only after
the Worker verifies `HMAC-SHA256(order_id|payment_id)` **and** fetches the payment
from the Razorpay API (the amount, order and owning account must all match). Every
grant goes through `grantPurchase()`, keyed by the Razorpay payment id, so a
retried verification or a duplicate webhook cannot duplicate or extend a plan.

Razorpay purchases are one-time: one year for a class or the Family Pass, no
expiry for Lifetime. They do not auto-renew, so there is no subscription to
cancel. A full refund revokes the plan; a partial refund is recorded but leaves it
in place.

Prices are the only place to edit: `RAZORPAY_PLANS` in `server/src/razorpay.js`,
in paise (`50_000` = ₹500). The app shows them from
`GET /api/payments/razorpay/catalog`, so a price change needs a Worker deploy but
no new app build.

```bash
cd server
npx wrangler secret put RAZORPAY_KEY_ID
npx wrangler secret put RAZORPAY_KEY_SECRET
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
```

In Razorpay Dashboard → Account & Settings → API Keys, generate a key pair. Paste
the **Key ID** into the app build as `EXPO_PUBLIC_RAZORPAY_KEY_ID` and set the same
pair on the Worker; keep the Key Secret and the webhook secret on the Worker only.
Test keys (`rzp_test_…`) and live keys (`rzp_live_…`) must not be mixed.

Then add a webhook in Razorpay Dashboard → Account & Settings → Webhooks:

- **URL:** `https://<worker-url>/api/webhooks/razorpay`
- **Secret:** the same value as `RAZORPAY_WEBHOOK_SECRET`
- **Events:** `payment.captured`, `order.paid`, `payment.failed`, `refund.created`,
  `refund.processed`

The raw body is verified before it is parsed. Unrecognised events are acknowledged
and ignored; an invalid signature is a `401`. The webhook and the app's `/verify`
call the same idempotent grant, so a parent is unlocked even if they close the app
the moment checkout succeeds.

`react-native-razorpay` contains native code, so Razorpay needs a development
build (`npx expo run:android`) or a release APK/AAB; it does not work in Expo Go.
The `plugins/withRazorpayProguard` config plugin appends the SDK's keep rules to
`android/app/proguard-rules.pro`, so a minified release build still delivers the
payment callback.

**Play policy:** Google Play requires Play Billing for in-app digital goods. Offer
the Razorpay button on Play only if the developer account is enrolled in an
applicable alternative-billing programme; otherwise leave
`EXPO_PUBLIC_RAZORPAY_KEY_ID` empty for Play builds and use Razorpay only for
builds distributed outside Play.

## Secrets — read this once

| File | Where it belongs |
| --- | --- |
| `google-services.json` | In the repo and inside the APK. It is client config, not a secret. |
| `kidsplay-*-firebase-adminsdk-*.json` | **Server/CLI only.** It grants full control of the Firebase project. |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | A Cloudflare Worker secret (`wrangler secret put`) only. It can read Play purchases; it is never part of the app. |

`*adminsdk*.json`, `service-account*.json`, `.env` and `.dev.vars` are gitignored.
The Worker reads both keys from its secret bindings. The owner CLI reads the
Firebase key from `GOOGLE_APPLICATION_CREDENTIALS` (a file path on your machine).
Neither key is ever imported by app code — the exported bundle contains no
service-account material.

## Project layout

```
src/app/                 Expo Router screens
  index.tsx              Home: class picker + progress
  class/[grade].tsx      Activity list for a class
  quiz/[grade]/[activity].tsx   Quiz game (10 questions)
  match/[grade].tsx      Match the following game
src/data/activities.ts   Activity metadata and per-class activity lists
src/lib/questions.ts     Arithmetic and match-pair question generators
src/lib/extraTopics.ts   Shapes, time, money and fraction generators
src/lib/alphabetTopics.ts Alphabet, vowel, spelling and word-game generators
src/data/pictures.ts     Picture bank and picture-letter pair builder
src/components/MatchingGame.tsx  Shared tap-to-pair board (Match and Picture Match)
src/lib/random.ts        Random number/shuffle helpers
src/lib/progress.tsx     Star/progress storage (AsyncStorage)
src/lib/params.ts        Route parameter validation
src/lib/firebase.ts      Firebase app + auth (AsyncStorage persistence)
src/lib/auth.tsx         Google sign in / reset / sign out
src/lib/entitlement.tsx  Premium claim reading, owner access + free-tier rules
src/config/owner.ts      Owner emails that always get full access
src/lib/billing/catalog.ts  Product IDs, plan copy and the billing context
src/lib/billing/index.tsx  Google Play purchase, verify, acknowledge, restore
src/lib/billing/index.web.tsx  Web stub; purchases are Android-only
src/lib/billing/razorpay.ts  Razorpay UPI/card checkout (native)
src/lib/billing/razorpay.web.ts  Web stub; Razorpay is Android-only
src/lib/access.ts        User's "ask the owner" request for full access
src/lib/push.ts          Owner push registration and unregistration
src/config/firebase.ts   Public Firebase config and price/label settings
src/components/LockedView.tsx  Locked-game screen with unlock CTA
src/app/login.tsx        Sign-in screen
src/app/paywall.tsx      Unlock screen (price and payment only)
src/app/access.tsx       Separate page to ask the owner for full access
src/app/requests.tsx     Owner-only queue of pending access requests
server/                  Cloudflare Worker: Play + Razorpay payments and entitlements
server/src/index.js      itty-router routes on the Fetch API
server/src/razorpay.js   Razorpay orders, signature checks, webhook handling
server/src/lib/          Firestore REST, Firebase Auth REST, FCM, Google OAuth
server/wrangler.jsonc    Worker name, entry point and non-secret vars
server/scripts/admin.mjs Owner CLI: grant / revoke / show / list
src/components/ui.tsx    Shared screen, top bar, stars and progress bar
src/theme.ts             Colours and class metadata
```

## Notes

- Games are offline; only sign-in, plan checks and payments need the network.
- Questions are generated randomly on each round, so games can be replayed.
- Tested on Chrome (bundled and served by Expo) and type-checked with `npx tsc --noEmit`.
- Generators were sampled over 66,000 questions/boards to check that every answer appears in its choices, choices are unique, and maths/time/fraction/alphabet answers are correct (including clock arithmetic, vowel counts, spelling blanks, dictionary order and picture first letters).

```
App ──(Play sheet)──▶ Google Play charges the parent and returns a purchase token
App ──(Firebase ID token + product ID + token)──▶ POST /api/play/verify
Server ──▶ Play Developer API purchases.products.get ──▶ valid + purchased?
Server ──▶ acknowledge with Play ──▶ write the claim (classAccess / traceAccess / premium)
App ──▶ reads the claim from its refreshed ID token ──▶ classes unlock
```

`kalquira_tier_1` … `kalquira_tier_5` each open one numbered class for as long as
Google Play reports that subscription paid. `kalquira_nursery_sub` does the same
for Nursery Trace & Write alone. The Family Pass (`kalquira_tier_6`) opens every
class and Nursery, and the one-time `kalquira_tier_7` opens them with no expiry.
A class subscription is stored as a single-class purchase with its grade, and
Nursery as a single-class purchase with the `nursery` grade, so one reader serves
all of them. The first two games in every class stay free, as do A–C, a–c and 1–3
in Nursery, and the owner account never pays. Owner tools can still grant full
access or individual classes without a purchase.

## 1. Local setup

```bash
cd server
npm install
cp .dev.vars.example .dev.vars   # then fill in the local secrets
npm run dev                       # wrangler dev, http://localhost:8787/health
```

Set `GOOGLE_APPLICATION_CREDENTIALS` (or `FIREBASE_SERVICE_ACCOUNT_JSON_FILE`)
to the downloaded `kidsplay-a7433-firebase-adminsdk-*.json` path. Do **not**
copy that file into the repo or the app — keep it in a non-synced folder
outside the checkout. `server/.env` and `server/.dev.vars` are gitignored; add
the path to `server/.env` (or your shell) before running the owner CLI. The
optional `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_FILE` works the same way for the
Play key, and is safer than pasting multiline JSON into `.env`.

## 2. Grant access without any payment (works today)

```bash
# from the repo root
export GOOGLE_APPLICATION_CREDENTIALS="/absolute/path/to/kidsplay-a7433-firebase-adminsdk-fbsvc-XXXXXX.json"
npm --prefix server run show  -- parent@example.com
npm --prefix server run grant -- parent@example.com                        # full access, one year
npm --prefix server run grant -- parent@example.com --class 2              # one class only
npm --prefix server run grant -- parent@example.com --days 30              # shorter unlock
npm --prefix server run revoke -- parent@example.com --class 2            # one class
npm --prefix server run revoke -- parent@example.com                      # everything
npm --prefix server run list
```

The buyer opens the app → paywall → **I have paid — check again**.

## 2a. Owner dashboard — every user and their classes in one page

Start the server and open **`http://localhost:4000/admin`** (or
`https://your-service.example.com/admin` once deployed). Sign in with an owner
account listed in `OWNER_EMAILS`; the page shows every Firebase account with its
email, uid, each active class and its expiry, the requested class, and last
sign-in.

- **Database:** Firebase Authentication already stores every user (email, uid,
  display name, timestamps) and the `classAccess` claim. Nothing else is needed.
- **Requests:** a user can tap **No payment? Ask the owner** on the class page,
  which stores `accessRequest: { status: 'pending', grade: 2 }`. The row shows a
  **Requested** pill with **Approve** / **Deny** buttons. Approve gives that
  class one year; Deny leaves the account on the free preview and records the
  decision. The user may ask again after ten minutes.
- **Grant:** pick an email and **All classes** (the ₹500 plan) or one class in
  the top box, or tap a **Class N** chip on a row. Leave *Days* blank for 365.
- **Revoke:** tap a class marked ✓ on a row to remove just that class, tap
  **Free only (2)** to remove every class, or use `POST /api/admin/revoke` with
  `{ email, grade }` / `{ email }`.
- **Push alerts:** owner devices registered through `POST /api/push/register`
  get an FCM notification the moment a request arrives, even with the app
  closed. Tapping it opens the owner's dedicated **Requests** screen. Sending uses
  the same service account; no extra key is needed. Tokens live in
  `server/data/push-tokens.json` (gitignored) or `PUSH_TOKENS_FILE`.
- **Who can open it:** only emails in `OWNER_EMAILS` (comma-separated). Every
  request to `/api/admin/*` verifies a Firebase ID token *and* that email, so a
  normal parent account cannot list users or change access even if they guess
  the URL.

The same operations remain available from the CLI in section 2.

| Route | Who | Purpose |
| --- | --- | --- |
| `POST /api/play/verify` | signed-in user | verify a Google Play purchase token, then grant what it bought |
| `GET /api/payments/razorpay/catalog` | signed-in user | Razorpay price list in paise and whether Razorpay is configured |
| `POST /api/payments/razorpay/order` | signed-in user | create a Razorpay order for a plan (rate-limited) |
| `POST /api/payments/razorpay/verify` | signed-in user | verify the checkout signature, then grant the plan |
| `POST /api/webhooks/razorpay` | Razorpay | signed webhook: capture, failure and refund events |
| `GET /api/content/papers?grade=N` | signed-in user | cloud test-paper list for one class |
| `GET /api/content/papers/:id` | paid user | one paper with its questions |
| `POST /api/content/offline` | paid user | signed, expiring offline pack |
| `POST /api/content/offline/verify` | signed-in user | re-check a stored offline licence |
| `POST /api/admin/content/publish` | owner only | create or replace one test paper |
| `POST /api/access/request` | signed-in user | ask the owner for one class |
| `POST /api/admin/approve` | owner only | grant the requested class for a year |
| `POST /api/admin/deny` | owner only | deny a pending request |
| `GET /api/admin/users` | owner only | every account with its classes and request state |
| `POST /api/admin/grant` | owner only | grant full access, or one class when `grade` is passed |
| `POST /api/admin/revoke` | owner only | remove one class, or all when no class is passed |
| `POST /api/push/register` | signed-in user | register this device for service/owner alerts |
| `POST /api/push/unregister` | signed-in user | stop alerts on that device (sign-out); only the token it registered |
| `GET /api/push/devices` | owner only | number of registered owner devices |
| `POST /api/push/test` | owner only | send a real test alert to every registered owner device |
| `GET /api/parent/pin/status` | signed-in user | whether a parent PIN exists and whether the gate is locked |
| `POST /api/parent/pin/setup` | signed-in user | create the first parent PIN (stored as a salted scrypt hash) |
| `POST /api/parent/pin/verify` | signed-in user | check a PIN, with a 5-attempt lockout |
| `POST /api/parent/pin/change` | signed-in user | replace a known PIN (old PIN required) |
| `POST /api/parent/pin/reset/request` | signed-in user | email a 6-digit reset code to the verified address |
| `POST /api/parent/pin/reset/confirm` | signed-in user | validate the code and set the new PIN |
| `POST /api/consent` | signed-in user | store the consent receipt (notice version, scope, time) |
| `GET /api/consent` | signed-in user | read back this account's consent receipt (access request) |

## 2b. Cloud test series

All test papers live on the server. Firestore collection `testSeries` holds one
document per paper; the app fetches them at open time, so publishing a paper
needs no new APK.

```bash
# with a service account configured
export GOOGLE_APPLICATION_CREDENTIALS="/absolute/path/to/kidsplay-a7433-firebase-adminsdk-fbsvc-XXXXXX.json"
npm --prefix server run seed            # write the built-in bank to Firestore
node server/scripts/seed-content.mjs --dry-run   # inspect without writing
```

The built-in bank is two maths, one English and one EVS paper per class, ten
questions each (`server/content-bank.mjs`). Until Firestore is enabled the server
serves that bank directly, so the feature works during setup; `seed` makes the
database the source of truth. Replace a paper with:

```bash
curl -X POST https://your-service.example.com/api/admin/content/publish \
  -H "Authorization: Bearer <owner Firebase ID token>" \
  -H 'Content-Type: application/json' \
  -d '{"paper":{"id":"class-3-maths-1","grade":3,"subject":"maths","title":"Maths Practice 1","durationMinutes":15,"questions":[{"id":"q1","prompt":"Add.","display":"12 + 9","choices":["21","20","22","19"],"answer":"21"}]}}'
```

### Offline packs

`POST /api/content/offline` answers with every paper in a class plus a licence:
`{ uid, grade, packId, contentHash, issuedAt, serverTime, expiresAt, signature }`.
The signature is HMAC-SHA256 with `CONTENT_SIGNING_SECRET` (falls back to
`CONTENT_SIGNING_SECRET`). The app stores it and enforces the expiry, the account
and a monotonic clock; expired packs are deleted. The server can re-check a
stored licence with `POST /api/content/offline/verify`. Set `OFFLINE_DAYS` (default
7) to change how long a download lasts. `CONTENT_SIGNING_SECRET` must be set on
the host — without it the server refuses to issue a download rather than send an
unsigned pack.

## 3. Google Play Billing

1. **Create the products.** Play Console → Monetize → Products. Create seven
   **subscriptions** and one **one-time product** with these exact IDs:

   | Product ID | Type | Suggested price | Unlocks |
   | --- | --- | --- | --- |
   | `kalquira_nursery_sub` | subscription | ₹500/yr | Nursery Trace & Write |
   | `kalquira_tier_1` | subscription | ₹500/yr | Class 1 |
   | `kalquira_tier_2` | subscription | ₹500/yr | Class 2 |
   | `kalquira_tier_3` | subscription | ₹500/yr | Class 3 |
   | `kalquira_tier_4` | subscription | ₹500/yr | Class 4 |
   | `kalquira_tier_5` | subscription | ₹500/yr | Class 5 |
   | `kalquira_tier_6` | subscription | ₹800/yr | all 5 classes + Nursery |
   | `kalquira_tier_7` | one-time | ₹1,499 | all 5 classes + Nursery, no expiry |

   Product IDs cannot be renamed later, and Play keeps a deleted ID reserved
   forever, so a rename always means a new ID. The app reads the price from Play,
   so change it in the console whenever you like — no new build, no app update.

2. **Create the verification service account.** Google Cloud Console → IAM →
   Service accounts → create one, add a JSON key. Then Play Console → Users and
   permissions → invite that service-account email and allow it to view
   financial data (or grant *Admin* for the one app).
3. **Set the server variables.** In production the JSON is a Cloudflare Worker
   secret (`npx wrangler secret put GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`, one
   line); locally it goes in `server/.dev.vars`, or point the owner CLI at the
   key file with `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_FILE`:

   ```
   GOOGLE_PLAY_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
   GOOGLE_PLAY_PACKAGE_NAME=com.yourname.kidsplay
   ACCESS_DAYS=365
   ```

   `GOOGLE_PLAY_PACKAGE_NAME` and `ACCESS_DAYS` are non-secret `vars` in
   `wrangler.jsonc`. Nothing Play-related is compiled into the app: the device
   never holds a Play API key.
4. **Deploy and check** `GET /health` answers `{"ok":true,"store":"google-play"}`.
5. **Test.** Upload a signed `.aab` to Closed Testing, add your Google account
   as a tester, install from the Play link and buy with a test card (or a
   licence-testing account). Purchases made from a sideloaded APK are not
   accepted by Play Billing.

The app sends `{ productId, purchaseToken, grade? }` to `POST /api/play/verify`
with its Firebase ID token. The server fetches the purchase from the Play
Developer API, refuses anything not `purchaseState: 0` (purchased), checks the
receipt belongs to this kalquira account, writes the claim, and acknowledges the
purchase. A token that was already applied is recognised in `paidPayments`, so a
restore or retry never adds a second year.

Nursery Trace & Write has its own subscription, `kalquira_nursery_sub`, and is
also included in the Family Pass (`kalquira_tier_6`) and Lifetime
(`kalquira_tier_7`). Play Console keeps the deleted `kalquira_nursery` ID
reserved forever, so it is only accepted on restore for purchases made before the
rename. Nursery writes a single-class purchase with the `nursery` grade either
way, so one reader serves both. A–C, a–c and 1–3 stay free for everyone.

## 4. Deploy — Cloudflare Workers

The server runs as one Cloudflare Worker (`server/src/index.js`), using
`itty-router` on the Fetch API. There is no Node runtime, no Express and no Vercel
project involved: Firebase is reached over its REST APIs with a service-account
OAuth token minted by Web Crypto-compatible `node:crypto`, and `firebase-admin`
is gone.

### 4.1 One-time setup

```bash
cd server
npm install                  # itty-router + the wrangler CLI
npx wrangler login           # opens the browser; or set CLOUDFLARE_API_TOKEN
```

`wrangler.jsonc` holds the Worker name (`kalquira-payments`), the entry point and
the **non-secret** configuration (`vars`). The defaults in that file match the
current app: package `com.yourname.kidsplay`, Firebase project
`kidsplay-a7433`, owner email and plan lengths.

### 4.2 Secrets (never committed)

Each of these is a Worker secret. `wrangler` prompts for the value; paste it, or
pipe a file in with `<`, which keeps the JSON on one line automatically:

```bash
cd server
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON < /path/to/kidsplay-firebase-adminsdk.json
npx wrangler secret put GOOGLE_PLAY_SERVICE_ACCOUNT_JSON < /path/to/play-service-account.json
npx wrangler secret put RTDN_WEBHOOK_SECRET
npx wrangler secret put CONTENT_SIGNING_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put RAZORPAY_KEY_ID
npx wrangler secret put RAZORPAY_KEY_SECRET
npx wrangler secret put RAZORPAY_WEBHOOK_SECRET
npx wrangler secret put SENTRY_DSN      # optional; empty disables Sentry
npx wrangler secret list      # shows the names, never the values
```

| Secret | Purpose |
| --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Firestore, Firebase Auth admin calls and FCM push |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Play Developer API purchase verification |
| `RTDN_WEBHOOK_SECRET` | the `?token=` in the Pub/Sub push URL; without it `/api/rtdn` answers 503 |
| `CONTENT_SIGNING_SECRET` | signs offline test-paper licences |
| `RESEND_API_KEY` | emails parent PIN reset codes; without it resets answer 503 |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | create Razorpay orders and read payments; the secret also verifies the app's checkout signature |
| `RAZORPAY_WEBHOOK_SECRET` | verifies `x-razorpay-signature` on `/api/webhooks/razorpay`; without it every webhook is refused |
| `SENTRY_DSN` | optional Sentry ingest URL for Worker 5xx events; empty means structured logs only |

Everything else — `GOOGLE_PLAY_PACKAGE_NAME`, `ACCESS_DAYS`, `OFFLINE_DAYS`,
`OWNER_EMAILS`, `PARENT_EMAIL_FROM`, `ENVIRONMENT`, `APP_RELEASE` and the public
Firebase web config — lives in
`vars` in `wrangler.jsonc`. For local development copy `.dev.vars.example` to
`.dev.vars` (gitignored); `wrangler dev` reads it.

### 4.3 Deploy and verify

```bash
cd server
npx wrangler deploy           # prints the live https://kalquira-payments.<subdomain>.workers.dev URL
curl https://<worker-url>/health
```

`/health` answers `{"ok":true,"store":"google-play","entitlements":"firestore","runtime":"cloudflare-workers"}`.
A missing binding is logged by name at request time and the route that needs it
answers 503 with a plain message — a secret is never echoed back to a client.

**RTDN:** in Google Cloud, point the Pub/Sub push subscription at
`https://<worker-url>/api/rtdn?token=<RTDN_WEBHOOK_SECRET>` (replace the old
service URL).

**Owner dashboard:** `https://<worker-url>/admin` — sign in with an owner email
from `OWNER_EMAILS`.

Then point the app at it:

```json
// eas.json → build.preview.env, and .github/workflows/android-*.yml
"EXPO_PUBLIC_PAYMENT_SERVER_URL": "https://<worker-url>"
```

The live URL is
`https://kalquira-payments.arunkumar-m20-iitkgp.workers.dev` and is already set in
`eas.json` (two profiles), both Android workflows and your local, gitignored
`.env`. No reference to the old Vercel host should remain.

For Google Play there is no purchase webhook beyond RTDN: Play holds the purchase
until the server acknowledges it, and the app re-checks `getAvailablePurchases()`
on every launch, so a purchase completed while the app was closed is verified and
acknowledged the next time it opens. If verification cannot reach this server, the
purchase is left unacknowledged (and therefore refundable by Google) rather than
granting access that was never checked. If you also offer Razorpay, add its
webhook as described in §6.

### 4.4 Retiring the old Vercel project

Only after the Worker answers `/health`, `/api/play/verify` and `/api/rtdn`
correctly and a purchase round-trip has been tested: delete the
`kalquira-payments` project in the Vercel dashboard (Project → Settings →
Delete). Nothing in this repository deploys to Vercel any more.

## 5. Go-live checklist (Google Play)

1. **Products live.** All four product IDs exist in Play Console, are *Active*,
   and carry the price you want parents to see.
2. **Licence testing.** Add your own Google account under Setup → Licence
   testing so test purchases are free.
3. **Service account.** The Play Developer API role is granted and
   `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` is set on the host.
4. **Closed testing.** Upload the `.aab` from
   `.github/workflows/android-release-aab.yml` (Actions → *Android Play Release
   (AAB)*) to the Closed Testing track, add testers, and walk through each plan:
   buy, force-stop the app, reopen (purchase restores), and Restore purchase on a
   second device signed into the same Google account.
5. **Refunds.** Refund a test purchase in Play Console → Order management and
   confirm the class locks again after the next entitlement refresh.
6. **Razorpay (if offered).** Switch both the Worker and the app build to live
   keys, add the live webhook, then make one real UPI payment and one full
   refund. Confirm the plan unlocks and the refund locks it again.

## Security notes

- The service-account key grants full control of the Firebase project. It lives
  in `server/` environment variables only — never in `app.json`, `extra`, or a
  committed file. `*adminsdk*.json` is in `.gitignore`.
- The Play Developer API service account belongs in a Cloudflare Worker secret
  in production (and in `server/.dev.vars` / a `*_FILE` path locally) only. It
  can read purchases; it must never be added to `EXPO_PUBLIC_*` or the app
  bundle.
- Every grant path asks Google Play about the purchase token before touching the
  claim, and a receipt is bound to the signed-in account through
  `obfuscatedAccountId`.
- Revoking every class calls `revokeRefreshTokens`, so the device cannot keep
  using an old full-access token.

## Scaling, caching and monitoring

The Worker is stateless: every request re-reads its bindings, all state lives in
Firestore or the cache, and there is no per-user data in module scope. Cloudflare
therefore runs as many isolates as the traffic needs and load-balances between
them automatically, so no extra load-balancer configuration is required. Keep it
that way when adding routes — no request may depend on a previous request
landing on the same isolate.

### Cache (optional Redis, with fallbacks)

`src/lib/cache.js` is a read-through cache with three tiers: an in-isolate map,
[Upstash Redis](https://upstash.com) over its HTTP REST API, and the Cloudflare
Cache API. To enable the shared Redis tier, set two Worker secrets:

```bash
wrangler secret put UPSTASH_REDIS_REST_URL
wrangler secret put UPSTASH_REDIS_REST_TOKEN
```

Cached data and TTLs:

| Key | TTL | Invalidated by |
| --- | --- | --- |
| `entitlement:<uid>` | 5 s | every entitlement write (grant, revoke, consume, PIN-free routes) |
| `papers:list:<grade>` | 60 s | `POST /api/admin/content/publish` |
| `papers:paper:<id>` | 5 min | `POST /api/admin/content/publish` |

The entitlement TTL is deliberately short — writes invalidate immediately, and
the app's Firestore subscription is still the real-time source of truth. Do not
raise it without checking the purchase flow.

### Background work

`src/lib/background.js` wraps `ctx.waitUntil`, so owner push alerts and PIN
notification emails finish after the response is sent. A floating promise used
to be cancelled when the Worker returned. Any new slow, non-essential side
effect should go through `background(request, …)`.

### Database

Firestore is reached over its REST API through the Worker's `fetch`, which
Cloudflare pools and reuses per isolate; there is no connection pool to size and
no count that can be exhausted by concurrency. Every query in this codebase
filters on one equality field (`testSeries.grade`, `playPurchases.uid`), so
Firestore's automatic single-field indexes serve them; no composite index is
required. If you add a query with a filter plus an order or range, declare the
composite index in `firestore.indexes.json` before deploying.

### Errors and metrics

Set `SENTRY_DSN` with `wrangler secret put` to send unhandled Worker exceptions
to Sentry. `APP_RELEASE` and `ENVIRONMENT` are non-secret `vars` in
`wrangler.jsonc`; bump `APP_RELEASE` with `package.json` on each deploy so an
event points at the build that produced it. Set the DSN empty to disable sending
while keeping the structured log lines.

### Admin system health + maintenance mode

The app's **Admin → System Health** tab calls `GET /admin/monitoring-summary`
(owner token required). The Worker does all external reads there:

| Secret | Purpose |
| --- | --- |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | unresolved issue count and recent crash groups; all three are needed, otherwise the card reports `not_configured` |
| `SENTRY_URL` | optional self-hosted Sentry base URL |
| `PLAY_CONSOLE_VITALS_URL` (or `PLAY_CONSOLE_DEVELOPER_ID` + `PLAY_CONSOLE_APP_ID`) | direct Android vitals deep link |
| `PLAY_REPORTING_SERVICE_ACCOUNT_JSON` | optional read-only Play key for crash/ANR rates; falls back to `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` |
| `ADMIN_KV` (a KV namespace binding, not a secret) | the maintenance flag and the sanitized Worker log the tab reads |

For the vitals numbers, enable the **Google Play Developer Reporting API** in
the service account's Google Cloud project and give that account *View app
information (read-only)* in Play Console. The Worker queries
`crashRateMetricSet` and `anrRateMetricSet` for the newest day in the last eight,
with the same 30-second deadline; a refused or unconfigured call becomes a
notice in the card, never a failed page.

Every outbound call has a 30-second deadline and each source fails on its own,
so one unavailable API does not break the screen. The response never includes a
token, a request body, an email or child data.

**Maintenance mode.** Bind `ADMIN_KV` and flip the switch from Admin →
Maintenance, or set the flag directly:

```bash
cd server
npx wrangler kv namespace create ADMIN_KV   # paste the id into wrangler.jsonc
npx wrangler deploy
```

With the flag ON, every non-admin request answers **503**
`{"maintenance":true,"message":"Please try again in some time."}` with
`Retry-After: 300`. `/health`, `/config`, verified admin routes (`/admin/*`,
`/api/admin/*` with an owner token) and the signature-checked Razorpay/RTDN
webhooks keep working, so a patch can be verified and a paid purchase is never
lost. Without KV, set `MAINTENANCE_MODE=true` in the Cloudflare dashboard or
`wrangler.jsonc` (KV wins when both exist).

Both reporters scrub emails, bearer tokens, Razorpay keys, Firebase web keys and
signed URL parameters before anything is sent. `GET /api/health/details` (owner
token required) reports cache counters and whether Sentry is active; the public
`GET /health` only confirms the Worker is up. Every request logs one structured
line with its status and duration. On the app side, set
`EXPO_PUBLIC_SENTRY_DSN` to capture unhandled JS errors and promise rejections
after sign-in (the DPDP consent gate), and the root error boundary reports
render-time crashes.
