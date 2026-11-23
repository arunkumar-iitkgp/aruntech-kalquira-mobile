import { HttpError } from './errors.js';

/**
 * Minimal request helpers shared by the Worker's routes. Everything here works
 * on the standard Fetch API Request/Response objects — no Express.
 */

/**
 * CORS is decided per request in `src/index.js` against ALLOWED_ORIGINS, so
 * these builders stay origin-neutral: the owner dashboard is same-origin and
 * the Android app sends no Origin header at all.
 */
const CORS_HEADERS = {};

export const corsHeaders = (headers = {}) => ({ ...CORS_HEADERS, ...headers });

/** JSON response with the CORS headers the Android app expects. */
export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      ...headers,
    }),
  });
}

/** Adds `Cache-Control: no-store` to a response already built by `json()`. */
export function noStore(response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, headers });
}

/** HTML response for the owner dashboard. */
export function html(markup, status = 200) {
  return new Response(markup, {
    status,
    headers: corsHeaders({ 'Content-Type': 'text/html; charset=utf-8' }),
  });
}

const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Parses a JSON body, returning `{}` for an empty one. Throws a 400 HttpError
 * rather than letting a malformed body surface as a 500.
 */
export async function readJson(request) {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) {
    throw new HttpError('The request body is too large.', 413);
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new HttpError('The request body is too large.', 413);
  }
  if (!text.trim()) return {};

  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch {
    throw new HttpError('Send a JSON object in the request body.', 400);
  }
}

/** Bearer token from the Authorization header, or an empty string. */
export function bearerToken(request) {
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

/** An optional string query parameter. */
export function queryParam(request, name) {
  return new URL(request.url).searchParams.get(name);
}

/** Turns any thrown value into the JSON error response the app understands. */
export function errorResponse(error, fallbackMessage = 'Something went wrong.') {
  const status =
    error && Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
      ? error.status
      : 500;
  if (status >= 500) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'request failed',
        status,
        error: error?.message ?? String(error),
      }),
    );
  }
  // A 5xx may carry a binding name or an upstream message; keep it in the log
  // and send the caller a generic, non-revealing error.
  const body =
    status >= 500
      ? { error: 'Something went wrong. Please try again.' }
      : { error: error?.message || fallbackMessage };
  if (status < 500 && error?.code) body.code = error.code;
  return json(body, status);
}
