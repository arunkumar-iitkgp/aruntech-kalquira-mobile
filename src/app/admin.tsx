import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { freeActivitiesPerClass } from '@/config/firebase';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PageWrap, Screen, TopBar } from '@/components/ui';
import {
  adminConfigured,
  denyRequest,
  grantAccess,
  listUsers,
  revokeAccess,
  setMaintenanceMode,
  type AdminUser,
} from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { CLASS_GRADES, useEntitlement } from '@/lib/entitlement';
import { DEFAULT_MAINTENANCE_MESSAGE, useMaintenance } from '@/lib/maintenance';
import { colors, shadow, type Grade } from '@/theme';

const formatDate = (value: string | number | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString();
};

const DAY_MS = 24 * 60 * 60 * 1000;

const hasAccess = (user: AdminUser) =>
  user.premium || (user.unlockedClasses?.length ?? 0) > 0;

/** Whole days of access still running; null when the class has no expiry. */
const daysLeft = (until: number | null) => {
  if (typeof until !== 'number') return null;
  return Math.max(0, Math.ceil((until - Date.now()) / DAY_MS));
};

const daysLabel = (until: number | null) => {
  const left = daysLeft(until);
  if (left === null) return 'active';
  return `${left} day${left === 1 ? '' : 's'} left`;
};

/** Approved, still waiting on the owner, or turned down. */
const statusLabel = (user: AdminUser) => {
  if (hasAccess(user)) return 'Approved';
  if (user.requestStatus === 'pending') return 'Pending approval';
  if (user.requestStatus === 'denied') return 'Disapproved';
  return 'Free preview';
};

const accessLabel = (user: AdminUser) => {
  const classes = user.unlockedClasses ?? [];
  if (user.premium) {
    return user.fullAccessUntil
      ? `All classes · ${daysLabel(user.fullAccessUntil)} · until ${formatDate(user.fullAccessUntil)}`
      : 'All classes · active with no expiry';
  }
  if (classes.length > 0) {
    return classes
      .map((grade) => {
        const until = user.classAccess[grade as Grade] ?? null;
        return `Class ${grade} · ${daysLabel(until)} · until ${formatDate(until)}`;
      })
      .join('  ·  ');
  }
  if (user.requestStatus === 'pending') {
    return user.requestedPlan === 'class' && user.requestedGrade
      ? `Asked for Class ${user.requestedGrade}`
      : 'Asked for full access';
  }
  if (user.requestStatus === 'denied') return 'Free preview · request disapproved';
  return 'Free preview · not approved yet';
};

/** Pending requests first, then paid accounts, then free previews. */
const requestRank = (user: AdminUser) =>
  !hasAccess(user) && user.requestStatus === 'pending' ? 0 : hasAccess(user) ? 1 : 2;

const sortUsers = (list: AdminUser[]) =>
  [...list].sort(
    (a, b) =>
      requestRank(a) - requestRank(b) ||
      String(b.lastSignInAt ?? '').localeCompare(String(a.lastSignInAt ?? '')),
  );

export default function AdminScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { owner } = useEntitlement();
  const {
    enabled: maintenanceEnabled,
    message: savedMaintenanceMessage,
    checking: maintenanceChecking,
    error: maintenanceError,
    refresh: refreshMaintenance,
  } = useMaintenance();

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [grantEmail, setGrantEmail] = useState('');
  const [grantClass, setGrantClass] = useState<Grade | 'full'>('full');
  const [grantDays, setGrantDays] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Null until the owner edits it, so the freshly fetched server message shows
  // without copying it into state from an effect.
  const [maintenanceDraft, setMaintenanceDraft] = useState<string | null>(null);
  const maintenanceNote = maintenanceDraft ?? savedMaintenanceMessage;
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [confirmMaintenance, setConfirmMaintenance] = useState(false);
  const [maintenanceFeedback, setMaintenanceFeedback] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      const list = sortUsers(await listUsers());
      setError(null);
      setUsers(list);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  const pullRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setUsers(sortUsers(await listUsers()));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load accounts.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!owner || !adminConfigured) return;
    void refreshMaintenance();
  }, [owner, refreshMaintenance]);

  useEffect(() => {
    if (!owner) return;
    let alive = true;

    void (async () => {
      try {
        const list = sortUsers(await listUsers());
        if (!alive) return;
        setUsers(list);
        setError(null);
      } catch (loadError) {
        if (alive) {
          setError(loadError instanceof Error ? loadError.message : 'Could not load accounts.');
        }
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [owner]);

  /** Background refresh so a new request appears without a pull. */
  const sync = useCallback(async () => {
    try {
      setUsers(sortUsers(await listUsers()));
    } catch {
      // Best effort; a manual refresh reports errors properly.
    }
  }, []);

  useEffect(() => {
    if (!owner || !adminConfigured) return;
    const timer = setInterval(() => void sync(), 30000);
    return () => clearInterval(timer);
  }, [owner, sync]);

  const run = async (key: string, action: () => Promise<void>, done: string) => {
    setBusy(key);
    setMessage(null);
    setError(null);
    try {
      await action();
      setMessage(done);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  /** Turns the whole app on or off for every account except this one. */
  const applyMaintenance = async (enabled: boolean) => {
    setMaintenanceBusy(true);
    setMaintenanceFeedback(null);
    try {
      const config = await setMaintenanceMode(enabled, maintenanceNote.trim());
      setMaintenanceDraft(config.message);
      setConfirmMaintenance(false);
      setMaintenanceFeedback({
        kind: 'ok',
        text: config.enabled
          ? 'Maintenance mode is ON. Every other account is blocked until you switch it off.'
          : 'Maintenance mode is OFF. The app is open again for everyone.',
      });
      await refreshMaintenance();
    } catch (actionError) {
      setMaintenanceFeedback({
        kind: 'error',
        text:
          actionError instanceof Error
            ? actionError.message
            : 'Could not change maintenance mode.',
      });
    } finally {
      setMaintenanceBusy(false);
    }
  };

  const onGrant = (email: string) => {
    if (!email.trim()) {
      setError('Enter an email to unlock.');
      return;
    }
    const days = Number(grantDays) || 0;
    const grade = grantClass === 'full' ? undefined : grantClass;
    void run(
      `grant:${email}`,
      () => grantAccess(email.trim(), grade, days || 365),
      grantClass === 'full'
        ? `Full access (every class) granted to ${email} for one year.`
        : `Class ${grantClass} granted to ${email} for one year.`,
    );
  };

  /** Give one class for a year, including the answer to a pending request. */
  const onGrantClass = (item: AdminUser, grade: Grade) => {
    const target = item.email ?? item.uid;
    if (item.premium) {
      setMessage(`${target} already has full access to every class.`);
      return;
    }
    if ((item.unlockedClasses ?? []).includes(grade)) {
      setMessage(`Class ${grade} is already active for ${target}.`);
      return;
    }
    void run(
      `class:${target}:${grade}`,
      () => grantAccess(target, grade, 365),
      `Class ${grade} granted to ${target} for one year.`,
    );
  };

  /** Tap a class that is already open to take that one class away again. */
  const onRemoveClass = (item: AdminUser, grade: Grade) => {
    const target = item.email ?? item.uid;
    void run(
      `remove:${target}:${grade}`,
      () => revokeAccess(target, grade),
      `Class ${grade} removed from ${target}. That class is back to the ${freeActivitiesPerClass} free games.`,
    );
  };

  /** Only the free preview, which also denies a pending request. */
  const onFreeOnly = (item: AdminUser) => {
    const target = item.email ?? item.uid;
    if (!hasAccess(item)) {
      if (item.requestStatus === 'pending') {
        void run(
          `free:${target}`,
          () => denyRequest(target),
          `Request denied. ${target} keeps only the free preview.`,
        );
      } else {
        setMessage(`${target} already has only the free preview.`);
      }
      return;
    }
    void run(
      `free:${target}`,
      () => revokeAccess(target),
      `${target} now has only the free preview (${freeActivitiesPerClass} games per class).`,
    );
  };

  /** Choice 3: change nothing at all. */
  const onLeaveAsIs = (item: AdminUser) => {
    setError(null);
    setMessage(`Left ${item.email ?? item.uid} as it is.`);
  };

  const query = search.trim().toLowerCase();
  const visible = users.filter(
    (item) =>
      !query ||
      (item.email ?? '').toLowerCase().includes(query) ||
      item.uid.toLowerCase().includes(query),
  );
  const paidCount = users.filter(hasAccess).length;
  const pendingCount = users.filter(
    (item) => !hasAccess(item) && item.requestStatus === 'pending',
  ).length;

  const header = (
    <>
      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Accounts</Text>
          <Text style={styles.statValue}>{users.length}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>With a class</Text>
          <Text style={styles.statValue}>{paidCount}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Requests</Text>
          <Text style={styles.statValue}>{pendingCount}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={styles.statLabel}>Free preview</Text>
          <Text style={styles.statValue}>{users.length - paidCount}</Text>
        </View>
      </View>

      <View
        style={[
          styles.card,
          styles.maintenanceCard,
          maintenanceEnabled && styles.maintenanceCardOn,
        ]}
      >
        <View style={styles.maintenanceHead}>
          <View style={styles.maintenanceHeadText}>
            <Text style={styles.cardTitle}>Maintenance mode</Text>
            <Text style={styles.cardSub}>
              Take the whole app offline for everyone except you. Parents see a friendly
              &quot;we&apos;ll be right back&quot; screen; the owner keeps full access.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Maintenance mode"
            accessibilityHint="Blocks every account except the owner"
            value={maintenanceEnabled}
            disabled={maintenanceBusy || Boolean(maintenanceError)}
            onValueChange={(next) => {
              if (next) setConfirmMaintenance(true);
              else void applyMaintenance(false);
            }}
            trackColor={{ false: colors.line, true: '#FFC9C9' }}
            thumbColor={maintenanceEnabled ? colors.bad : '#FFFFFF'}
          />
        </View>

        <View style={styles.maintenanceStatus}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: maintenanceError
                  ? colors.bad
                  : maintenanceEnabled
                    ? colors.bad
                    : colors.good,
              },
            ]}
          />
          <Text
            style={[
              styles.maintenanceStatusText,
              (maintenanceEnabled || maintenanceError) && styles.maintenanceStatusOn,
            ]}
          >
            {maintenanceError
              ? 'Maintenance service unavailable'
              : maintenanceEnabled
                ? 'App is offline for everyone else'
                : 'App is live'}
          </Text>
          {maintenanceChecking ? (
            <ActivityIndicator size="small" color={colors.muted} />
          ) : null}
        </View>

        {maintenanceError ? (
          <View style={styles.maintenanceErrorBox}>
            <Text style={styles.maintenanceErrorText}>{maintenanceError}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Check the maintenance service again"
              disabled={maintenanceChecking}
              onPress={() => void refreshMaintenance()}
              style={({ pressed }) => [styles.maintenanceRetry, pressed && styles.pressed]}
            >
              <Text style={styles.maintenanceRetryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.label}>Message on the maintenance screen</Text>
        <TextInput
          value={maintenanceNote}
          onChangeText={setMaintenanceDraft}
          style={[styles.input, styles.maintenanceInput]}
          placeholder={DEFAULT_MAINTENANCE_MESSAGE}
          placeholderTextColor={colors.muted}
          maxLength={280}
          multiline
          editable={!maintenanceBusy}
        />

        {confirmMaintenance ? (
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Take the app offline now?</Text>
            <Text style={styles.confirmText}>
              Every account except {user?.email ?? 'the owner'} will see the maintenance
              screen until you switch this off.
            </Text>
            <View style={styles.confirmRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel maintenance mode"
                disabled={maintenanceBusy}
                onPress={() => setConfirmMaintenance(false)}
                style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
              >
                <Text style={styles.chipText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Turn on maintenance mode for everyone"
                disabled={maintenanceBusy}
                onPress={() => void applyMaintenance(true)}
                style={({ pressed }) => [
                  styles.chip,
                  styles.confirmDanger,
                  (pressed || maintenanceBusy) && styles.pressed,
                ]}
              >
                {maintenanceBusy ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={[styles.chipText, styles.confirmDangerText]}>
                    Turn on for everyone
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Save the maintenance message"
            disabled={maintenanceBusy}
            onPress={() => void applyMaintenance(maintenanceEnabled)}
            style={({ pressed }) => [
              styles.secondary,
              (pressed || maintenanceBusy) && styles.pressed,
            ]}
          >
            <Text style={styles.secondaryText}>Save message</Text>
          </Pressable>
        )}

        {maintenanceFeedback ? (
          <Text
            style={[
              styles.maintenanceFeedback,
              maintenanceFeedback.kind === 'error' && styles.maintenanceFeedbackError,
            ]}
          >
            {maintenanceFeedback.text}
          </Text>
        ) : null}
      </View>

      {pendingCount > 0 ? (
        <View style={styles.requestBanner}>
          <Text style={styles.requestBannerTitle}>
            🔔 {pendingCount} request{pendingCount === 1 ? '' : 's'} waiting
          </Text>
          <Text style={styles.requestBannerText}>
            Those accounts are at the top of the list. Approve the class they asked for, or deny
            the request.
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open the requests screen"
            onPress={() => router.push('/requests')}
            style={({ pressed }) => [styles.bannerLink, pressed && styles.pressed]}
          >
            <Text style={styles.bannerLinkText}>Open requests →</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Give access</Text>
        <Text style={styles.cardSub}>
          Unlock every class (the ₹499 plan) or one class, for a year. Leave days empty for the
          full 365 days.
        </Text>

        <Text style={styles.label}>Email</Text>
        <TextInput
          value={grantEmail}
          onChangeText={setGrantEmail}
          style={styles.input}
          placeholder="parent@example.com"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          editable={busy === null}
        />

        <Text style={styles.label}>Class</Text>
        <View style={styles.classChoices}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose all classes (full access)"
            disabled={busy !== null}
            onPress={() => setGrantClass('full')}
            style={({ pressed }) => [
              styles.classChoice,
              grantClass === 'full' && styles.classChoiceActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.classChoiceText,
                grantClass === 'full' && styles.classChoiceTextActive,
              ]}
            >
              All classes
            </Text>
          </Pressable>
          {CLASS_GRADES.map((grade) => (
            <Pressable
              key={grade}
              accessibilityRole="button"
              accessibilityLabel={`Choose Class ${grade}`}
              disabled={busy !== null}
              onPress={() => setGrantClass(grade)}
              style={({ pressed }) => [
                styles.classChoice,
                grantClass === grade && styles.classChoiceActive,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.classChoiceText,
                  grantClass === grade && styles.classChoiceTextActive,
                ]}
              >
                Class {grade}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Days (optional)</Text>
        <TextInput
          value={grantDays}
          onChangeText={setGrantDays}
          style={styles.input}
          placeholder="365"
          placeholderTextColor={colors.muted}
          keyboardType="number-pad"
          editable={busy === null}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Grant full access"
          disabled={busy !== null}
          onPress={() => onGrant(grantEmail)}
          style={({ pressed }) => [styles.primary, (pressed || busy !== null) && styles.pressed]}
        >
          {busy === `grant:${grantEmail.trim()}` ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryText}>
              {grantClass === 'full' ? 'Grant full access' : `Grant Class ${grantClass}`}
            </Text>
          )}
        </Pressable>
      </View>

      {message ? <Text style={styles.ok}>{message}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Text style={styles.sectionTitle}>Everyone who signed up</Text>
      <Text style={styles.sectionHint}>
        Tap a class to give it for a year. Tap a class marked ✓ again to take it back.{' '}
        Free only ({freeActivitiesPerClass}) removes every class, and Leave as it is changes
        nothing.
      </Text>

      <TextInput
        value={search}
        onChangeText={setSearch}
        style={[styles.input, styles.search]}
        placeholder="Search by email or uid"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </>
  );

  return (
    <Screen>
      <TopBar title="Manage users" subtitle="Owner access" accent="#7048E8" />
      <FlatList
        data={owner ? visible : []}
        keyExtractor={(item) => item.uid}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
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
                  Only the app owner can see users or give a class away. Signed in as{' '}
                  {user?.email ?? '—'}.
                </Text>
              </View>
            ) : !adminConfigured ? (
              <View style={styles.card}>
                <Text style={styles.emoji}>⚙️</Text>
                <Text style={styles.cardTitle}>Server not connected</Text>
                <Text style={styles.cardSub}>
                  Set EXPO_PUBLIC_PAYMENT_SERVER_URL to the payment server, rebuild, then reopen this
                  page.
                </Text>
              </View>
            ) : loading ? (
              <View style={styles.card}>
                <ActivityIndicator color={colors.ink} />
                <Text style={[styles.cardSub, styles.center]}>Loading accounts…</Text>
              </View>
            ) : (
              header
            )}
          </PageWrap>
        }
        renderItem={({ item }) => {
          const target = item.email ?? item.uid;
          const classes = item.unlockedClasses ?? [];
          const pending = !hasAccess(item) && item.requestStatus === 'pending';

          return (
            <PageWrap>
              <View style={[styles.row, pending && styles.rowPending]}>
                <View style={styles.rowText}>
                  <Text style={styles.rowEmail} numberOfLines={1}>
                    {target}
                  </Text>
                  <Text
                    style={[
                      styles.rowStatus,
                      hasAccess(item)
                        ? styles.statusGood
                        : item.requestStatus === 'pending'
                          ? styles.statusWait
                          : item.requestStatus === 'denied'
                            ? styles.statusBad
                            : styles.statusMuted,
                    ]}
                  >
                    {statusLabel(item)}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {accessLabel(item)}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    Last sign-in {formatDate(item.lastSignInAt)}
                    {item.requestStatus === 'pending' && item.requestedAt
                      ? ` · asked ${formatDate(item.requestedAt)}`
                      : ''}
                    {item.requestStatus === 'pending'
                      ? item.requestedPlan === 'class' && item.requestedGrade
                        ? ` for Class ${item.requestedGrade}`
                        : ' for full access'
                      : ''}
                  </Text>
                </View>

                <View style={styles.choices}>
                  {CLASS_GRADES.map((grade) => {
                    const active = classes.includes(grade);
                    const fullPack = item.premium;
                    const key = `class:${target}:${grade}`;
                    const removeKey = `remove:${target}:${grade}`;
                    return (
                      <Pressable
                        key={grade}
                        accessibilityRole="button"
                        accessibilityLabel={
                          fullPack
                            ? `Class ${grade} is included in ${target}'s full pack`
                            : active
                              ? `Remove Class ${grade} from ${target}`
                              : `Give ${target} Class ${grade} for one year`
                        }
                        disabled={busy !== null || fullPack}
                        onPress={() =>
                          active ? onRemoveClass(item, grade) : onGrantClass(item, grade)
                        }
                        style={({ pressed }) => [
                          styles.chip,
                          (active || fullPack) && styles.chipActive,
                          (pressed || busy !== null) && styles.pressed,
                        ]}
                      >
                        {busy === key || busy === removeKey ? (
                          <ActivityIndicator color={active ? colors.bad : colors.good} />
                        ) : (
                          <Text style={[styles.chipText, (active || fullPack) && styles.chipTextActive]}>
                            {`Class ${grade}${active || fullPack ? ' ✓' : ''}`}
                          </Text>
                        )}
                      </Pressable>
                    );
                  })}

                  {pending ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Deny the class request from ${target}`}
                      disabled={busy !== null}
                      onPress={() => onFreeOnly(item)}
                      style={({ pressed }) => [
                        styles.chip,
                        (pressed || busy !== null) && styles.pressed,
                      ]}
                    >
                      {busy === `free:${target}` ? (
                        <ActivityIndicator color={colors.bad} />
                      ) : (
                        <Text style={[styles.chipText, styles.denyText]}>Deny request</Text>
                      )}
                    </Pressable>
                  ) : hasAccess(item) ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Keep ${target} on the free preview only`}
                      disabled={busy !== null}
                      onPress={() => onFreeOnly(item)}
                      style={({ pressed }) => [
                        styles.chip,
                        (pressed || busy !== null) && styles.pressed,
                      ]}
                    >
                      {busy === `free:${target}` ? (
                        <ActivityIndicator color={colors.bad} />
                      ) : (
                        <Text style={styles.chipText}>
                          Free only ({freeActivitiesPerClass})
                        </Text>
                      )}
                    </Pressable>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Leave ${target} as it is`}
                    disabled={busy !== null}
                    onPress={() => onLeaveAsIs(item)}
                    style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                  >
                    <Text style={styles.chipText}>Leave as it is</Text>
                  </Pressable>
                </View>
              </View>
            </PageWrap>
          );
        }}
        ListEmptyComponent={
          owner && adminConfigured && !loading ? (
            <PageWrap>
              <Text style={styles.empty}>
                {query ? 'No accounts match that search.' : 'No accounts have signed in yet.'}
              </Text>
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
  stats: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  stat: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    ...shadow,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: colors.muted,
    textTransform: 'uppercase',
  },
  statValue: {
    fontSize: 24,
    fontWeight: '900',
    color: colors.ink,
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
  label: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: colors.ink,
    opacity: 0.7,
    marginBottom: 6,
  },
  classChoices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  classChoice: {
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  classChoiceActive: {
    backgroundColor: '#EDE7FF',
    borderColor: '#7048E8',
  },
  classChoiceText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.ink,
  },
  classChoiceTextActive: {
    color: '#7048E8',
  },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
    marginBottom: 12,
  },
  search: {
    marginBottom: 4,
  },
  primary: {
    backgroundColor: '#7048E8',
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 2,
  },
  primaryText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.65,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
    marginTop: 4,
    marginBottom: 10,
  },
  row: {
    backgroundColor: colors.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
  },
  rowPending: {
    borderWidth: 2,
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft,
  },
  rowText: {
    width: '100%',
  },
  choices: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  chip: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  chipActive: {
    backgroundColor: colors.goodSoft,
    borderColor: colors.good,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.ink,
  },
  chipTextActive: {
    color: colors.good,
  },
  denyText: {
    color: colors.bad,
  },
  rowEmail: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  rowStatus: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginTop: 3,
  },
  statusGood: {
    color: colors.good,
  },
  statusWait: {
    color: colors.gold,
  },
  statusBad: {
    color: colors.bad,
  },
  statusMuted: {
    color: colors.muted,
  },
  rowMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  maintenanceCard: {
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  maintenanceCardOn: {
    borderColor: colors.bad,
    backgroundColor: colors.badSoft,
  },
  maintenanceHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  maintenanceHeadText: {
    flex: 1,
  },
  maintenanceStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  maintenanceStatusText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.good,
  },
  maintenanceStatusOn: {
    color: colors.bad,
  },
  maintenanceErrorBox: {
    backgroundColor: colors.badSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  maintenanceErrorText: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.bad,
  },
  maintenanceRetry: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    marginTop: 2,
  },
  maintenanceRetryText: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.bad,
    textDecorationLine: 'underline',
  },
  maintenanceInput: {
    minHeight: 64,
    textAlignVertical: 'top',
    marginBottom: 10,
  },
  confirmBox: {
    backgroundColor: colors.card,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.bad,
    padding: 12,
  },
  confirmTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.ink,
  },
  confirmText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: 4,
    marginBottom: 10,
  },
  confirmRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  confirmDanger: {
    backgroundColor: colors.bad,
    borderColor: colors.bad,
    minHeight: 38,
  },
  confirmDangerText: {
    color: '#FFFFFF',
  },
  secondary: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  secondaryText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.ink,
  },
  maintenanceFeedback: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
    color: colors.good,
    marginTop: 10,
  },
  maintenanceFeedbackError: {
    color: colors.bad,
  },
  requestBanner: {
    backgroundColor: colors.goldSoft,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.gold,
    padding: 14,
    marginBottom: 14,
  },
  requestBannerTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  requestBannerText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink,
    opacity: 0.75,
    marginTop: 4,
  },
  bannerLink: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    marginTop: 6,
  },
  bannerLinkText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#7048E8',
  },
  sectionHint: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: -4,
    marginBottom: 10,
  },
  ok: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.good,
    marginBottom: 10,
  },
  error: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.bad,
    marginBottom: 10,
  },
  empty: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
  },
});
