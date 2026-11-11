/**
 * AsyncStorage keys that more than one module has to agree on.
 *
 * The entitlement provider writes the cached access of the signed-in uid here;
 * deleting the account removes the same key, so it lives in one place.
 */
export const ENTITLEMENT_CACHE_KEY = 'kalquira.entitlement.v2';

/** Characters finished in the nursery tracing module, per device. */
export const TRACING_PROGRESS_KEY = 'kalquira.tracing.v1';

/** Last known maintenance switch, so it still applies on the next launch. */
export const MAINTENANCE_CACHE_KEY = 'kalquira.maintenance.v1';
