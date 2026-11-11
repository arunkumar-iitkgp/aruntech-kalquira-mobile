#!/usr/bin/env node
/**
 * Owner-only tool. Runs on your machine with the service-account key and writes
 * the per-class `classAccess` custom claim on a Firebase account.
 *
 *   npm --prefix server run show  -- parent@example.com
 *   npm --prefix server run grant -- parent@example.com --class 2
 *   npm --prefix server run grant -- parent@example.com --class 2 --days 365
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
  accessDays,
  activeClassAccess,
  fullAccessUntil,
  grantClassAccess,
  grantFullAccess,
  isPremium,
  revokeClassAccess,
} from '../premium.mjs';

const [command = 'help', identifier, ...rest] = process.argv.slice(2);

function flag(name, fallback = null) {
  const index = rest.indexOf(`--${name}`);
  return index === -1 ? fallback : rest[index + 1];
}

function describe(user) {
  const claims = user.customClaims ?? {};
  const classes = activeClassAccess(user);
  return {
    uid: user.uid,
    email: user.email ?? null,
    classes: Object.fromEntries(
      Object.entries(classes).map(([grade, until]) => [
        `class ${grade}`,
        new Date(until).toISOString(),
      ]),
    ),
    fullAccess: isPremium(user),
    fullAccessUntil:
      typeof fullAccessUntil(user) === 'number'
        ? new Date(fullAccessUntil(user)).toISOString()
        : isPremium(user)
          ? 'lifetime'
          : null,
    request: claims.accessRequest ?? null,
  };
}

async function main() {
  switch (command) {
    case 'grant': {
      if (!identifier) {
        throw new Error('Usage: admin.mjs grant <email|uid> [--class <1-5>] [--days N]');
      }
      const grade = flag('class');
      const user = await findUser(identifier);
      const days = Number(flag('days', accessDays())) || accessDays();
      if (grade) {
        const result = await grantClassAccess(user.uid, { grade, days });
        console.log(`✅ Class ${result.grade} ON for ${result.email ?? result.uid}`);
        console.log(`   Valid until ${new Date(result.until).toISOString()}`);
      } else {
        const result = await grantFullAccess(user.uid, { days });
        console.log(`✅ Full access (Classes 1–5) ON for ${result.email ?? result.uid}`);
        console.log(
          result.until
            ? `   Valid until ${new Date(result.until).toISOString()}`
            : '   Lifetime access',
        );
      }
      console.log('   The app picks this up after a refresh (open the paywall and tap “I have paid”).');
      break;
    }

    case 'revoke': {
      if (!identifier) throw new Error('Usage: admin.mjs revoke <email|uid> [--class 1-5]');
      const grade = flag('class');
      const user = await findUser(identifier);
      const result = await revokeClassAccess(user.uid, { grade: grade ?? undefined });
      console.log(
        result.grade
          ? `🚫 Class ${result.grade} removed for ${result.email ?? result.uid}`
          : `🚫 All class access removed for ${result.email ?? result.uid}`,
      );
      break;
    }

    case 'show': {
      if (!identifier) throw new Error('Usage: admin.mjs show <email|uid>');
      console.log(describe(await findUser(identifier)));
      break;
    }

    case 'list': {
      const auth = adminAuth();
      let pageToken;
      let count = 0;
      do {
        const result = await auth.listUsers(1000, pageToken);
        for (const user of result.users) {
          const classes = Object.keys(activeClassAccess(user));
          if (classes.length > 0 || isPremium(user)) {
            const label = isPremium(user)
              ? 'Full access (all classes)'
              : `Class ${classes.join(', ')}`;
            console.log(`${user.email ?? user.uid}  ·  ${label}  ·  ${user.uid}`);
            count += 1;
          }
        }
        pageToken = result.pageToken;
      } while (pageToken);
      console.log(`\n${count} account(s) with paid access.`);
      break;
    }

    default:
      console.log(`kalquira admin

  grant  <email|uid> [--class <1-5>] [--days N]  full access by default; --class for one class
  revoke <email|uid> [--class <1-5>]           remove one class, or everything when omitted
  show   <email|uid>                           print the account's claims
  list                                         list every account with paid access

Set GOOGLE_APPLICATION_CREDENTIALS to the service-account JSON path first.`);
  }
}

main().catch((error) => {
  console.error(`❌ ${error.message}`);
  process.exitCode = 1;
});
