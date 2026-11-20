/**
 * Errors that carry the HTTP status the client should see. Route handlers throw
 * these; the router's error handler turns them into JSON.
 */
export class HttpError extends Error {
  constructor(message, status = 400, code = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    if (code) this.code = code;
  }
}

/** A configuration problem the operator has to fix, reported as a 503. */
export class ConfigError extends HttpError {
  constructor(message, { binding = null } = {}) {
    super(message, 503, 'not_configured');
    this.name = 'ConfigError';
    this.binding = binding;
  }
}
