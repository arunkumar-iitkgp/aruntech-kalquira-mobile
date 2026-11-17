import { getPurchaseLink } from './entitlement.mjs';
import {
  packageName,
  PlayError,
  refundPurchase,
  refreshOneTimePurchase,
  refreshSubscription,
} from './play.mjs';

/**
 * Google Play Real-time Developer Notifications.
 *
 * Play publishes to a Pub/Sub topic; the push subscription posts the message
 * here. RTDN only says that something changed, so every event re-reads the
 * purchase from the Play Developer API and writes the resulting state. Events
 * for another package, or for a token this server has never verified, are
 * acknowledged and ignored.
 *
 * `notificationType`:
 *   1 recovered, 2 renewed, 3 canceled, 4 purchased, 5 on hold,
 *   6 grace, 7 restarted, 9 deferred, 10 paused, 12 revoked, 13 expired.
 */
export async function handleRtdn(body) {
  const encoded = body?.message?.data;
  if (typeof encoded !== 'string' || !encoded) {
    return { handled: false, reason: 'missing_message' };
  }

  let event;
  try {
    event = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));
  } catch {
    return { handled: false, reason: 'bad_payload' };
  }

  if (event.testNotification) return { handled: true, type: 'test' };
  if (event.packageName && event.packageName !== packageName()) {
    return { handled: false, reason: 'other_package' };
  }

  if (event.subscriptionNotification) {
    const { purchaseToken, notificationType } = event.subscriptionNotification;
    if (!purchaseToken) return { handled: false, reason: 'missing_token' };

    const link = await getPurchaseLink(purchaseToken);
    if (!link?.uid) return { handled: false, reason: 'unknown_subscription' };

    const refunded = Number(notificationType) === 12;
    if (refunded) {
      await refundPurchase(purchaseToken);
      return { handled: true, type: 'subscription_revoked', uid: link.uid };
    }

    try {
      await refreshSubscription(link.uid, purchaseToken);
      return {
        handled: true,
        type: 'subscription',
        notificationType: Number(notificationType),
        uid: link.uid,
      };
    } catch (error) {
      // An expired token can be refused by Play; the local record still needs
      // to stop granting access.
      if (error instanceof PlayError && error.status < 500) {
        await refundPurchase(purchaseToken);
        return { handled: true, type: 'subscription_invalid', uid: link.uid };
      }
      throw error;
    }
  }

  if (event.oneTimeProductNotification) {
    const { purchaseToken, productId, notificationType } = event.oneTimeProductNotification;
    if (!purchaseToken) return { handled: false, reason: 'missing_token' };
    const link = await getPurchaseLink(purchaseToken);
    if (!link?.uid) return { handled: false, reason: 'unknown_one_time' };

    if (Number(notificationType) === 2) {
      await refundPurchase(purchaseToken);
      return { handled: true, type: 'one_time_canceled', uid: link.uid };
    }
    await refreshOneTimePurchase(link.uid, productId ?? link.productId, purchaseToken);
    return { handled: true, type: 'one_time', uid: link.uid };
  }

  if (event.voidedPurchaseNotification) {
    const { purchaseToken } = event.voidedPurchaseNotification;
    if (!purchaseToken) return { handled: false, reason: 'missing_token' };
    const entitlement = await refundPurchase(purchaseToken);
    return { handled: Boolean(entitlement), type: 'voided' };
  }

  return { handled: false, reason: 'unsupported_notification' };
}
