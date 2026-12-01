import { recordServerEvent } from './eventStore.js';
import { scrubValue } from './monitoring.js';

/**
 * Privacy-safe security audit log.
 *
 * Every line is one JSON object with a stable `type: 'security'` marker, so
 * `wrangler tail`, Logpush or any log drain can filter security events apart
 * from ordinary request lines. The shape is deliberately small:
 *
 *   { level, type: 'security', event, at, route, method, status, uid, detail }
 *
 * What is never written here: passwords, Firebase ID tokens, bearer headers,
 * parent PINs or reset codes, raw Razorpay webhook bodies, or child profile
 * data. `scrubValue` applies the same email/token/key redaction the error
 * reporter uses, and only the event name plus an internal code are attached as
 * detail. A uid is kept because incident response needs to know which account
 * was targeted; it is an opaque Firebase identifier, not a name or email.
 *
 * Retention is an operational setting, not a code setting: see
 * INCIDENT_RESPONSE.md for the 30-day target and how to ship Worker logs to a
 * durable destination (Cloudflare logs are short-lived by default).
 */

/** True for values that are safe to put in a log line. */
const shortCode = (value) => (typeof value === 'string' ? value.slice(0, 64) : null);

export function logSecurityEvent(event, context = {}) {
  const line = {
    level: context.level ?? 'warn',
    type: 'security',
    event: shortCode(event) ?? 'unknown',
    at: new Date().toISOString(),
    route: shortCode(context.route),
    method: shortCode(context.method),
    status: Number.isInteger(context.status) ? context.status : null,
    uid: shortCode(context.uid),
    detail: scrubValue(context.detail ?? null),
  };

  const text = JSON.stringify(line);
  if (line.level === 'error') console.error(text);
  else if (line.level === 'warn' || line.level === 'warning') console.warn(text);
  else console.log(text);

  // Mirror the same (already redacted) entry into the Admin dashboard's log
  // store. Only the event name, route and status are kept — never the body.
  recordServerEvent({
    level: line.level,
    event: line.event,
    route: line.route,
    method: line.method,
    status: line.status,
    message: line.detail?.code ?? null,
  });
  return line;
}

/**
 * Maps an HTTP failure to the audit event that describes it. Keeping the
 * mapping in one place means every route gets the same event names, which is
 * what makes the logs usable during an incident.
 */
export function securityEventFor(status, code) {
  if (code === 'invalid_signature') return 'invalid_signature';
  if (status === 401) return 'authentication_failed';
  if (status === 403) return 'authorization_failed';
  if (status === 429) return 'rate_limited';
  if (status >= 500) return 'server_error';
  return null;
}
