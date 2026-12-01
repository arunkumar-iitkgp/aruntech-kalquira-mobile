import { Platform } from 'react-native';
import { paymentServerUrl } from '@/config/firebase';
import { firebaseAuth } from '@/lib/firebase';
import {
  RequestNetworkError,
  RequestTimeoutError,
  fetchWithTimeout,
  isRequestCancelled,
} from '@/lib/network';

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

async function callServer<T>(
  path: string,
  body?: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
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
    response = await fetchWithTimeout(
      `${paymentServerUrl}${path}`,
      {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      {
        endpoint: path,
        method: body === undefined ? 'GET' : 'POST',
        screen: 'parent-gate',
        signal,
      },
    );
  } catch (error) {
    // A Cancel button aborts the request; pass that through untouched so the
    // gate can dismiss without showing an error.
    if (isRequestCancelled(error)) throw error;
    if (error instanceof RequestTimeoutError) {
      throw new ParentPinRequestError(error.message, 0, 'timeout');
    }
    if (error instanceof RequestNetworkError) {
      throw new ParentPinRequestError(
        Platform.OS === 'web'
          ? 'Could not reach the server from this browser. Check the connection, and add this page’s origin to ALLOWED_ORIGINS on the Worker.'
          : 'Could not reach the server. Check your internet connection and try again.',
        0,
        'network',
      );
    }
    throw error;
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

export const fetchParentPinStatus = (signal?: AbortSignal) =>
  callServer<ParentPinStatus>('/api/parent/pin/status', undefined, signal);

export const setupParentPin = (pin: string, signal?: AbortSignal) =>
  callServer<ParentPinStatus>('/api/parent/pin/setup', { pin }, signal);

export const verifyParentPin = (pin: string, signal?: AbortSignal) =>
  callServer<{ ok: boolean; verifiedAt: number }>('/api/parent/pin/verify', { pin }, signal);

export const changeParentPin = (currentPin: string, pin: string, signal?: AbortSignal) =>
  callServer<ParentPinStatus>('/api/parent/pin/change', { currentPin, pin }, signal);

export const requestParentPinReset = (signal?: AbortSignal) =>
  callServer<ParentResetRequest>('/api/parent/pin/reset/request', {}, signal);

export const confirmParentPinReset = (code: string, pin: string, signal?: AbortSignal) =>
  callServer<ParentPinStatus>('/api/parent/pin/reset/confirm', { code, pin }, signal);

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
