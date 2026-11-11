# kalquira — Class 1 to 5

A colourful learning app for kids in Class 1–5 with **maths and alphabet games**, plus **cloud test papers** for every class. Built with **Expo (SDK 58)** and **Expo Router**, it runs as an Android app and in **Google Chrome** from the same codebase.

## What is inside

Pick a class, then pick a game. Every game has **10 questions** and awards **up to 3 stars**; stars are saved on the device (AsyncStorage / localStorage).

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
- **Trace & Write** — the nursery module for children below Class 1: dotted, numbered stroke guides for A–Z, a–z and 1–20, a touch canvas that checks order and direction, and a cheer when a character is finished.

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
- **Full access — ₹499:** one plan unlocks every game and every test paper in
  Classes 1–5 for a full year. There is no per-class purchase any more; older
  single-class grants keep working.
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
- **Full access — ₹499 a year:** paying sets a `premium` custom claim with a
  `premiumUntil` expiry and unlocks immediately, with no owner approval needed.
  Owner approval sets the same claim. Claims are signed by Google, so they
  cannot be faked by editing the app or its local storage, and they follow the
  account to every device.

Entitlement lives in the ID token, so it works offline for the token's lifetime
and for up to 7 days from the last successful check after that. Test papers
follow the same rule and can be downloaded for offline use with their own
expiry (see *Cloud test series* below).

## Cloud test series and offline downloads

Test papers are **not bundled in the app**. The server keeps them in Firestore
(collection `testSeries`) and the app fetches the list and the questions at open
time, so the owner can publish new papers without shipping a new build.

- **Owner publishes:** `npm --prefix server run seed` writes the built-in bank
  (2 maths, 1 English and 1 EVS paper per class, 10 questions each) to Firestore.
  Individual papers can be replaced with `POST /api/admin/content/publish`
  (owner token). If Firestore is not enabled yet, the server serves the same
  built-in bank from `server/content-bank.mjs` — still server-side, never in the
  APK.
- **App:** Class screen → **Test papers**. The list comes from
  `GET /api/content/papers?grade=N`; opening a paper fetches its questions from
  `GET /api/content/papers/:id`. Marking and scoring happen on the device.
- **Offline download:** a paid account taps **Download**. The server returns a
  licence signed with `CONTENT_SIGNING_SECRET`, bound to the account uid, the
  class and an expiry (`OFFLINE_DAYS`, default 7). The app stores it in
  AsyncStorage and refuses to open it after that time, on another account, or
  when the device clock is moved backwards. Expired packs are deleted and must be
  downloaded again. Opening the test-papers screen online re-checks the licence
  with `POST /api/content/offline/verify` and drops a rejected pack.
- **Entitlement:** lists are visible to any signed-in account; questions and
  downloads require the ₹499 full-access plan (or a legacy single-class grant
  that covers that class).

The server routes are:

| Route | Who | Purpose |
| --- | --- | --- |
| `GET /api/content/papers?grade=N` | signed-in | paper list for one class |
| `GET /api/content/papers/:id` | paid | one paper with its questions |
| `POST /api/content/offline` | paid | signed, expiring offline pack |
| `POST /api/content/offline/verify` | signed-in | re-check a stored licence |
| `POST /api/admin/content/publish` | owner | create or replace one paper |

## Build the installable APK

On this machine, with the Android SDK installed (no EAS account needed):

```bash
cd android && ./gradlew assembleRelease   # → android/app/build/outputs/apk/release/app-release.apk
```

Or in the cloud:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Both produce an installable **APK** (`preview` is internal distribution). The
Android package is `com.kidsplay.app`, which matches the registered Firebase
Android app in `google-services.json`. Copy the APK to the phone and open it; the
local build is signed with the debug keystore, so allow "install unknown apps"
once.

### Google Play release (AAB)

`.github/workflows/android-play-release.yml` builds a **signed App Bundle** and
an APK on every `v*` tag or manual run, then uploads the bundle to Google Play
when the Play service-account secret is configured. The Play app is published
under the developer account **ArunTech Labs** (set that name in Play Console →
Account details; it is not an app setting).

1. Create the app in Play Console with package name `com.kidsplay.app` — the
   same value as `app.json → expo.android.package`. Changing the package after
   the first upload creates a different app and breaks Google Sign-In.
2. Complete the store listing, content rating, data-safety form and the
   privacy policy URL.

   **Billing policy:** Google Play requires Play Billing for in-app digital
   purchases. The ₹499 plan currently uses Razorpay (`react-native-razorpay`),
   which is fine for internal/closed testing but risks rejection on a production
   Play listing. Before publishing to production, either move the plan to Play
   Billing or sell full access outside the app (website) and only sign in inside
   the app.
3. Create a Play Console service account (Setup → API access), grant it
   *Release to testing tracks* (or Admin), download the JSON key, and store it as
   the repository secret `PLAY_SERVICE_ACCOUNT_JSON`.
4. Add the four signing secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`,
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`). Use the same upload key
   as the existing APK workflow.
5. Run **Android Play Release (AAB)** from the Actions tab, choose the track
   (`internal` by default; `production` marks the release completed), or push a
   tag such as `v1.0.0`. The first upload must be done by hand in Play Console;
   later runs can replace it.

`npx eas-cli@latest build --platform android --profile production` produces the
same AAB locally/through EAS if you prefer; `eas submit` can upload it instead of
the GitHub Action.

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

   Google matches the app by `android.package` + fingerprint, so the fingerprint
   must sit on the Android app whose package name equals `android.package` in
   `app.json`. Renaming the app is safe (that is only `expo.name`); changing
   `android.package` makes every installed build fail with `DEVELOPER_ERROR`
   until that new package is registered too.

   `npm run fingerprints` prints the SHA-1 and SHA-256 of the local keystores to
   paste there (EAS-built APKs are signed with a key on Expo's servers, which the
   command names a way to read off the phone).
3. Enable **Firestore** (Native mode). The server uses it for the maintenance
   flag and the test papers; the app only reads through the server, so there are
   no security rules to maintain.

### 2. Unlock a buyer — or anyone you choose

```bash
export GOOGLE_APPLICATION_CREDENTIALS="/absolute/path/to/kidsplay-a7433-firebase-adminsdk-fbsvc-XXXXXX.json"
npm --prefix server install          # first time only
npm run admin -- grant parent@example.com          # full access, one year
npm run admin -- grant parent@example.com --class 2 # one class only
npm run admin -- show  parent@example.com
npm run admin -- list
```

The buyer taps **I have paid — check again** on the paywall and the whole app
opens. `--days 30` gives a shorter unlock. This is the same command the owner
uses to give full access to anyone for free — no payment and no code change.

A user can instead request access from the separate **Request full access** page
(linked from the paywall). It asks for the ₹499 plan, which the owner approves
for the whole app. In **Manage users** every account also has one chip per class
(for single-class courtesies), plus two actions:

- **Class 1 … Class 5** — tap a class to give it for a year. Tap a class marked
  ✓ again to take just that class back; the other classes keep their own expiry.
  On a pending request, granting the requested class also approves it.
- **Free only (2)** — remove every class, leaving only the two free games per
  class. On a pending request this records the denial.
- **Leave as it is** — change nothing; a pending request stays waiting.

A parent's device picks up a removed class the next time the app returns to the
foreground, because it refreshes its token then.

Approval grants the full-access plan for a year; denial leaves the free preview in
place. The server's `/admin` page still offers Grant, Revoke and Approve/Deny for
the same accounts.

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
to manual activation and no payment button is shown. One order buys the ₹499
full-access plan (`PRICE_PAISE=49900`, `ACCESS_DAYS=365`).

### 6. Maintenance mode (global kill switch)

The owner can take the whole app offline in one tap from **Manage users →
Maintenance mode**:

1. Enable **Firestore** in the Firebase project (Native mode; the default rules
   are fine because the app never reads or writes Firestore directly).
2. Sign in as the owner, open **Manage users**, flip the switch and confirm.
3. Every other account is replaced by a full-screen maintenance message within
   about 30 seconds, or as soon as the app is reopened. The owner keeps playing,
   testing and managing the app while it is down for everyone else.

The flag is one document, `config/app`, written only by the payment server. If
the switch reports **404**, the deployed server is older than this code —
redeploy the `server/` directory (see [`server/README.md`](server/README.md#4-deploy)).
It looks like this:

```
maintenanceEnabled: true
maintenanceMessage: "kalquira is taking a short break…"
maintenanceUpdatedAt: 1760000000000
maintenanceUpdatedBy: "arunkumar.m20.iitkgp@gmail.com"
```

Devices read it through the public `GET /api/config`; `POST
/api/admin/maintenance` is owner-only (the same `OWNER_EMAILS` allowlist as the
rest of the admin API). A device that launches without a network keeps the last
flag for up to 12 hours, so a stale "down" flag can never lock a family out for
good. If Firestore itself is unreachable, set `MAINTENANCE_MODE=true` on the
server host as an emergency override; that override cannot be switched off from
the app. The owner is recognised by `src/config/owner.ts`, so the bypass works
before any network round-trip.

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
  class/[grade].tsx      Activity list for a class + test papers entry
  tests/[grade].tsx      Cloud test papers for a class, with offline download
  test/[id].tsx          Play one cloud test paper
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
src/lib/entitlement.tsx  Full-access claim reading, owner access + free-tier rules
src/lib/testSeries.ts    Cloud test papers + signed, expiring offline packs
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
src/app/paywall.tsx      ₹499 full-access plan (price and payment only)
src/app/access.tsx       Separate page to ask the owner for full access
src/app/  requests.tsx     Owner-only queue of pending access requests
  tracing.tsx      Nursery trace & write module (A–Z, a–z, 1–20)
src/data/tracing.ts      Stroke guides and character groups for tracing
src/lib/tracePath.ts     SVG path sampling and direction-aware stroke checker
src/components/TracingCanvas.tsx  Touch canvas with guides, dots and arrows
src/lib/sfx.ts           Short stroke and cheer chimes (expo-audio)
src/lib/maintenance.tsx  Kill-switch polling, cache and owner bypass
src/components/MaintenanceScreen.tsx  Full-screen maintenance block
server/                  Razorpay + Firebase Admin payment/content service
server/config.mjs        Firestore-backed maintenance flag
server/content.mjs       Firestore test papers + signed offline packs
server/content-bank.mjs Built-in test bank (seeded into Firestore)
server/scripts/admin.mjs Owner CLI: grant / revoke / show / list
server/scripts/seed-content.mjs  Copy the test bank into Firestore
src/components/ui.tsx    Shared screen, top bar, stars and progress bar
src/theme.ts             Colours and class metadata
assets/animations/baby-milestones.gif  Nursery loop: a baby sleeps in a cradle,
                         wakes, takes its first steps, then sits and writes
scripts/make-baby-animation.mjs  Draws that loop from code: node scripts/make-baby-animation.mjs
.github/workflows/android-play-release.yml  Signed AAB → Google Play
```

## Notes

- Games are offline; only sign-in, plan checks, payments and test papers need
  the network. Downloaded test papers work offline until their licence expires.
- Tracing uses `react-native-svg` and `expo-audio`, which add native code: make a new development or release build once after pulling this change. Both modules are included in Expo Go.
- Questions are generated randomly on each round, so games can be replayed.
- Tested on Chrome (bundled and served by Expo) and type-checked with `npx tsc --noEmit`.
- Generators were sampled over 66,000 questions/boards to check that every answer appears in its choices, choices are unique, and maths/time/fraction/alphabet answers are correct (including clock arithmetic, vowel counts, spelling blanks, dictionary order and picture first letters).
