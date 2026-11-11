# kalquira server

Tiny Express service that turns a Razorpay payment into a one-year, full-access
Firebase custom claim (`premium: true`, `premiumUntil`), serves the cloud test
series, and signs time-bound offline packs. It is the **only** place the
service-account key is used. The app itself signs in with Google, so sign-in
needs no server call.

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
- **Full access — ₹499 a year:** one payment sets `premium: true` and
  `premiumUntil` on the Firebase account and unlocks every class immediately,
  with no owner approval needed. Owner approval sets the same claim. Claims are
  signed by Google, so they cannot be faked by editing the app or its local
  storage, and they follow the account to every device. The older per-class
  `classAccess` claim is still honoured for accounts bought before this plan.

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

Both produce an installable **APK** (`preview` is internal distribution). TheAndroid package is `com.kidsplay.app`, which matches the registered Firebase Android app in `google-services.json`. Copy the APK to the phone and open it; the local build is signed with the debug keystore, so allow "install unknown apps" once.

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
release build**, not in Expo Go. The app registers the owner's FCM device token
with the payment server, which sends the alert with the same service account it
already uses for claims.

1. Build again after this change: `npx expo run:android`, or
   `npx eas-cli@latest build --platform android --profile preview`.
2. In Firebase Console → Project settings → Cloud Messaging, make sure the
   Firebase Cloud Messaging API is enabled (normally already on).
3. Sign in as an owner on the phone and allow notifications when asked. The
   token registers automatically and the server stores it.
4. Check with `GET /api/push/devices` (owner token) or the server log; the
   server needs no extra key beyond `GOOGLE_APPLICATION_CREDENTIALS`.

Alerts are best effort: if the owner has never opened the new build, or the
server host has an ephemeral disk and restarted, opening the app registers the
device again. The in-app request count still works without push.

### 5. Online payments (Razorpay)

`server/` is a small Express service that creates the Razorpay order, verifies
the payment signature and writes the claim. Android and iOS open Razorpay's
**native Checkout** (`react-native-razorpay`, so this needs a development or
preview build — not Expo Go); Chrome uses the server's hosted checkout page.
See [`server/README.md`](server/README.md) for the webhook and deployment.

**The only values still missing are the two Razorpay keys.** Paste them into
`server/.env` — nowhere else:

```
RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
```

The server hands the app its publishable key id with each order, so no key is
compiled into the APK and the secret never leaves the server. Then point the app
at the server with `EXPO_PUBLIC_PAYMENT_SERVER_URL` (already set in
`eas.json → build.preview.env`). Until that URL is set, the paywall falls back
to manual activation and no payment button is shown.

### 6. Maintenance mode (global kill switch)

The owner can take the whole app offline in one tap from **Manage users →
Maintenance mode**:

1. Enable **Firestore** in the Firebase project (Native mode; the default rules
   are fine because the app never reads or writes Firestore directly).
2. Sign in as the owner, open **Manage users**, flip the switch and confirm.
3. Every other account is replaced by a full-screen maintenance message within
   about 30 seconds, or as soon as the app is reopened. The owner keeps playing,
   testing and managing the app while it is down for everyone else.

The flag is one document, `config/app`, written only by the payment server.
Devices read it through the public `GET /api/config`; `POST
/api/admin/maintenance` is owner-only (the same `OWNER_EMAILS` allowlist as the
rest of the admin API). A device that launches without a network keeps the last
flag for up to 12 hours, so a stale "down" flag can never lock a family out for
good. If Firestore itself is unreachable, set `MAINTENANCE_MODE=true` on the
server host as an emergency override; that override cannot be switched off from
the app.

## Secrets — read this once

| File | Where it belongs |
| --- | --- |
| `google-services.json` | In the repo and inside the APK. It is client config, not a secret. |
| `kidsplay-*-firebase-adminsdk-*.json` | **Server/CLI only.** It grants full control of the Firebase project. |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | `server/.env` (or the host's env vars) only. The key id is also sent to the app with each order; the secret never is. |

`*adminsdk*.json`, `service-account*.json` and `.env` are gitignored. The admin key
is read from `GOOGLE_APPLICATION_CREDENTIALS` (or `FIREBASE_SERVICE_ACCOUNT_JSON`
on a host) and is never imported by app code — the exported bundle contains no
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
src/lib/purchase.ts      Razorpay order + checkout (native SDK, web page)
src/lib/nativeCheckout.ts  Native Razorpay Checkout for Android/iOS
src/lib/nativeCheckout.web.ts  Web stub; Chrome uses the hosted page
src/lib/checkoutTypes.ts Order/payment field types shared with the server
src/lib/access.ts        User's "ask the owner" request for full access
src/lib/push.ts          Owner push registration and unregistration
src/config/firebase.ts   Public Firebase config and price/label settings
src/components/LockedView.tsx  Locked-game screen with unlock CTA
src/app/login.tsx        Sign-in screen
src/app/paywall.tsx      Unlock screen (price and payment only)
src/app/access.tsx       Separate page to ask the owner for full access
src/app/requests.tsx     Owner-only queue of pending access requests
server/                  Razorpay + Firebase Admin payment service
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
App ──(Firebase ID token + class)──▶ POST /api/orders ──▶ Razorpay order + key id
Android/iOS: app ──▶ native Razorpay Checkout ──▶ POST /api/payments/verify
Chrome:      app ──▶ GET /checkout (hosted page) ──▶ POST /api/verify
Either ──▶ HMAC check + captured check ──▶ classAccess claim on the user
App ──▶ reads the claim from its refreshed ID token ──▶ that class unlocks
```

The full-access plan costs `PRICE_PAISE` (₹499) for `ACCESS_DAYS` (365) and
unlocks every class. The first two games in every class stay free. Single-class
grants remain available to the owner for courtesies and for accounts bought
before this plan.

## 1. Local setup

```bash
cd server
npm install
cp .env.example .env      # then fill it in
npm start                 # http://localhost:4000/health
```

Set `GOOGLE_APPLICATION_CREDENTIALS` to the downloaded
`kidsplay-a7433-firebase-adminsdk-*.json` path. Do **not** copy that file into
the repo or the app. `server/.env` is gitignored and already holds the Razorpay
test keys; add the service-account path to it (or your shell) before granting
anything.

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
- **Grant:** pick an email and **All classes** (the ₹499 plan) or one class in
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
| `POST /api/orders` | signed-in user | create a Razorpay order for the ₹499 full-access plan |
| `POST /api/payments/verify` | signed-in user | verify a native-checkout payment, then grant full access |
| `POST /api/verify` | hosted page | verify a web-checkout payment, then grant full access |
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
| `POST /api/push/register` | owner only | register the owner's device for request alerts |
| `POST /api/push/unregister` | owner only | stop alerts on that device (sign-out) |
| `GET /api/push/devices` | owner only | number of registered owner devices |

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
`CHECKOUT_STATE_SECRET`). The app stores it and enforces the expiry, the account
and a monotonic clock; expired packs are deleted. The server can re-check a
stored licence with `POST /api/content/offline/verify`. Set `OFFLINE_DAYS` (default
7) to change how long a download lasts. `CONTENT_SIGNING_SECRET` must be set on
the host — without it the server refuses to issue a download rather than send an
unsigned pack.

## 3. Razorpay

1. Create an account at <https://dashboard.razorpay.com> and finish KYC.
2. Account & Settings → API Keys → generate. Start with the **test** keys.
3. Paste both values into **`server/.env`** — the only file that needs them:

   ```
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
   ```

   Nothing goes into the app, `app.json` or any `EXPO_PUBLIC_*` variable. The
   server hands the app its **publishable key id** with each order; the secret
   stays here.
4. Set `PRICE_PAISE` (49900 = ₹499 for the full-access plan) and match
   `EXPO_PUBLIC_PRICE_LABEL` in the app. Set `ACCESS_DAYS` (365) if you change
   the length of access.
5. Restart the server and check `GET /health` reports `"configured": true`.
6. Test with Razorpay's test cards, then swap in live keys.

Android and iOS open the **native `react-native-razorpay` Checkout** in the app
(`RazorpayCheckout.open`), then post the three returned fields to
`POST /api/payments/verify`. That route fetches the order from Razorpay, checks
it belongs to the caller and costs `PRICE_PAISE`, re-builds the HMAC signature
with the secret, checks the payment is actually captured, and only then writes
the `classAccess` claim. Chrome has no native Checkout, so the web build uses
the hosted `/checkout` page and `POST /api/verify` instead. Neither path ever
puts the secret in the APK.

## 4. Deploy

Any host that runs Node 20+ and gives you an HTTPS URL works (Render, Railway,
Fly.io, a VPS). Vercel also works with the included `api/index.mjs` wrapper.

> **Redeploy after pulling server changes.** The app talks to the deployed build,
> not this folder. If `/api/config` or `/api/admin/maintenance` answers **404**
> while `/health` and `/api/admin/users` work, the host is running an older
> server. Redeploy the `server/` directory:
>
> ```bash
> cd server
> npx vercel@latest --prod      # once linked to the kalquira-payments project
> ```
>
> Or commit and push the `server/` changes if the Vercel project is connected to
> the repository. The maintenance switch, cloud test papers and offline
> downloads only exist in the newer server code.

Set these environment variables on the host:

| Variable | Value |
| --- | --- |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | live keys |
| `RAZORPAY_WEBHOOK_SECRET` | secret from the webhook settings |
| `PRICE_PAISE` | `49900` or your full-access price |
| `ACCESS_DAYS` | `365` |
| `OFFLINE_DAYS` | `7` — how long a downloaded paper pack stays usable |
| `CONTENT_SIGNING_SECRET` | 64 hex chars; signs offline test-paper licences |
| `PUBLIC_URL` | `https://your-service.example.com` |
| `CHECKOUT_STATE_SECRET` | 64 hex chars, random |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | the whole service-account JSON, one line |
| `PUSH_TOKENS_FILE` | optional path for owner push tokens (default `server/data/push-tokens.json`) |

Then point the app at it:

```json
// eas.json → build.preview.env
"EXPO_PUBLIC_PAYMENT_SERVER_URL": "https://your-service.example.com"
```

Add a webhook in Razorpay → `https://your-service.example.com/webhooks/razorpay`,
secret = `RAZORPAY_WEBHOOK_SECRET`, events `payment.captured` and `order.paid`.
The webhook is what guarantees a parent is unlocked even if they close the
browser before the app returns.

It can also be registered from the API. Note that `events` must be an object
map, not the array shown in Razorpay's SDK docs (`Invalid event name/names` is
what an array gets you):

```bash
curl -u "$RAZORPAY_KEY_ID:$RAZORPAY_KEY_SECRET" \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://your-service.example.com/webhooks/razorpay",
       "secret":"<RAZORPAY_WEBHOOK_SECRET>",
       "events":{"payment.captured":true,"order.paid":true},
       "active":true}' \
  https://api.razorpay.com/v1/webhooks
```

One payment reaches the server twice (the app's verify call and the webhook, or
a webhook retry), so `grantClassAccess` remembers the last few payment ids in
`paidPayments` and applies each one only once — the double delivery cannot add
a second year.

## 5. Go-live checklist (Razorpay)

1. **Accept live payments.** Finish KYC in the Razorpay dashboard, generate a
   `rzp_live_…` key pair, and put it in the host's `RAZORPAY_KEY_ID` /
   `RAZORPAY_KEY_SECRET`. Nothing in the app changes: the publishable key id is
   handed out with each order, so no key is compiled into the APK. Keep the test
   pair for local work.
2. **Payment capture.** If the account uses *automatic* capture, payments arrive
   as `captured` and nothing is needed. If it uses *manual* capture, a payment
   arrives as `authorized` and is refunded after five days unless captured — so
   the server captures it itself (`POST /payments/:id/capture`) on both the
   verify call and the `payment.authorized` webhook, and only writes the class
   claim once the payment is `captured`. A capture failure answers the webhook
   with `500` so Razorpay retries instead of the payment silently expiring.
3. **Set up webhooks.** One webhook at `https://your-service.example.com/webhooks/razorpay`
   with `RAZORPAY_WEBHOOK_SECRET` as its secret and these three events:
   `payment.authorized`, `payment.captured`, `order.paid`. Check
   `GET /v1/webhooks` to confirm it is `active: true`; the server logs one line
   per delivery (`razorpay webhook <event> order=… uid=… grade=…`).

Before going live, the whole flow can be exercised in test mode with the test
card `4100 2800 0000 1007`, any future expiry, any CVV and any 4–10 digit OTP.

## Security notes

- The service-account key grants full control of the Firebase project. It lives
  in `server/` environment variables only — never in `app.json`, `extra`, or a
  committed file. `*adminsdk*.json` is in `.gitignore`.
- The Razorpay secret belongs in `server/.env` only. It is not part of the app
  and must never be added to `EXPO_PUBLIC_*`.
- Every grant path checks a Razorpay HMAC signature (or a signed webhook) before
  touching the claim, and the order amount is compared with `PRICE_PAISE`.
- Checkout links are HMAC-signed, name the class, and expire after 30 minutes.
- Revoking every class calls `revokeRefreshTokens`, so the device cannot keep
  using an old full-access token.
