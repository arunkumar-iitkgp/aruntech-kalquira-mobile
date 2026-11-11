import { getFirestore } from 'firebase-admin/firestore';
import { adminApp } from './firebase.mjs';

/**
 * Global app configuration, stored in one Firestore document:
 *
 *   config/app
 *     maintenanceEnabled: boolean
 *     maintenanceMessage: string
 *     maintenanceUpdatedAt: number
 *     maintenanceUpdatedBy: string | null
 *
 * Only this server writes it (the admin SDK bypasses security rules), and the
 * app only reads it through the public `/api/config` endpoint. Nobody but the
 * owner can reach the write endpoint, because it uses the same OWNER_EMAILS
 * guard as the rest of the admin API.
 */
export const DEFAULT_MAINTENANCE_MESSAGE =
  'kalquira is taking a short break to get even better. Please come back in a little while.';

const COLLECTION = 'config';
const DOCUMENT = 'app';
const MAX_MESSAGE = 280;

let firestore;

function db() {
  if (!firestore) firestore = getFirestore(adminApp());
  return firestore;
}

function normalize(data) {
  const message =
    typeof data?.maintenanceMessage === 'string' && data.maintenanceMessage.trim().length > 0
      ? data.maintenanceMessage.trim().slice(0, MAX_MESSAGE)
      : DEFAULT_MAINTENANCE_MESSAGE;

  return {
    enabled: data?.maintenanceEnabled === true,
    message,
    updatedAt:
      typeof data?.maintenanceUpdatedAt === 'number' ? data.maintenanceUpdatedAt : null,
    updatedBy:
      typeof data?.maintenanceUpdatedBy === 'string' ? data.maintenanceUpdatedBy : null,
  };
}

/**
 * Emergency override for when Firestore itself is the problem. `MAINTENANCE_MODE=true`
 * forces the app down regardless of the stored flag; the owner's toggle cannot
 * switch this off, only the host's environment can.
 */
function envOverride() {
  const raw = String(process.env.MAINTENANCE_MODE ?? '')
    .trim()
    .toLowerCase();
  if (!['1', 'true', 'yes', 'on'].includes(raw)) return null;

  return {
    enabled: true,
    message:
      process.env.MAINTENANCE_MESSAGE?.trim().slice(0, MAX_MESSAGE) ||
      DEFAULT_MAINTENANCE_MESSAGE,
    updatedAt: null,
    updatedBy: 'MAINTENANCE_MODE environment variable',
  };
}

export async function readMaintenance() {
  const override = envOverride();
  if (override) return override;

  const snapshot = await db().collection(COLLECTION).doc(DOCUMENT).get();
  return normalize(snapshot.exists ? snapshot.data() : null);
}

export async function writeMaintenance({ enabled, message, by }) {
  const text =
    typeof message === 'string' && message.trim().length > 0
      ? message.trim().slice(0, MAX_MESSAGE)
      : DEFAULT_MAINTENANCE_MESSAGE;
  const updatedAt = Date.now();

  await db()
    .collection(COLLECTION)
    .doc(DOCUMENT)
    .set(
      {
        maintenanceEnabled: enabled === true,
        maintenanceMessage: text,
        maintenanceUpdatedAt: updatedAt,
        maintenanceUpdatedBy: by ?? null,
      },
      { merge: true },
    );

  return { enabled: enabled === true, message: text, updatedAt, updatedBy: by ?? null };
}
