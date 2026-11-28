# kalquira — Class 1 to 5

A colourful learning app for kids in Class 1–5 with **maths and alphabet games**, plus **cloud test papers** for every class. Built with **Expo (SDK 58)** and **Expo Router**, it runs as an Android app and in **Google Chrome** from the same codebase.

Contributions follow the Gitflow branches, pull-request checklist and required CI gates in [`CONTRIBUTING.md`](CONTRIBUTING.md).

## What is inside

Pick a class, then pick a game. Every game has **10 questions** and awards **up to 3 stars**; stars are saved on the device (AsyncStorage / localStorage) **per child profile**.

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
- **Trace & Write** — the nursery module for children below Class 1: a practice sheet for every character in A–Z, a–z and 1–20. The model at the top draws itself stroke by stroke with a moving pen, then three trace boxes below it check order and direction. Each finished box sparkles and pops, and finishing all three earns confetti, a cheer and a spoken "Great job!". A, B, C, a, b, c and 1, 2, 3 are free; every other character shows the animated model but opens with the Nursery plan, a paid class pack or full access.

Class screens are split into **Maths games** and **Alphabet games**, and all stars feed the same per-class progress. Worded questions use short sentences with big tap targets, and each round mixes several question types for the class.

Progress (stars per activity, best score, games played) appears on the home screen and class screen. A "Play again" button starts a fresh set of questions.

## Children, tabs and the parent dashboard

The app has four bottom tabs: **Play**, **Progress**, **Rewards** and **Parent**, shown as a floating rounded bar above the system navigation area. Game and class screens open on top of them full-screen and return with the back arrow. Every tab screen pads its scroll content by the bar's full height, so the last card always scrolls clear of it.

- **Up to three child profiles** per signed-in account. The switcher above the Play, Progress, Rewards and Parent screens changes the active child everywhere: stars, games played, best scores, time, traced characters and “Continue …” labels all follow that profile.
- Each profile stores a **name** and a **class** (Nursery or Class 1–5). The Play tab greets the child by name and shows `Continue Class 3 Activity` (or `Continue Nursery Activity`) based on their class and last finished game.
- A profile is added, renamed, switched or deleted in **Children** (`/children`, reachable from the switcher). Deleting a profile removes that child’s progress and tracing record from the device; the last profile cannot be deleted.
- The **Parent** tab, the **Children** profile screen and the Google Play purchase/restore actions are behind a four-digit parent PIN. The PIN is created on first use and checked by the server; only a salted scrypt hash is stored in Firestore (`parentControls/{uid}`), never on the device. A forgotten PIN is reset with a 6-digit code emailed to the account's verified address. It unlocks for the app session and the dashboard has a **Lock** button and a **Change PIN** form.
- The dashboard shows every child side by side (stars, average best score, games) and, for the selected child: games played, average best score, time spent, stars, Nursery traced count, completion/accuracy/time per class, and strong (≥80%) and weak (<50%) areas.
- Existing progress saved by an older build is migrated into the first profile on first launch, so nothing already earned is lost.
- **Child data never leaves the device.** Names, classes, stars, scores and time are stored only in local storage, keyed per profile. No API route accepts or returns a child profile, and nothing about a child goes into Firestore, push payloads or crash reports.
- **A neutral age screen and parental gate come first.** Someone under 18 cannot create an account: the app asks who is setting it up and tells a child to fetch a parent, who passes an arithmetic adult check. The Privacy Policy and Terms open as native screens before or after sign-in; the support email still needs that adult check because it leaves the app. Purchases, profile editing, sign-out and account deletion sit behind the parent PIN. The adult confirmation is stored locally with the privacy-notice version and sent to the server as a consent receipt (version, scope, time only).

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
- **Per-block access — ₹500 each:** the paywall lists Trace & Write and
  Classes 1–5 as separate one-year blocks, so a family pays only for what it
  needs. A class block unlocks that class's games and test papers; the Trace &
  Write block unlocks every character except the free A–C, a–c and 1–3. The
  paywall shows no class picker. Previously issued full-access claims remain
  supported.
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
- **Paid class access:** payment sets a signed `classAccess` claim for the class
  opened from the app. Owner approval can still grant full access or an
  individual class. Claims follow the account to every device.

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
  built-in bank from `server/src/content-bank.js` — still server-side, never in the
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
  downloads require class access for that grade (or full access).

The server routes are:

| Route | Who | Purpose |
| --- | --- | --- |
| `GET /api/content/papers?grade=N` | signed-in | paper list for one class |
| `GET /api/content/papers/:id` | paid | one paper with its questions |
| `POST /api/content/offline` | paid | signed, expiring offline pack |
| `POST /api/content/offline/verify` | signed-in | re-check a stored licence |
| `POST /api/admin/content/publish` | owner | create or replace one paper |

## Build the installable APK

With the Android SDK installed (no EAS account needed), configure the upload key
in `~/.gradle/gradle.properties` (never commit this file):

```properties
MYAPP_UPLOAD_STORE_FILE=my-upload-key.keystore
MYAPP_UPLOAD_KEY_ALIAS=my-key-alias
MYAPP_UPLOAD_STORE_PASSWORD=<keystore-password>
MYAPP_UPLOAD_KEY_PASSWORD=<key-password>
```

The keystore belongs at `android/app/my-upload-key.keystore`. Then build locally:

```powershell
cd android
.\gradlew.bat assembleRelease bundleRelease
```

The generated release build uses `app.json` version `1.0.3` and version code `4`,
and signs with the upload key when the properties above are configured. Local
release tasks fail if those properties are missing rather than creating a
debug-signed artifact. GitHub Actions injects the upload key from repository
secrets; development builds continue to use the debug key.

Or in the cloud:

```bash
npx eas-cli@latest build --platform android --profile preview
```

Both produce an installable **APK** (`preview` is internal distribution). The
Android package is `com.yourname.kidsplay`, which matches the registered Firebase
Android app in `google-services.json`. Copy the APK to the phone and open it;
allow "install unknown apps" once.

### Legacy package: `com.kidsplay.app` — leave it untouched

This project used to ship as `com.kidsplay.app`. It now ships as
`com.yourname.kidsplay`, and the two are **separate app identities**: they install
side by side, upgrade independently, and never share a Play listing, signing key,
install, or signed-in session.

The old package still appears in places this repository does not generate, so it
cannot be deleted from here:

- `google-services.json` (generated by the Firebase console) still lists an
  Android app for `com.kidsplay.app` with its own OAuth clients. Those entries
  are inert — the google-services Gradle plugin only reads the client whose
  `package_name` matches `applicationId` — so they contribute nothing to the new
  build.
- Phones and any Play testing track that ever installed the old build still hold
  it under that id.

**The legacy package must not be modified, referenced, or touched:**

1. Never set `expo.android.package` back to it, and never point a build at it —
   no `applicationId`, Play `packageName`, EAS profile, `adb` target, deep link,
   store listing, or server allowlist.
2. Do not hand-edit or delete the `com.kidsplay.app` entries in
   `google-services.json`. The file is console-generated: pruning it diverges
   from the console, is undone by the next download, and hand edits there have
   broken sign-in before. Change fingerprints in the Firebase console and
   re-download the file instead.
3. Do not "fix", migrate, rename, or update the old package anywhere. It is
   frozen — leave its Firebase entries and any Play listing or installed copy
   exactly as they are; nothing in this repo may depend on it.
4. Never hand-edit the generated `android/` project either (see AGENTS.md). If
   `android/app/build.gradle` shows `com.kidsplay.app`, it was generated before
   the rename: back up `android/app/my-upload-key.keystore`, then run
   `npx expo prebuild --platform android --no-install` rather than patching the
   two lines.

Confirm the tracked tree is still decoupled:

```bash
# expected: no output (the two files named below are the only allowed matches)
git grep -n "com\.kidsplay\.app" -- . \
  ':!google-services.json' ':!README.md' ':!server/README.md'
```

Any hit outside the generated Firebase file and this documentation is a
regression — usually a workflow that would publish, or a stale `android/`
project that would build, the legacy app instead of `com.yourname.kidsplay`.

### "I installed the new build but nothing changed"

Android silently refuses to replace an app that was signed with a **different
key**, and the old copy stays on the phone instead — `adb install` and the
file manager report the failure, but opening the APK once and tapping through
can look like a no-op. Local release builds use the upload key when configured;
development builds use the debug key.

If a new build does not appear:

1. Run `adb install -r <apk>` (or `adb shell dumpsys package com.yourname.kidsplay |
   grep -E "versionCode|signatures"`) and read the error instead of tapping the
   APK.
2. Uninstall the old copy first (`adb uninstall com.yourname.kidsplay`) when switching
   between a debug-signed and an upload-key-signed build. Uninstalling clears
   app data, so download any offline packs again.
3. Prefer the `kalquira-release` **APK + AAB** artifact from the Actions run of
the commit you expect — `android-release-apk.yml` builds both on every push to
`main` and stamps a fresh, increasing `versionCode`.

### Google Play release (AAB)

`.github/workflows/android-release-apk.yml` builds and signs a **release APK and
a signed App Bundle** on every push to `main` (artifact: `kalquira-release`).
`.github/workflows/android-play-release.yml` additionally builds a **signed App
Bundle** and an APK on every `v*` tag or manual run, then uploads the bundle to
Google Play when the Play service-account secret is configured. The Play app is published
under the developer account **ArunTech Labs** (set that name in Play Console →
Account details; it is not an app setting).

1. Create the app in Play Console with package name `com.yourname.kidsplay` — the
   same value as `app.json → expo.android.package`. Changing the package after
   the first upload creates a different app and breaks Google Sign-In.
2. Complete the store listing, content rating, data-safety form and the
   privacy policy URL.

   **Billing policy:** Google Play requires Play Billing for in-app digital
   purchases. The app offers Play Billing as its primary checkout; the optional
   Razorpay UPI/card path is only allowed on Play if the developer account is
   enrolled in an applicable alternative-billing programme (or when the APK is
   distributed outside Play). Otherwise leave `EXPO_PUBLIC_RAZORPAY_KEY_ID` empty
   for Play builds. Create the products listed in
   [Purchases](#5-purchases-google-play-and-razorpay) — seven subscriptions and
   one one-time product — before the first Closed Testing upload.
3. Create a Play Console service account (Setup → API access), grant it
   *Release to testing tracks* (or Admin), download the JSON key, and store it as
   the repository secret `PLAY_SERVICE_ACCOUNT_JSON`.
4. Add the four signing secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS`,
   `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_PASSWORD`). The workflow also
   accepts the shorter `KEYSTORE_BASE64`, `KEY_ALIAS`, `KEYSTORE_PASSWORD` and
   `KEY_PASSWORD` names. Use the same upload key
   as the existing APK workflow — `my-upload-key.keystore`, alias `my-key-alias`.
   Both workflows now compare the finished artifact against the certificate Play
   expects and fail with `Wrong signing key` if it does not match, instead of
   letting Play reject the upload with *“This App Bundle is signed with the wrong
   key”*:

   ```bash
   # Expected upload certificate for com.yourname.kidsplay
   # SHA-1: 48:65:32:1A:64:43:93:B1:25:0C:D8:40:42:5F:45:B7:7D:89:F8:47
   base64 -w0 my-upload-key.keystore   # paste the output into ANDROID_KEYSTORE_BASE64

   # confirm the file really is the Play upload key
   keytool -list -v -keystore my-upload-key.keystore -alias my-key-alias | grep SHA1
   ```

   If the SHA-1 printed there differs from the one above, the Play upload key was
   lost and a new one must be registered in Play Console (Setup → App signing →
   *Request upload key reset*).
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
   `app.json` (`com.yourname.kidsplay`). Renaming the app is safe (that is only
   `expo.name`); changing `android.package` makes every installed build fail with
   `DEVELOPER_ERROR` until that new package is registered too, **including the
   upload key's SHA-1** (`48:65:32:1A:64:43:93:B1:25:0C:D8:40:42:5F:45:B7:7D:89:F8:47`).
   `google-services.json` only carries the fingerprints Firebase had when it was
   downloaded, so after adding one there, download the file again and commit it.

   `npm run fingerprints` prints the SHA-1 and SHA-256 of the local keystores to
   paste there (EAS-built APKs are signed with a key on Expo's servers, which the
   command names a way to read off the phone).
3. Enable **Firestore** (Native mode). The server uses it for the test
   papers; the app only reads through the server, so there are no security rules
   to maintain.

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
(linked from the paywall). It asks for the ₹500 plan, which the owner approves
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
release build**, not in Expo Go. The app registers the owner's native FCM device
token with the payment Worker, which sends the alert through the FCM HTTP v1 API
using the same `FIREBASE_SERVICE_ACCOUNT_JSON` secret it uses for Firestore and
claims. No FCM credential ships inside the app.

Client configuration (none of it secret):

- `google-services.json` is committed and wired through
  `expo.android.googleServicesFile`; the Android package must match the Firebase
  app (`com.yourname.kidsplay`).
- The `expo-notifications` plugin is already listed in `app.json`.
- `EXPO_PUBLIC_PAYMENT_SERVER_URL` must point at the Worker, because the token is
  registered there. EAS profiles set it in `eas.json`; local builds read `.env`.

Token lifecycle: registered on owner sign-in, re-saved when FCM rotates the
native token, re-checked when the app returns to the foreground (so enabling
notifications in Android settings recovers without a restart), and removed on
sign-out or account deletion. Denying permission never blocks the app: the
in-app request count still works and the prompt can be answered on a later
launch.

1. Build again after this change: `npx expo run:android`, or
   `npx eas-cli@latest build --platform android --profile preview`.
2. In Firebase Console → Project settings → Cloud Messaging, make sure the
   Firebase Cloud Messaging API is enabled (normally already on).
3. Sign in as an owner on the phone and allow notifications when asked.
   `GET /api/push/devices` (owner token) reports how many devices are stored.
   The Admin screen's **Send test notification** button sends a real alert to
   every registered phone and reports how many FCM accepted.
4. Trigger a request from another account and check the alert: open app
   (foreground banner and the waiting count updates), home screen (notification),
   recents/closed app (notification), and tap-to-open (Manage users).
5. Delete a device's registration with `POST /api/push/unregister`, or let FCM
   report it invalid; the Worker removes it from `pushDevices` automatically.

iOS push is not configured yet: the project has no iOS bundle identifier or
`GoogleService-Info.plist`, so `pushSupported` in `src/lib/push.ts` stays
Android-only.

### 5. Purchases (Google Play and Razorpay)

Digital access is sold as seven **Google Play subscriptions** and one
**one-time product** (Lifetime). The app uses `expo-iap` to open the Play sheet,
then sends the purchase token to `server/`, which verifies it with the Play
Developer API and writes the signed entitlement claim. Prices are read from Play
at runtime (`displayPrice`), so they are never hardcoded in the app.

The paywall also offers **UPI, cards and netbanking through Razorpay** when the
build has a public Razorpay Key ID. The Worker creates the order (amount in
paise), verifies Razorpay's HMAC signature and the payment with the Razorpay API,
then writes the same entitlement. A Razorpay purchase is one-time — one year for a
class or the Family Pass, no expiry for Lifetime — and never auto-renews. Prices
live in `server/src/razorpay.js` → `RAZORPAY_PLANS`, and the app reads them from
the Worker. Set `EXPO_PUBLIC_RAZORPAY_KEY_ID` in `.env`, `eas.json` and both
Android workflows, and keep `RAZORPAY_KEY_SECRET` and
`RAZORPAY_WEBHOOK_SECRET` on the Worker. With no Key ID the UPI/card option is
hidden and Play is the only path. Razorpay checkout is a native module, so it
needs a development or release build — not Expo Go. Full setup:
[`server/README.md`](server/README.md#6-upi--cards-razorpay).

| Product ID | Type | Price to set in Play Console | Unlocks |
| --- | --- | --- | --- |
| `kalquira_nursery_sub` | subscription | ₹500/yr | Nursery Trace & Write on its own |
| `kalquira_tier_1` | subscription | ₹500/yr | Class 1 |
| `kalquira_tier_2` | subscription | ₹500/yr | Class 2 |
| `kalquira_tier_3` | subscription | ₹500/yr | Class 3 |
| `kalquira_tier_4` | subscription | ₹500/yr | Class 4 |
| `kalquira_tier_5` | subscription | ₹500/yr | Class 5 |
| `kalquira_tier_6` | subscription | ₹800/yr | all 5 classes + Nursery (Family Pass) |
| `kalquira_tier_7` | one-time | ₹1,499 | all 5 classes + Nursery, no expiry (Lifetime) |

The first two games in every class stay free without any purchase, as do A–C,
a–c and 1–3 in Nursery. The owner account (`arunkumar.m20.iitkgp@gmail.com`)
never pays.

```
GOOGLE_PLAY_SERVICE_ACCOUNT_JSON={"type":"service_account",...}
GOOGLE_PLAY_PACKAGE_NAME=com.yourname.kidsplay
```

Those belong in the Worker's secrets only — see
[`server/README.md`](server/README.md) for the service-account role and the
verification flow. Then set `EXPO_PUBLIC_PAYMENT_SERVER_URL` (in `.env`,
`eas.json` and both Android workflows).

## Secrets — read this once

| File | Where it belongs |
| --- | --- |
| `google-services.json` | In the repo and inside the APK. It is client config, not a secret. |
| `kidsplay-*-firebase-adminsdk-*.json` | **Server/CLI only.** It grants full control of the Firebase project. |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | A Cloudflare Worker secret only. It reads Play purchases; it is never part of the app. |
| `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Cloudflare Worker secrets only. They create Razorpay orders and verify webhooks; they never reach the app. |
| `EXPO_PUBLIC_RAZORPAY_KEY_ID` | Public build config, like the Firebase web config. It can open checkout but cannot charge or verify anything. |

`*adminsdk*.json`, `service-account*.json`, `.env`, `.env.*`, `.dev.vars` and
`.dev.vars.*` are gitignored at any depth; only the two examples are tracked.
`npm run secret:scan` rejects a tracked env/keystore/service-account file even
when its content is empty, and CI runs gitleaks over the full history.

**Local secret stores (never in Git)**

| Store | Used by | Contents |
| --- | --- | --- |
| `.env` | Expo app, EAS local builds | Public `EXPO_PUBLIC_*` values only. No key, token or secret. |
| `server/.env` | Owner CLI (`server/scripts/`) | Local copies of the Worker bindings. Ignored; use `*_FILE` paths for key files. |
| `server/.dev.vars` | `wrangler dev` | Local Worker secrets. Copy `server/.dev.vars.example` and fill it. |
| outside the repo | Owner CLI, local builds | Service-account JSON files, pointed to by `FIREBASE_SERVICE_ACCOUNT_JSON_FILE` / `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON_FILE` (or `GOOGLE_APPLICATION_CREDENTIALS`). Keep them out of synced folders such as Downloads. |

**Production (Cloudflare Worker secrets)**

`FIREBASE_SERVICE_ACCOUNT_JSON`, `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`,
`RTDN_WEBHOOK_SECRET`, `CONTENT_SIGNING_SECRET`, `RAZORPAY_KEY_ID`,
`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RESEND_API_KEY`; optional
`SENTRY_DSN`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`,
`ALLOWED_ORIGINS`. Set them with `npx wrangler secret put <NAME>` from
`server/`; `wrangler.jsonc` holds only non-secret vars (project id, package
name, owner emails, public Firebase web config). Rotation steps are in
[`INCIDENT_RESPONSE.md`](INCIDENT_RESPONSE.md).

**CI (GitHub Actions repository secrets)**

`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`; optional `GITLEAKS_LICENSE`.
The APK workflow also accepts the old `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`,
`KEY_ALIAS` and `KEY_PASSWORD` names. They are only consumed as
`${{ secrets.* }}` in `.github/workflows/` and are never echoed; `GITHUB_TOKEN`
is provided by Actions.

## Privacy, DPDP and security

India's DPDP Act 2023 / DPDP Rules 2025 and Google Play's Families and Security
policies shape how this app handles data. The rules in code:

- **Child data is device-only.** `src/lib/children.tsx` and `src/lib/progress.tsx`
  write to AsyncStorage per child id. There is no profile sync: the Worker has no
  route that accepts a child's name or class, and `resolve()` never returns one.
  A legacy `profiles` field on an old Firestore record is dropped on its next
  write.
- **Consent before collection.** `src/lib/ageGate.ts` holds the neutral age
  screen and the adult confirmation; `src/components/AdultChallenge.tsx` is the
  arithmetic parental gate used for under-18 sign-up and for every external link
  before sign-in. The receipt (notice version, scope, time — no email, no child
  data) is posted once to `POST /api/consent` and stored in `consents/{uid}`.
- **Legal screens.** `/privacy` and `/terms` render structured content from
  `src/content/privacyPolicy.ts` and `src/content/termsOfService.ts`, linked from
  the sign-in screen and the Parent tab. Publisher and grievance details are
  marked placeholders in `src/content/legalDocument.ts`; fill them before
  release. The Markdown files are the publishable web copies.
- **Notice version.** `privacyNoticeVersion` in `src/config/legal.ts` is shown on
  the sign-in screen and in the Parent tab. Bump it whenever the notice,
  `src/content/privacyPolicy.ts` or `PRIVACY_POLICY.md` changes: the age gate
  asks again and a new receipt is recorded.
- **Security logging.** `server/src/lib/security.js` writes one redacted JSON line
  per refused request (`authentication_failed`, `authorization_failed`,
  `rate_limited`, `invalid_signature`, `webhook_rejected`) and for
  `account_deleted`. Tokens, PINs, emails and payment payloads are never logged.
  `wrangler.jsonc` enables Worker logs with full sampling.
- **No trackers.** There is no advertising, session-replay, fingerprinting or
  behavioural-analytics SDK in `package.json` or the Gradle config. Crash
  reporting (Sentry Envelope API, no native SDK) only transmits after sign-in and
  scrubs emails, bearer tokens, `rzp_*` keys and signed URL parameters.
- **Transport and storage.** `usesCleartextTraffic` is `false` in `app.json` and
  the generated manifest; `src/config/firebase.ts` refuses a non-HTTPS server URL
  outside development. Firebase ID tokens are managed by the Firebase SDK; the
  app stores no long-lived token of its own, and the parent PIN is only a salted
  hash on the server (never on the device). `expo-secure-store` was assessed and
  not adopted: its Android value-size limit can truncate Firebase's persisted
  auth blob and break sign-in, and there is no other app-held secret to protect.

Documents to keep in step with the code:

- [`PRIVACY_POLICY.md`](PRIVACY_POLICY.md) — publish at `EXPO_PUBLIC_PRIVACY_URL`,
  fill in the publisher/grievance officer, and link it in Play Console. Keep it
  in step with the in-app `/privacy` screen.
- [`TERMS_OF_SERVICE.md`](TERMS_OF_SERVICE.md) — publish at `EXPO_PUBLIC_TERMS_URL`,
  fill in the same details, and keep it in step with the in-app `/terms` screen.
- [`INCIDENT_RESPONSE.md`](INCIDENT_RESPONSE.md) — 72-hour breach workflow,
  credential rotation commands, impact assessment queries and notification
  templates. Fill in the contact table and set up log shipping before launch.
- [`server/README.md`](server/README.md) — Worker secrets and deploy flow.

Run `npm run secret:scan` (and CI's gitleaks job) before pushing. Keystores,
service-account JSON, `.env` and `.dev.vars` are gitignored; `google-services.json`
is intentional public client config.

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
src/lib/children.tsx     Child profiles (up to 3), active profile, per-account storage
src/lib/analytics.ts     Per-child summary: accuracy, time, strong/weak areas
src/lib/progress.tsx     Per-child star, score, last-activity and play-time storage
src/lib/tracingProgress.ts  Per-child Trace & Write ticks
src/components/ChildSwitcher.tsx  Profile chips shared by the four tabs
src/app/(tabs)/_layout.tsx  Play / Progress / Rewards / Parent tab bar
src/app/(tabs)/index.tsx    Play tab: greeting, switcher, Continue card, classes
src/app/(tabs)/progress.tsx Progress tab: stats and class completion
src/app/(tabs)/rewards.tsx  Rewards tab: star milestones and per-class stars
src/app/(tabs)/parent.tsx   PIN-gated parent dashboard
src/app/children.tsx     Add, rename, switch and delete child profiles (PIN-gated)
src/components/ParentGate.tsx  Parent PIN card: create, unlock, change and email reset
src/lib/parentPin.ts     Parent PIN API client + in-memory unlocked session
src/lib/tabBar.ts        Floating tab bar geometry and scroll clearance
server/src/parentPin.js  Hashed PIN storage, attempt limits and reset-code email
src/lib/params.ts        Route parameter validation
src/lib/firebase.ts      Firebase app + auth (AsyncStorage persistence)
src/lib/auth.tsx         Google sign in / reset / sign out
src/lib/entitlement.tsx  Full-access claim reading, owner access + free-tier rules
src/lib/testSeries.ts    Cloud test papers + signed, expiring offline packs
src/config/owner.ts      Owner emails that always get full access
src/lib/billing/catalog.ts  Product IDs, plan copy and the billing context
src/lib/billing/index.tsx  Play purchase, server verification, acknowledge, restore
src/lib/billing/index.web.tsx  Web stub; purchases are Android-only
src/lib/billing/razorpay.ts  UPI/card/netbanking checkout through Razorpay
src/lib/billing/razorpay.web.ts  Web stub; Razorpay is Android-only
src/lib/access.ts        User's "ask the owner" request for full access
src/lib/push.ts          Owner push registration and unregistration
src/config/firebase.ts   Public Firebase config and free-tier settings
src/components/LockedView.tsx  Locked-game screen with unlock CTA
src/app/login.tsx        Sign-in screen
src/app/paywall.tsx      Plan sheet: Family Pass, single class and lifetime
src/app/access.tsx       Separate page to ask the owner for full access
src/app/  requests.tsx     Owner-only queue of pending access requests
  tracing.tsx      Nursery trace & write module (A–Z, a–z, 1–20)
src/data/tracing.ts      Stroke guides and character groups for tracing
src/lib/tracePath.ts     SVG path sampling and direction-aware stroke checker
src/components/TraceModel.tsx    Animated model character that draws itself with a pen
src/components/TracingCanvas.tsx  One trace box: guides, dots, arrows and stroke checking
src/lib/sfx.ts           Stroke, pop and cheer chimes (expo-audio)
src/lib/voice.ts         Spoken cues such as "A for Apple" (expo-speech)
server/                  Cloudflare Worker: Play + Razorpay payments and content
server/src/content.js    Firestore test papers + signed offline packs
server/src/content-bank.js Built-in test bank (seeded into Firestore)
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
- Tracing uses `react-native-svg`, `expo-audio` and `expo-speech`, which add native code: make a new development or release build once after pulling this change. All three modules are included in Expo Go.
- Questions are generated randomly on each round, so games can be replayed.
- Tested on Chrome (bundled and served by Expo) and type-checked with `npx tsc --noEmit`.
- Generators were sampled over 66,000 questions/boards to check that every answer appears in its choices, choices are unique, and maths/time/fraction/alphabet answers are correct (including clock arithmetic, vowel counts, spelling blanks, dictionary order and picture first letters).
