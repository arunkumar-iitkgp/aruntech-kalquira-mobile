import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import { requestFullAccess, requestsConfigured } from '@/lib/access';
import { useAuth } from '@/lib/auth';
import { useBilling } from '@/lib/billing';
import { useEntitlement } from '@/lib/entitlement';
import { isRequestCancelled, requestErrorMessage } from '@/lib/network';
import { colors, shadow } from '@/theme';

const formatUntil = (value: number | null) =>
  value ? new Date(value).toLocaleDateString() : 'active';

export default function AccessRequestScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { priceFor } = useBilling();
  const familyPrice = priceFor('family_annual');
  const {
    owner,
    fullAccess,
    fullAccessUntil,
    requestStatus,
    requestedAt,
    refresh,
  } = useEntitlement();
  const [busy, setBusy] = useState<'request' | 'check' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const approvedRef = useRef(false);
  const requestController = useRef<AbortController | null>(null);
  const working = busy !== null;

  const celebrate = useCallback(() => {
    if (approvedRef.current) return;
    approvedRef.current = true;
    Alert.alert(
      'Full access unlocked 🎉',
      'The owner approved your request. Every class is open for a year.',
    );
    router.replace('/');
  }, [router]);

  // While the page is open and a request is pending, check every 30 seconds so
  // the owner's approval unlocks everything without the user pressing a button.
  useFocusEffect(
    useCallback(() => {
      if (owner || fullAccess || requestStatus !== 'pending') return;
      let alive = true;
      const timer = setInterval(() => {
        // A rejected refresh must not become an unhandled rejection from a
        // timer callback; the next tick tries again.
        void refresh(true)
          .then(({ classes }) => {
            if (alive && classes.length === 5) celebrate();
          })
          .catch(() => {});
      }, 30000);
      return () => {
        alive = false;
        clearInterval(timer);
      };
    }, [celebrate, fullAccess, owner, refresh, requestStatus]),
  );

  const ask = async () => {
    requestController.current?.abort();
    const controller = new AbortController();
    requestController.current = controller;
    setError(null);
    setMessage(null);
    setBusy('request');
    try {
      await requestFullAccess(controller.signal);
      if (controller.signal.aborted) return;
      setMessage(
        'Request sent. The owner will see it in Manage users and can approve it for the whole app.',
      );
      await refresh(true);
    } catch (requestError) {
      if (isRequestCancelled(requestError) || controller.signal.aborted) return;
      setError(requestErrorMessage(requestError, 'Could not send the request.'));
    } finally {
      if (requestController.current === controller) {
        requestController.current = null;
        setBusy(null);
      }
    }
  };

  const cancelRequest = () => {
    requestController.current?.abort();
    requestController.current = null;
    setBusy(null);
    setMessage('Request cancelled.');
  };

  const check = async () => {
    setError(null);
    setMessage(null);
    setBusy('check');
    try {
      const { classes } = await refresh(true);
      if (classes.length === 5) {
        celebrate();
        return;
      }
      setMessage('No approval yet. The owner may still be reviewing the request.');
    } finally {
      setBusy(null);
    }
  };

  const statusText = owner
    ? 'This is the owner account. Every class is already unlocked, free, forever.'
    : fullAccess
      ? fullAccessUntil
        ? `Full access is already active on this account until ${formatUntil(fullAccessUntil)}.`
        : 'Full access is already active on this account.'
      : requestStatus === 'pending'
        ? `Your request${requestedAt ? ` from ${new Date(requestedAt).toLocaleDateString()}` : ''} is waiting for the owner. Every class opens as soon as they approve it.`
        : requestStatus === 'denied'
          ? 'The owner did not approve the request. You can ask again, or open the plans to unlock every class.'
          : `Full access is locked. Ask the owner, or open the plans to unlock every class${familyPrice ? ` (${familyPrice})` : ''}.`;

  return (
    <Screen>
      <TopBar title="Ask for full access" subtitle="Owner approval" accent={colors.primary} />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <PageWrap>
          <View style={styles.card}>
            <Text style={styles.emoji}>
              {owner ? '👑' : fullAccess ? '🏆' : requestStatus === 'pending' ? '⏳' : '🙋'}
            </Text>
            <Text style={styles.title}>
              {owner
                ? 'Owner access'
                : fullAccess
                  ? 'Full access is active'
                  : requestStatus === 'pending'
                    ? 'Waiting for the owner'
                    : requestStatus === 'denied'
                      ? 'Request not approved'
                      : 'Ask the owner'}
            </Text>
            <Text style={styles.body}>{statusText}</Text>

            <View style={styles.summary}>
              <Text style={styles.summaryTitle}>Full access includes</Text>
              <Text style={styles.summaryText}>
                All games in Classes 1 to 5, all cloud test papers, and offline downloads that last
                7 days — for a full year.
              </Text>
            </View>

            <View style={styles.accountRow}>
              <Text style={styles.accountLabel}>Account</Text>
              <Text style={styles.accountEmail} numberOfLines={1}>
                {user?.email ?? '—'}
              </Text>
            </View>

            {!requestsConfigured ? (
              <View style={styles.infoBox}>
                <Text style={styles.infoText}>
                  Requesting access needs the payment server. Ask the owner to activate{' '}
                  {user?.email ?? 'this account'} directly.
                </Text>
              </View>
            ) : null}

            {fullAccess || owner ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back to games"
                onPress={() => router.replace('/')}
                style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
              >
                <Text style={styles.primaryText}>Back to games</Text>
              </Pressable>
            ) : (
              <>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    requestStatus === 'pending'
                      ? 'Check whether the owner approved full access'
                      : 'Ask the owner for full access'
                  }
                  disabled={working || !requestsConfigured}
                  onPress={requestStatus === 'pending' ? check : ask}
                  style={({ pressed }) => [
                    styles.primary,
                    (pressed || working || !requestsConfigured) && styles.pressed,
                  ]}
                >
                  {busy === 'request' || busy === 'check' ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryText}>
                      {requestStatus === 'pending'
                        ? 'Check for approval'
                        : requestStatus === 'denied'
                          ? 'Ask again'
                          : 'Ask the owner for full access'}
                    </Text>
                  )}
                </Pressable>

                {busy === 'request' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Cancel the access request"
                    onPress={cancelRequest}
                    style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryText}>Cancel request</Text>
                  </Pressable>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="See the plans for full access"
                  onPress={() => router.push('/paywall')}
                  style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                >
                  <Text style={styles.secondaryText}>
                    {familyPrice ? `See plans · from ${familyPrice}` : 'See plans instead'}
                  </Text>
                </Pressable>
              </>
            )}

            {message ? <Text style={styles.message}>{message}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>

          <View style={styles.noteCard}>
            <Text style={styles.noteEmoji}>🔐</Text>
            <Text style={styles.noteText}>
              Only the app owner can approve or deny a request. Approval gives this account the
              full-access plan for one year; paying on the plan page unlocks it immediately without
              waiting for the owner.
            </Text>
          </View>
        </PageWrap>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingTop: 6,
    paddingBottom: 30,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 22,
    ...shadow,
  },
  emoji: {
    fontSize: 44,
  },
  title: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 10,
  },
  body: {
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
    marginTop: 8,
  },
  summary: {
    backgroundColor: colors.bg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    marginTop: 18,
  },
  summaryTitle: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.ink,
    marginTop: 4,
  },
  accountRow: {
    marginTop: 16,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  accountLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  accountEmail: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  primary: {
    backgroundColor: colors.primary,
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 18,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondary: {
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 10,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.75,
  },
  message: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 14,
  },
  error: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.bad,
    textAlign: 'center',
    marginTop: 14,
  },
  infoBox: {
    backgroundColor: colors.goldSoft,
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
  },
  infoText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.ink,
    opacity: 0.8,
  },
  noteCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    marginTop: 16,
  },
  noteEmoji: {
    fontSize: 20,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
});
