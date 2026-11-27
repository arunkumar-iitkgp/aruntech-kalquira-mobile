/**
 * AsyncStorage keys that more than one module has to agree on.
 *
 * The entitlement provider writes the cached access of the signed-in uid here;
 * deleting the account removes the same key, so it lives in one place.
 */
export const ENTITLEMENT_CACHE_KEY = 'kalquira.entitlement.v2';

/**
 * Characters finished in the nursery tracing module, per child profile.
 * The v1 key was device-wide; it is migrated into the active child on first read.
 */
export const tracingProgressKey = (childId: string) => `kalquira.tracing.v2.${childId}`;

/** Legacy device-wide tracing progress, read once during migration. */
export const LEGACY_TRACING_PROGRESS_KEY = 'kalquira.tracing.v1';

/**
 * Notification the owner has composed but not sent yet. It survives closing
 * the app, so a message written today can still be reviewed and sent later.
 */
export const PUSH_DRAFT_KEY = 'kalquira.pushDraft.v1';
