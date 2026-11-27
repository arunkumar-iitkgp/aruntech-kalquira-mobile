import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { isRequestCancelled } from '@/lib/network';
import { colors, shadow } from '@/theme';
import {
  ParentPinRequestError,
  confirmParentPinReset,
  fetchParentPinStatus,
  maskParentEmail,
  requestParentPinReset,
  setupParentPin,
  unlockParentSession,
  verifyParentPin,
  type ParentPinStatus,
} from '@/lib/parentPin';

type GateMode = 'verify' | 'create' | 'reset';

/** Every failure from the PIN API arrives as a readable message. */
const messageFor = (error: unknown) =>
  error instanceof ParentPinRequestError || error instanceof Error
    ? error.message
    : 'Something went wrong. Please try again.';

/**
 * The parent gate. Used by the Parent tab, the child profile screen and the
 * Google Play actions on the paywall.
 *
 * The PIN is created and checked by the server, so nothing on the device holds
 * it. A forgotten PIN is replaced with a 6-digit code emailed to the account's
 * verified address. On success this unlocks the shared session for the rest of
 * the app run and calls `onUnlocked`.
 */
export function ParentGate({
  onUnlocked,
  onCancel,
  title,
}: {
  onUnlocked?: () => void;
  onCancel?: () => void;
  title?: string;
}) {
  const [status, setStatus] = useState<ParentPinStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<GateMode>('verify');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [code, setCode] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  /** Starts a request, aborting whatever the gate was waiting on before. */
  const startRequest = () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    return controller;
  };

  /**
   * Dismisses the gate and aborts the in-flight PIN call. A parent pressing
   * Cancel is not an error, and no late reply can unlock the gate afterwards.
   */
  const cancelGate = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    setBusy(false);
    setLoading(false);
    onCancel?.();
  };

  const applyStatus = (next: ParentPinStatus) => {
    setStatus(next);
    setMode(next.hasPin ? 'verify' : 'create');
    if (next.resetPending) {
      setMode('reset');
      setResetStep('confirm');
      setNotice('A reset code is waiting in the parent inbox. Enter it below.');
    }
  };

  // The gate mounts once per opening; state is only set from the async reply.
  useEffect(() => {
    let alive = true;
    const controller = new AbortController();
    requestRef.current = controller;
    fetchParentPinStatus(controller.signal)
      .then((next) => {
        if (!alive || controller.signal.aborted) return;
        setStatus(next);
        setMode(next.resetPending ? 'reset' : next.hasPin ? 'verify' : 'create');
        if (next.resetPending) {
          setResetStep('confirm');
          setNotice('A reset code is waiting in the parent inbox. Enter it below.');
        }
      })
      .catch((loadFailure) => {
        if (alive && !isRequestCancelled(loadFailure)) setLoadError(messageFor(loadFailure));
      })
      .finally(() => {
        if (alive && requestRef.current === controller) {
          requestRef.current = null;
          setLoading(false);
        }
      });
    return () => {
      alive = false;
      controller.abort();
    };
  }, []);

  const load = async () => {
    const controller = startRequest();
    setLoading(true);
    setLoadError(null);
    try {
      const next = await fetchParentPinStatus(controller.signal);
      if (!controller.signal.aborted) applyStatus(next);
    } catch (loadFailure) {
      if (!isRequestCancelled(loadFailure)) setLoadError(messageFor(loadFailure));
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  };

  const finish = () => {
    unlockParentSession();
    setPin('');
    setConfirmPin('');
    setCode('');
    setError(null);
    onUnlocked?.();
  };

  const resetFields = () => {
    setPin('');
    setConfirmPin('');
    setCode('');
    setError(null);
    setNotice(null);
  };

  const goTo = (next: GateMode) => {
    resetFields();
    setResetStep('request');
    setMode(next);
  };

  const createPin = async () => {
    if (pin.length < 4 || pin !== confirmPin) {
      setError('Enter the same 4-digit PIN in both boxes.');
      return;
    }
    const controller = startRequest();
    setBusy(true);
    setError(null);
    try {
      await setupParentPin(pin, controller.signal);
      if (!controller.signal.aborted) finish();
    } catch (createFailure) {
      if (isRequestCancelled(createFailure)) return;
      const requestError = createFailure as ParentPinRequestError;
      if (requestError.code === 'pin_exists') {
        setMode('verify');
        setError('A PIN already exists for this account. Enter it below.');
      } else {
        setError(messageFor(createFailure));
      }
    } finally {
      if (requestRef.current === controller) setBusy(false);
    }
  };

  const unlock = async () => {
    if (pin.length < 4) return;
        const controller = startRequest();
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await verifyParentPin(pin, controller.signal);
      if (!controller.signal.aborted) finish();
    } catch (unlockFailure) {
      if (isRequestCancelled(unlockFailure)) return;
      setError(messageFor(unlockFailure));
      setPin('');
    } finally {
      if (requestRef.current === controller) setBusy(false);
    }
  };

  const sendCode = async () => {
    const controller = startRequest();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await requestParentPinReset(controller.signal);
      if (controller.signal.aborted) return;
      setStatus((previous) =>
        previous ? { ...previous, email: result.email, resetPending: true } : previous,
      );
      setResetStep('confirm');
      setNotice(`Code sent to ${maskParentEmail(result.email)}. It expires in 10 minutes.`);
    } catch (resetFailure) {
      if (!isRequestCancelled(resetFailure)) setError(messageFor(resetFailure));
    } finally {
      if (requestRef.current === controller) setBusy(false);
    }
  };

  const confirmReset = async () => {
    if (code.length < 6) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    if (pin.length < 4 || pin !== confirmPin) {
      setError('Enter the same new 4-digit PIN in both boxes.');
      return;
    }
    const controller = startRequest();
    setBusy(true);
    setError(null);
    try {
      await confirmParentPinReset(code, pin, controller.signal);
      if (!controller.signal.aborted) finish();
    } catch (resetFailure) {
      if (!isRequestCancelled(resetFailure)) setError(messageFor(resetFailure));
    } finally {
      if (requestRef.current === controller) setBusy(false);
    }
  };

  if (loading) {
    return (
      <GateFrame>
        <View style={styles.card}>
          <ActivityIndicator color={colors.ink} />
          <Text style={styles.loadingText}>Checking the parent PIN…</Text>
          {onCancel ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel parent unlock"
              onPress={cancelGate}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      </GateFrame>
    );
  }

  if (loadError) {
    return (
      <GateFrame>
        <View style={styles.card}>
          <Text style={styles.emoji}>🔐</Text>
          <Text style={styles.title}>Parents only</Text>
          <Text style={styles.error}>{loadError}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try checking the parent PIN again"
            onPress={() => void load()}
            style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
          >
            <Text style={styles.primaryText}>Try again</Text>
          </Pressable>
          {onCancel ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel parent unlock"
              onPress={cancelGate}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      </GateFrame>
    );
  }

  const heading =
    title ??
    (mode === 'create'
      ? 'Create a parent PIN'
      : mode === 'reset'
        ? 'Reset parent PIN'
        : 'Parents only');
  const body =
    mode === 'create'
      ? 'Choose a 4-digit PIN. It is stored as a secure hash on the kalquira server, never on this device, so only you can open parent controls.'
      : mode === 'reset'
        ? 'We will email a 6-digit code to the verified address on this account. The code expires after 10 minutes.'
        : 'Enter the parent PIN to open the parent dashboard, child profiles and purchase settings.';

  return (
    <GateFrame>
      <View style={styles.card}>
        <Text style={styles.emoji}>{mode === 'create' ? '🔐' : '👨‍👩‍👧'}</Text>
        <Text style={styles.title}>{heading}</Text>
        <Text style={styles.body}>{body}</Text>

        {mode === 'verify' ? (
          <>
            {status?.locked ? (
              <Text style={styles.warning}>
                Too many wrong PINs. The parent area is locked for a few minutes — reset the PIN
                by email, or try again later.
              </Text>
            ) : null}
            <PinInput
              value={pin}
              onChangeText={(value) => {
                setPin(value);
                setError(null);
              }}
              onSubmit={unlock}
              label="Parent PIN"
              placeholder="Parent PIN"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Unlock parent controls"
              onPress={() => void unlock()}
              disabled={busy || pin.length < 4}
              style={({ pressed }) => [
                styles.primary,
                (pressed || busy || pin.length < 4) && styles.pressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryText}>Unlock</Text>
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Forgot the parent PIN"
              onPress={() => goTo('reset')}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>Forgot PIN?</Text>
            </Pressable>
          </>
        ) : null}

        {mode === 'create' ? (
          <>
            <PinInput
              value={pin}
              onChangeText={(value) => {
                setPin(value);
                setError(null);
              }}
              label="New parent PIN"
              placeholder="Choose a 4-digit PIN"
            />
            <PinInput
              value={confirmPin}
              onChangeText={(value) => {
                setConfirmPin(value);
                setError(null);
              }}
              onSubmit={createPin}
              label="Confirm parent PIN"
              placeholder="Repeat the PIN"
            />
            <Text style={styles.hint}>
              Avoid 1234 or repeated digits — they are the first a child tries.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Create the parent PIN"
              onPress={() => void createPin()}
              disabled={busy || pin.length < 4 || confirmPin.length < 4}
              style={({ pressed }) => [
                styles.primary,
                (pressed || busy || pin.length < 4 || confirmPin.length < 4) && styles.pressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryText}>Create PIN</Text>
              )}
            </Pressable>
          </>
        ) : null}

        {mode === 'reset' ? (
          <>
            {resetStep === 'request' ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Email a parent PIN reset code"
                onPress={() => void sendCode()}
                disabled={busy}
                style={({ pressed }) => [styles.primary, (pressed || busy) && styles.pressed]}
              >
                {busy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryText}>Email a reset code</Text>
                )}
              </Pressable>
            ) : (
              <>
                <TextInput
                  value={code}
                  onChangeText={(value) => {
                    setCode(value.replace(/[^0-9]/g, '').slice(0, 6));
                    setError(null);
                  }}
                  placeholder="6-digit code"
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                  maxLength={6}
                  style={[styles.input, code.length > 0 && styles.inputFilled]}
                  accessibilityLabel="Email reset code"
                />
                <PinInput
                  value={pin}
                  onChangeText={(value) => {
                    setPin(value);
                    setError(null);
                  }}
                  label="New parent PIN"
                  placeholder="New 4-digit PIN"
                />
                <PinInput
                  value={confirmPin}
                  onChangeText={(value) => {
                    setConfirmPin(value);
                    setError(null);
                  }}
                  onSubmit={confirmReset}
                  label="Confirm new parent PIN"
                  placeholder="Repeat the new PIN"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Set the new parent PIN"
                  onPress={() => void confirmReset()}
                  disabled={busy || code.length < 6 || pin.length < 4 || confirmPin.length < 4}
                  style={({ pressed }) => [
                    styles.primary,
                    (pressed ||
                      busy ||
                      code.length < 6 ||
                      pin.length < 4 ||
                      confirmPin.length < 4) &&
                      styles.pressed,
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryText}>Set new PIN</Text>
                  )}
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Send a new reset code"
                  onPress={() => void sendCode()}
                  disabled={busy}
                  style={({ pressed }) => [styles.link, pressed && styles.pressed]}
                >
                  <Text style={styles.linkText}>Send a new code</Text>
                </Pressable>
              </>
            )}
            <Text style={styles.hint}>
              The code goes only to {maskParentEmail(status?.email)} — the verified email on this
              account.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to entering the parent PIN"
              onPress={() => goTo('verify')}
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>Back to PIN</Text>
            </Pressable>
          </>
        ) : null}

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {onCancel ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel parent unlock"
            onPress={cancelGate}
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>Cancel</Text>
          </Pressable>
        ) : null}
      </View>
    </GateFrame>
  );
}

/** Centres the card and scrolls it when a small screen cannot fit it. */
function GateFrame({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      style={styles.gateKeyboard}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.gateScroll}
        contentContainerStyle={styles.gateContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PinInput({
  value,
  onChangeText,
  onSubmit,
  label,
  placeholder = '4-digit PIN',
}: {
  value: string;
  onChangeText: (value: string) => void;
  onSubmit?: () => void;
  label: string;
  placeholder?: string;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={(next) => onChangeText(next.replace(/[^0-9]/g, '').slice(0, 4))}
      onSubmitEditing={onSubmit}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      keyboardType="number-pad"
      secureTextEntry
      maxLength={4}
      returnKeyType="done"
      // Only space the digits out once they are typed; the placeholder stays
      // readable instead of looking like "4 - d i g i t  P I N".
      style={[styles.input, value.length > 0 && styles.inputFilled]}
      accessibilityLabel={label}
    />
  );
}

const styles = StyleSheet.create({
  gateKeyboard: {
    flex: 1,
  },
  gateScroll: {
    flex: 1,
  },
  gateContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 24,
    alignItems: 'center',
    ...shadow,
  },
  emoji: {
    fontSize: 40,
  },
  title: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 8,
    textAlign: 'center',
  },
  body: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  input: {
    width: '100%',
    marginTop: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontSize: 20,
    fontWeight: '900',
    color: colors.ink,
    textAlign: 'center',
  },
  inputFilled: {
    letterSpacing: 8,
  },
  hint: {
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 10,
  },
  warning: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '800',
    color: colors.goldInk,
    backgroundColor: colors.goldSoft,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 12,
    textAlign: 'center',
  },
  notice: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.good,
    textAlign: 'center',
    marginTop: 10,
  },
  error: {
    color: colors.bad,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '800',
    marginTop: 10,
    textAlign: 'center',
  },
  primary: {
    width: '100%',
    marginTop: 14,
    backgroundColor: colors.ink,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  link: {
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.muted,
    marginTop: 12,
  },
  pressed: {
    opacity: 0.7,
  },
});
