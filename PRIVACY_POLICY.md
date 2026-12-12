# Privacy Policy — kalquira

**Effective date:** 29 November 2026  
**Notice version:** 2026-11-29  
**Applies to:** the kalquira Android app (`com.yourname.kidsplay`), its web build,
and the kalquira account service.

> **Before publishing:** replace every **[square bracket]**, publish this file at
> a public HTTPS address, and set that URL as `EXPO_PUBLIC_PRIVACY_URL` (`.env`
> and `eas.json` → `build.*.env`) and in Google Play Console. The same notice is
> built into the app at **Parent tab → Privacy Policy** and on the sign-in
> screen, so update `src/content/privacyPolicy.ts` whenever this file changes,
> and bump `privacyNoticeVersion` if the substance changes.

This notice explains, in plain language, what kalquira collects, why, and the
choices you have. It is written to match what the app actually does.

kalquira is for children in Nursery to Class 5, but the account is created and
controlled by a parent or guardian.

## 1. Who we are

**ARUN KUMAR**, **FLAT NO 105, VARDHMAN HOMES, MORIVALI PADA, AMBARNATH EAST,
NEAR GREEN CITY, AMBARNATH, Thane, Maharashtra 421501**, publishes kalquira ("we",
"us"). For India's Digital Personal Data Protection Act, 2023 (DPDP Act), we are
the **Data Fiduciary** for the parent's account data.

- **Grievance / Data Protection Officer:** **ARUN KUMAR**
- **Email:** **info.kalquira@gmail.com**
- **Phone:** **9967779507**
- **Support:** **info.kalquira@gmail.com**

We aim to acknowledge a request within 7 days and respond within 30 days.

## 2. Your child's data stays on this phone

A child's **name, class (Nursery or Class 1–5), stars, best scores, games played,
time spent and traced characters** are stored **only on your device**, against a
local profile id.

- This data is never sent to our servers, never stored in a database, never put
  in a push notification, never attached to a crash report, and never used for
  analytics or advertising.
- There is no account API route that accepts a child profile.
- Deleting a child profile in the app deletes that child's local record.
  Uninstalling the app deletes all of it. Signing out does not, because the
  record belongs to the device, not the account.
- If you delete the parent account, child profiles stay on the device until you
  delete them in the **Children** screen or uninstall the app.

> We do not build a profile of a child, serve advertising, or use advertising,
> session-replay, device-fingerprinting or behavioural-analytics tools.

## 3. What we collect about you

- **Sign-in:** your Google email, Firebase account id and, if Google provides
  it, your display name.
- **Access:** your plan, trial, unlocked classes, purchase history and any
  access request.
- **Parent controls:** a salted hash of your parent PIN, a hash of any reset
  code, and attempt counts. The PIN itself is never stored.
- **Consent receipt:** the privacy-notice version you accepted, the scope and
  the time.
- **Notifications:** the device push token, platform, app version and
  last-opened time, only if you allow notifications.
- **Security logs:** route, method, status, account id, IP address and time,
  used to detect abuse and investigate incidents.
- **Crash reports:** only after sign-in, with emails, tokens, payment keys and
  child data removed.

We do not collect your phone number, contacts, location, photos, microphone or
camera. The Android build blocks storage and NFC permissions and requests no
such access.

## 4. Payments

Google Play handles in-app purchases. We receive the purchase status and
transaction reference — not your card or bank details. Google handles payment
data under its own policies.

## 5. Why we use it

We rely on your consent, given when you confirm you are the parent or guardian
and accept this notice. We use the data to provide the account, deliver what you
paid for, prevent fraud and abuse, keep the service secure, and meet legal
obligations.

We do not sell personal data, share it for advertising, or make automated
decisions about you or your child.

## 6. Who helps us run the app

Only service providers that run kalquira, for the purposes above:

- **Google Firebase** (Authentication, Firestore, Cloud Messaging) — sign-in and
  data storage.
- **Cloudflare** (Workers) — the account/payment API and security logs.
- **Google Play** — purchase processing and verification.
- **Resend** — parent PIN reset and service emails.
- **Sentry** — crash reports after sign-in, with personal data scrubbed.

We may also disclose data where the law, a court order or a lawful authority
requires it, or to protect the rights and safety of users. We do not give it to
anyone else.

## 7. Children and parent checks

The app opens with a **neutral age screen**. It starts empty and asks for a
birth month and year, and it does not suggest which answer to give. The app acts
on the **age group** only. A person aged 13 or under is shown the child version
and is asked to fetch a parent or guardian. An account can only be created by
someone who confirms they are 18 or over and passes an arithmetic **parental
gate**. The **parent PIN** protects purchases, child profiles, sign-out and
account deletion.

- Your confirmation is saved as a consent receipt: time, notice version and
  scope only.
- The age screen answer is turned into an age group on this device. The birth
  date itself is not stored or sent anywhere.
- We never ask for a child's name, photo, date of birth on a profile, or
  identity documents.

## 8. How long we keep it

- **Account data:** while the account exists. Deleting it removes the Firebase
  user, access record, parent PIN, consent receipt and push token.
- **Security logs:** 30 days for request logs and at least 90 days for security
  events; longer only for an investigation or a legal duty.
- **Crash reports:** the Sentry retention period (30 days by default).
- **Child data:** on your device until you delete the profile or uninstall the
  app.

## 9. How we protect it

- All traffic uses HTTPS; cleartext HTTP is disabled in the Android build.
- Database rules let an account read only its own access record; every other
  read and all client writes are refused. Storage refuses all client access.
- Purchase receipts are verified on the server with Google Play.
- Server credentials are Cloudflare secrets. No service-account key, payment
  secret or webhook secret is in the app.
- Parent PINs are salted hashes with attempt limits and lockout; reset codes
  expire and are single-use.
- Security events are logged in a structured, redacted form.

If a personal data breach occurs, we notify the **Data Protection Board of
India** and affected parents as the DPDP Act and Rules require. Our internal
procedure is in [`INCIDENT_RESPONSE.md`](INCIDENT_RESPONSE.md).

## 10. Your rights and choices

- **Access:** use the app, contact us, or use `GET /api/entitlement` and
  `GET /api/consent`. Child data is visible on your device in Progress and
  Parent.
- **Correct:** email and display name through Google or support; plan errors
  through support; child names and classes in the app.
- **Erase:** **Plans screen → Delete my account** (behind the parent PIN), or
  email us. Child profiles are removed in the Children screen or by
  uninstalling.
- **Withdraw consent:** delete your account. This stops processing based on
  consent and does not affect processing already carried out.
- **Nominate:** write to the grievance officer to nominate someone to exercise
  your rights in the event of death or incapacity.
- **Complain:** contact us first, then the Data Protection Board of India if you
  are not satisfied.

We do not charge for a reasonable request. We may ask you to verify control of
the account email first.

## 11. Where your data is processed

The backend runs on Cloudflare's network and Firebase/Google Cloud, so account
data may be processed outside India by those providers under their standard
safeguards. Child learning data is never transferred because it stays on your
device.

## 12. Changes to this notice

The effective date and notice version are shown at the top of this notice and
on the sign-in screen. A material change gets a new version; the app asks you to
confirm the new notice and records a fresh consent receipt.

## 13. Contact us

**ARUN KUMAR**, **FLAT NO 105, VARDHMAN HOMES, MORIVALI PADA, AMBARNATH EAST,
NEAR GREEN CITY, AMBARNATH, Thane, Maharashtra 421501**<br>
Grievance / Data Protection Officer: **ARUN KUMAR**, **info.kalquira@gmail.com**,
**9967779507**<br>
Support: **info.kalquira@gmail.com**
