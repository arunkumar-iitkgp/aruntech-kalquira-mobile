/**
 * Runs work after the response has been sent.
 *
 * A Worker is torn down as soon as the response is returned, so a floating
 * `void somePromise()` used to be cancelled halfway through — push alerts and
 * "your PIN changed" emails were lost. `ctx.waitUntil` keeps the isolate alive
 * for that work instead. The context is attached to the request object so every
 * route can defer work without threading `ctx` through its signature.
 */

const WAIT_UNTIL = Symbol('kalquira.waitUntil');

export function attachWaitUntil(request, ctx) {
  if (!request || !ctx || typeof ctx.waitUntil !== 'function') return request;
  try {
    Object.defineProperty(request, WAIT_UNTIL, {
      value: ctx.waitUntil.bind(ctx),
      configurable: true,
    });
  } catch {
    // A non-extensible Request is fine: `background` falls back to a float.
  }
  return request;
}

/**
 * Schedules `work` to finish after the response. Never throws and never
 * rejects: losing a notification must not fail the caller's request.
 */
export function background(request, work) {
  const task = Promise.resolve()
    .then(work)
    .catch((error) => {
      console.error('[background] task failed', error?.message ?? error);
    });

  const waitUntil = request?.[WAIT_UNTIL];
  if (typeof waitUntil === 'function') {
    waitUntil(task);
  } else {
    // Called outside a Worker request (scripts/tests): keep the promise alive.
    void task;
  }
  return task;
}
