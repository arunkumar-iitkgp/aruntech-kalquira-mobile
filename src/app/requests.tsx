import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import {
  adminConfigured,
  denyRequest,
  grantAccess,
  listUsers,
  type AdminUser,
} from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { useEntitlement } from '@/lib/entitlement';
import { isRequestCancelled, requestErrorMessage } from '@/lib/network';
import { subscribeToPushEvents } from '@/lib/push';
import { colors, shadow, type Grade } from '@/theme';

const formatDate = (value: string | number | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
};

const hasAccess = (account: AdminUser) =>
  account.premium || (account.unlockedClasses?.length ?? 0) > 0 || account.nursery;

const isPending = (account: AdminUser) =>
  !hasAccess(account) && account.requestStatus === 'pending';

/** Owner-only queue of accounts waiting for a full-access decision. */
export default function RequestsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { owner } = useEntitlement();

  const [requests, setRequests] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const loadController = useRef<AbortController | null>(null);

  const pullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setRequests((await listUsers()).filter(isPending));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load requests.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  /** Quiet refresh so the list updates without a loading flash. */
  const sync = useCallback(async () => {
    try {
      setRequests((await listUsers()).filter(isPending));
    } catch {
      // Best effort; pull-to-refresh reports errors.
    }
  }, []);

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    const controller = new AbortController();
    loadController.current = controller;

    void (async () => {
      try {
        const pending = (await listUsers(controller.signal)).filter(isPending);
        if (!alive || controller.signal.aborted) return;
        setRequests(pending);
        setError(null);
      } catch (loadError) {
        if (alive && !isRequestCancelled(loadError) && !controller.signal.aborted) {
          setError(requestErrorMessage(loadError, 'Could not load requests.'));
        }
      } finally {
        if (alive && loadController.current === controller) {
          loadController.current = null;
          setLoading(false);
        }
      }
    })();

    return () => {
      alive = false;
      controller.abort();
    };
  }, [owner]);

  const cancelLoad = () => {
    loadController.current?.abort();
    loadController.current = null;
    setLoading(false);
    setError('Loading cancelled. Tap Retry to try again.');
  };

  const retryLoad = () => {
    setLoading(true);
    setError(null);
    void (async () => {
      const controller = new AbortController();
      loadController.current = controller;
      try {
        setRequests((await listUsers(controller.signal)).filter(isPending));
        setError(null);
      } catch (loadError) {
        if (!isRequestCancelled(loadError) && !controller.signal.aborted) {
          setError(requestErrorMessage(loadError, 'Could not load requests.'));
        }
      } finally {
        if (loadController.current === controller) {
          loadController.current = null;
          setLoading(false);
        }
      }
    })();
  };

  useEffect(() => {
    if (!owner || !adminConfigured) return;
    const timer = setInterval(() => void sync(), 30000);
    // Reload as soon as a request notification arrives while the app is open.
    const unsubscribe = subscribeToPushEvents(() => void sync());
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, [owner, sync]);

  const review = async (account: AdminUser, decision: 'approve' | 'deny') => {
    const target = account.email ?? account.uid;
    const key = `${decision}:${target}`;
    setBusy(key);
    setMessage(null);
    setError(null);
    try {
      const wantedClass = account.requestedPlan === 'class';
      const grade = wantedClass ? ((account.requestedGrade ?? 1) as Grade) : undefined;
      if (decision === 'approve') await grantAccess(target, grade);
      else await denyRequest(target);
      setMessage(
        decision === 'approve'
          ? wantedClass
            ? `${target} now has Class ${grade} for one year.`
            : `${target} now has full access to every class for one year.`
          : `${target} keeps only the free preview.`,
      );
      await sync();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const header = (
    <PageWrap>
      <View style={styles.intro}>
        <Text style={styles.introCount}>
          {requests.length} request{requests.length === 1 ? '' : 's'} waiting
        </Text>
        <Text style={styles.introText}>
          Approve to unlock full access (every class) for one year, or deny to keep only the free
          two games per class. The list refreshes automatically.
        </Text>
      </View>

      {message ? <Text style={styles.ok}>{message}</Text> : null}
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.error}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try loading the requests again"
            onPress={retryLoad}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </PageWrap>
  );

  return (
    <Screen>
      <TopBar title="Requests" subtitle="Waiting for your decision" accent={colors.gold} />
      <FlatList
        data={owner ? requests : []}
        keyExtractor={(item) => item.uid}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void pullRefresh()}
            tintColor={colors.ink}
          />
        }
        ListHeaderComponent={
          <PageWrap>
            {!owner ? (
              <View style={styles.card}>
                <Text style={styles.emoji}>🔒</Text>
                <Text style={styles.cardTitle}>Owner only</Text>
                <Text style={styles.cardSub}>
                  Only the app owner can review requests. Signed in as {user?.email ?? '—'}.
                </Text>
              </View>
            ) : !adminConfigured ? (
              <View style={styles.card}>
                <Text style={styles.emoji}>⚙️</Text>
                <Text style={styles.cardTitle}>Server not connected</Text>
                <Text style={styles.cardSub}>
                  Set EXPO_PUBLIC_PAYMENT_SERVER_URL to the payment server, rebuild, then reopen
                  this page.
                </Text>
              </View>
            ) : loading ? (
              <View style={styles.card}>
                <ActivityIndicator color={colors.ink} />
                <Text style={[styles.cardSub, styles.center]}>Loading requests…</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel loading requests"
                  onPress={cancelLoad}
                  style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                >
                  <Text style={styles.secondaryText}>Cancel</Text>
                </Pressable>
              </View>
            ) : requests.length > 0 || message || error ? (
              header
            ) : null}
          </PageWrap>
        }
        renderItem={({ item }) => {
          const target = item.email ?? item.uid;
          return (
            <PageWrap>
              <View style={styles.row}>
                <View style={styles.rowText}>
                  <Text style={styles.rowEmail} numberOfLines={1}>
                    {target}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {item.requestedPlan === 'class'
                      ? `Asked for Class ${item.requestedGrade ?? '—'}`
                      : 'Asked for full access'}{' '}
                    · {formatDate(item.requestedAt)}
                    {item.lastSignInAt ? ` · last sign-in ${formatDate(item.lastSignInAt)}` : ''}
                  </Text>
                </View>

                <View style={styles.actions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Approve full access for ${target}`}
                    disabled={busy !== null}
                    onPress={() => void review(item, 'approve')}
                    style={({ pressed }) => [styles.approve, pressed && styles.pressed]}
                  >
                    {busy === `approve:${target}` ? (
                      <ActivityIndicator color={colors.good} />
                    ) : (
                      <Text style={styles.approveText}>Approve</Text>
                    )}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Deny full access for ${target}`}
                    disabled={busy !== null}
                    onPress={() => void review(item, 'deny')}
                    style={({ pressed }) => [styles.deny, pressed && styles.pressed]}
                  >
                    {busy === `deny:${target}` ? (
                      <ActivityIndicator color={colors.bad} />
                    ) : (
                      <Text style={styles.denyText}>Deny</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            </PageWrap>
          );
        }}
        ListEmptyComponent={
          owner && adminConfigured && !loading ? (
            <PageWrap>
              <View style={styles.card}>
                <Text style={styles.emoji}>🎉</Text>
                <Text style={styles.cardTitle}>No requests waiting</Text>
                <Text style={styles.cardSub}>
                  When someone asks for full access from their app, they appear here and the
                  owner phone gets an alert.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Manage all users"
                  onPress={() => router.push('/admin')}
                  style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
                >
                  <Text style={styles.secondaryText}>Manage all users</Text>
                </Pressable>
              </View>
            </PageWrap>            ) : undefined
        }
        ListFooterComponent={
          owner && adminConfigured && requests.length > 0 ? (
            <PageWrap>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Manage all users"
                onPress={() => router.push('/admin')}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Manage all users</Text>
              </Pressable>
            </PageWrap>
          ) : undefined
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingTop: 6,
    paddingBottom: 32,
    gap: 10,
  },
  intro: {
    backgroundColor: colors.goldSoft,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.gold,
    padding: 14,
    marginBottom: 6,
  },
  introCount: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  introText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink,
    opacity: 0.75,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 18,
    marginBottom: 14,
    ...shadow,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
  },
  cardSub: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 12,
  },
  center: {
    textAlign: 'center',
    marginTop: 10,
  },
  emoji: {
    fontSize: 30,
    marginBottom: 6,
  },
  row: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.line,
    padding: 14,
  },
  rowText: {
    width: '100%',
  },
  rowEmail: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  rowMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  approve: {
    minHeight: 38,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.goodSoft,
    borderWidth: 1.5,
    borderColor: colors.good,
  },
  approveText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.good,
  },
  deny: {
    minHeight: 38,
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.badSoft,
    borderWidth: 1.5,
    borderColor: colors.bad,
  },
  denyText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.bad,
  },
  pressed: {
    opacity: 0.7,
  },
  secondary: {
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.line,
  },
  secondaryText: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '800',
  },
  ok: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.good,
    marginTop: 10,
  },
  errorBox: {
    marginTop: 10,
  },
  error: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.bad,
  },
  retry: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.ink,
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
});
