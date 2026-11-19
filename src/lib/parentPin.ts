import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';

/**
 * Parent PIN client.
 *
 * The PIN never lives on the device: every create, check, change and reset is
 * a call to the kalquira server, which stores only a salted hash. The app keeps
 * an in-memory "unlocked" flag while it is open, so moving between the Parent
 * tab, child profiles and billing does not ask again. A restart, a manual lock
 * or signing out clears it.
 */

export type ParentPinStatus = {
  hasPin: boolean;
  email: string | null;
  locked: boolean;
  lockedUntil: number | null;
  attemptsRemaining: number;
  resetPending: boolean;
};

export type ParentResetRequest = {
  sent: boolean;
  email: string;
  expiresAt: number;
};

export class ParentPinRequestError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 0, code = 'pin_error') {
    super(message);
    this.name = 'ParentPinRequestError';
    this.status = status;
    this.code = code;
  }
}

async function callServer<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  if (!paymentServerUrl) {
    throw new ParentPinRequestError(
      'The parent PIN needs the kalquira server. Check your connection and try again.',
      0,
      'no_server',
    );
  }

  const user = firebaseAuth.currentUser;
  if (!user) throw new ParentPinRequestError('Please sign in again.', 401, 'no_user');

  let token: string;
  try {
    token = await user.getIdToken();
  } catch {
    throw new ParentPinRequestError('Please sign in again.', 401, 'no_user');
  }

  let response: Response;
  try {
    response = await fetch(`${paymentServerUrl}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ParentPinRequestError(
      'No internet connection. Connect and try again.',
      0,
      'network',
    );
  }

  const data = (await response.json().catch(() => null)) as
    | (Record<string, unknown> & { error?: string; code?: string })
    | null;

  if (!response.ok) {
    throw new ParentPinRequestError(
      data?.error ?? `The server could not complete that (${response.status}).`,
      response.status,
      data?.code ?? 'server_error',
    );
  }

  return data as T;
}

export const fetchParentPinStatus = () => callServer<ParentPinStatus>('/api/parent/pin/status');

export const setupParentPin = (pin: string) =>
  callServer<ParentPinStatus>('/api/parent/pin/setup', { pin });

export const verifyParentPin = (pin: string) =>
  callServer<{ ok: boolean; verifiedAt: number }>('/api/parent/pin/verify', { pin });

export const changeParentPin = (currentPin: string, pin: string) =>
  callServer<ParentPinStatus>('/api/parent/pin/change', { currentPin, pin });

export const requestParentPinReset = () =>
  callServer<ParentResetRequest>('/api/parent/pin/reset/request', {});

export const confirmParentPinReset = (code: string, pin: string) =>
  callServer<ParentPinStatus>('/api/parent/pin/reset/confirm', { code, pin });

/* ---------------------------------------------------------------- session */

let unlocked = false;
const listeners = new Set<() => void>();

const emit = () => {
  for (const listener of listeners) listener();
};

export function subscribeParentSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isParentSessionUnlocked(): boolean {
  return unlocked;
}

export function unlockParentSession(): void {
  if (unlocked) return;
  unlocked = true;
  emit();
}

export function lockParentSession(): void {
  if (!unlocked) return;
  unlocked = false;
  emit();
}

/** `a•••@example.com`, so the gate can name the inbox without showing it all. */
export function maskParentEmail(email: string | null | undefined): string {
  const value = String(email ?? '').trim();
  const at = value.indexOf('@');
  if (at < 1) return 'your email';
  const name = value.slice(0, at);
  const domain = value.slice(at);
  const visible = name.slice(0, Math.min(2, name.length));
  return `${visible}${'•'.repeat(Math.max(3, name.length - visible.length))}${domain}`;
}
