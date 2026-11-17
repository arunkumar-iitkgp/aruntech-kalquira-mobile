#!/usr/bin/env node
/**
 * Owner CLI. Runs on your machine with the service-account key and writes the
 * Firestore entitlement document (the same document the app reads).
 *
 *   npm --prefix server run show  -- parent@example.com
 *   npm --prefix server run grant -- parent@example.com --class 2
 *   npm --prefix server run grant -- parent@example.com --class 2 --days 365
 *   npm --prefix server run grant -- parent@example.com --lifetime
 *   npm --prefix server run revoke -- parent@example.com --class 2
 *   npm --prefix server run revoke -- parent@example.com
 *   npm --prefix server run list
 *
 * The key is read from GOOGLE_APPLICATION_CREDENTIALS (or
 * FIREBASE_SERVICE_ACCOUNT_JSON) — it is never copied into the app.
 */
import 'dotenv/config';
import { adminAuth, findUser } from '../firebase.mjs';
import {
  getEntitlementForUser,
  grantOwnerPlan,
  listEntitlements,
  PLAN,
  revokeAccess,
} from '../entitlement.mjs';

const [command = 'help', identifier, ...rest] = process.argv.slice(2);

function flag(name, fallback = null) {
  const index = rest.indexOf(`--${name}`);
  return index === -1 ? fallback : rest[index + 1];
}

const hasFlag = (name) => rest.includes(`--${name}`);

async function describe(user) {
  const entitlement = await getEntitlementForUser(user.uid, user.customClaims ?? {});
  return {
    uid: user.uid,
    email: user.email ?? null,
    plan: entitlement.plan,
    status: entitlement.status,
    classes: entitlement.classes,
    nursery: entitlement.nursery,
    expiresAt: entitlement.expiresAt,
    graceUntil: entitlement.graceUntil,
    trial: entitlement.trial,
    source: entitlement.source,
    request: entitlement.accessRequest,
  };
}

async function main() {
  switch (command) {
    case 'grant': {
      if (!identifier) {
        throw new Error('Usage: admin.mjs grant <email|uid> [--class <1-5>] [--days N] [--lifetime]');
      }
      const grade = flag('class');
      const user = await findUser(identifier);
      const days = Number(flag('days', 365)) || 365;
      const lifetime = hasFlag('lifetime');
      const result = await grantOwnerPlan(user.uid, {
        plan: lifetime ? PLAN.LIFETIME : grade ? PLAN.SINGLE : PLAN.FAMILY,
        grade,
        days,
      });
      console.log(
        lifetime
          ? `✅ Lifetime ON for ${user.email ?? user.uid}`
          : grade
            ? `✅ Class ${grade} ON for ${user.email ?? user.uid} until ${result.expiresAt}`
            : `✅ Family Pass ON for ${user.email ?? user.uid} until ${result.expiresAt}`,
      );
      break;
    }

    case 'revoke': {
      if (!identifier) throw new Error('Usage: admin.mjs revoke <email|uid> [--class 1-5]');
      const grade = flag('class');
      const user = await findUser(identifier);
      const result = await revokeAccess(user.uid, { grade: grade ?? undefined });
      console.log(
        grade
          ? `🚫 Class ${grade} removed for ${user.email ?? user.uid}`
          : `🚫 Every paid plan and the trial removed for ${user.email ?? user.uid}. Plan is now ${result?.plan ?? PLAN.FREE}.`,
      );
      break;
    }

    case 'show': {
      if (!identifier) throw new Error('Usage: admin.mjs show <email|uid>');
      console.log(await describe(await findUser(identifier)));
      break;
    }

    case 'list': {
      const auth = adminAuth();
      const entitlements = await listEntitlements();
      let pageToken;
      let count = 0;
      do {
        const result = await auth.listUsers(1000, pageToken);
        for (const user of result.users) {
          const entitlement = entitlements.get(user.uid);
          if (!entitlement || entitlement.plan === PLAN.FREE) continue;
          console.log(
            `${user.email ?? user.uid}  ·  ${entitlement.plan} (${entitlement.status})  ·  ${user.uid}`,
          );
          count += 1;
        }
        pageToken = result.pageToken;
      } while (pageToken);
      console.log(`\n${count} account(s) with a paid or trial plan.`);
      break;
    }

    default:
      console.log(`kalquira admin

  grant  <email|uid> [--class <1-5>] [--days N] [--lifetime]
                                      Family Pass by default; --class for one class
  revoke <email|uid> [--class <1-5>]  remove one class, or everything when omitted
  show   <email|uid>                  print the account's entitlement
  list                                list every account with a paid or trial plan

Set GOOGLE_APPLICATION_CREDENTIALS to the service-account JSON path first.`);
  }
}

main().catch((error) => {
  console.error(`❌ ${error.message}`);
  process.exitCode = 1;
});
