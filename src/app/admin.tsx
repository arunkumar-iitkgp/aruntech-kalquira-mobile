import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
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
  sendPushNotification,
  sendTestPush,
  type AdminClassTarget,
  type AdminUser,
  type PushTarget,
} from '@/lib/admin';
import { useAuth } from '@/lib/auth';
import { CLASS_GRADES, useEntitlement } from '@/lib/entitlement';
import { isRequestCancelled, requestErrorMessage } from '@/lib/network';
import { PUSH_DRAFT_KEY } from '@/lib/storageKeys';
import { colors, shadow, type Grade } from '@/theme';

const formatDate = (value: string | number | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString();
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** How the owner chooses who receives a composed notification. */
type PushMode = 'all' | 'user' | 'inactive';

const PUSH_MODES: { mode: PushMode; label: string }[] = [
  { mode: 'all', label: 'All devices' },
  { mode: 'user', label: 'One user/device' },
  { mode: 'inactive', label: 'Inactive' },
];

const deviceWord = (count: number) => `${count} device${count === 1 ? '' : 's'}`;

/** A notification composed on this phone but not sent yet. */
type PushDraft = {
  mode: PushMode;
  title: string;
  text: string;
  url: string;
  who: string;
  days: string;
};

const isPushMode = (value: unknown): value is PushMode =>
  value === 'all' || value === 'user' || value === 'inactive';

/** Ignores a missing, corrupt or outdated draft instead of failing the screen. */
const readPushDraft = (raw: string | null): PushDraft | null => {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PushDraft> | null;
    if (!value || typeof value !== 'object') return null;
    const draft: PushDraft = {
      mode: isPushMode(value.mode) ? value.mode : 'all',
      title: typeof value.title === 'string' ? value.title.slice(0, 120) : '',
      text: typeof value.text === 'string' ? value.text.slice(0, 500) : '',
      url: typeof value.url === 'string' ? value.url.slice(0, 200) : '/admin',
      who: typeof value.who === 'string' ? value.who.slice(0, 200) : '',
      days: typeof value.days === 'string' ? value.days.slice(0, 4) : '7',
    };
    return draft.title.trim() || draft.text.trim() ? draft : null;
  } catch {
    return null;
  }
};

const hasAccess = (user: AdminUser) =>
  user.premium || (user.unlockedClasses?.length ?? 0) > 0 || user.nursery;

/** Nursery is a class target everywhere a numbered class is. */
const classWord = (target: AdminClassTarget) =>
  target === 'nursery' ? 'Nursery' : `Class ${target}`;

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

/** The plan or trial running right now, in the owner's words. */
const planLabel = (user: AdminUser) => {
  if (user.status === 'blocked') return 'Blocked by the owner';
  const trialUntil = user.trial?.endsAt ? Date.parse(user.trial.endsAt) : null;
  if (user.plan === 'lifetime') return 'Lifetime · no expiry';
  if (user.plan === 'family_annual') {
    const until = user.premiumUntil ?? (user.expiresAt ? Date.parse(user.expiresAt) : null);
    return `Family Pass · ${daysLabel(until)}`;
  }
  if (user.plan === 'single_annual') {
    const parts = [
      ...(user.unlockedClasses ?? []).map((grade) => `Class ${grade}`),
      ...(user.nursery ? ['Nursery'] : []),
    ];
    const until = user.expiresAt ? Date.parse(user.expiresAt) : null;
    return `Single Pass · ${parts.join(' + ') || 'no class'} · ${daysLabel(until)}`;
  }
  if (user.plan === 'trial') {
    return `3-day free trial · ${trialUntil ? daysLabel(trialUntil) : 'active'}`;
  }
  return user.trial ? 'Trial ended · locked' : 'Locked · no plan';
};

const accessLabel = (user: AdminUser) => {
  const classes = user.unlockedClasses ?? [];
  if (user.premium) {
    return user.fullAccessUntil
      ? `All classes + Nursery · ${daysLabel(user.fullAccessUntil)} · until ${formatDate(user.fullAccessUntil)}`
      : 'All classes + Nursery · active with no expiry';
  }
  if (classes.length > 0 || user.nursery) {
    const rows = classes.map((grade) => {
      const until = user.classAccess[grade as Grade] ?? null;
      return `Class ${grade} · ${daysLabel(until)} · until ${formatDate(until)}`;
    });
    if (user.nursery) {
      const until = user.expiresAt ? Date.parse(user.expiresAt) : null;
      rows.push(`Nursery · ${daysLabel(until)} · until ${formatDate(until)}`);
    }
    return rows.join('  ·  ');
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

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [grantEmail, setGrantEmail] = useState('');
  const [grantClass, setGrantClass] = useState<AdminClassTarget | 'full'>('full');
  const [grantDays, setGrantDays] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pushMode, setPushMode] = useState<PushMode>('all');
  const [pushTitle, setPushTitle] = useState('');
  const [pushText, setPushText] = useState('');
  const [pushUrl, setPushUrl] = useState('/admin');
  const [pushWho, setPushWho] = useState('');
  const [pushDays, setPushDays] = useState('7');
  const [confirmAll, setConfirmAll] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const loadController = useRef<AbortController | null>(null);

  /** Restores whatever was typed before the app was closed. */
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(PUSH_DRAFT_KEY)
      .then((raw) => {
        if (!alive) return;
        const draft = readPushDraft(raw);
        if (!draft) return;
        setPushMode(draft.mode);
        setPushTitle(draft.title);
        setPushText(draft.text);
        setPushUrl(draft.url);
        setPushWho(draft.who);
        setPushDays(draft.days);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setDraftLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  /** Keeps the draft on the phone until it is sent; an empty composer has none. */
  useEffect(() => {
    if (!draftLoaded) return;
    const draft: PushDraft = {
      mode: pushMode,
      title: pushTitle,
      text: pushText,
      url: pushUrl,
      who: pushWho,
      days: pushDays,
    };
    const timer = setTimeout(() => {
      const write =
        draft.title.trim() || draft.text.trim()
          ? AsyncStorage.setItem(PUSH_DRAFT_KEY, JSON.stringify(draft))
          : AsyncStorage.removeItem(PUSH_DRAFT_KEY);
      write.catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [draftLoaded, pushMode, pushTitle, pushText, pushUrl, pushWho, pushDays]);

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
    if (!owner) return;
    let alive = true;
    const controller = new AbortController();
    loadController.current = controller;

    void (async () => {
      try {
        const list = sortUsers(await listUsers(controller.signal));
        if (!alive || controller.signal.aborted) return;
        setUsers(list);
        setError(null);
      } catch (loadError) {
        if (alive && !isRequestCancelled(loadError) && !controller.signal.aborted) {
          setError(requestErrorMessage(loadError, 'Could not load accounts.'));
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
    void load();
  };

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
        ? `Full access (every class + Nursery) granted to ${email} for one year.`
        : `${classWord(grantClass)} granted to ${email} for one year.`,
    );
  };

  /** Give one class for a year, including the answer to a pending request. */
  const onGrantClass = (item: AdminUser, grade: AdminClassTarget) => {
    const target = item.email ?? item.uid;
    const word = classWord(grade);
    if (item.premium) {
      setMessage(`${target} already has full access to every class.`);
      return;
    }
    const already =
      grade === 'nursery' ? item.nursery : (item.unlockedClasses ?? []).includes(grade);
    if (already) {
      setMessage(`${word} is already active for ${target}.`);
      return;
    }
    void run(
      `class:${target}:${grade}`,
      () => grantAccess(target, grade, 365),
      `${word} granted to ${target} for one year.`,
    );
  };

  /** Tap a class that is already open to take that one class away again. */
  const onRemoveClass = (item: AdminUser, grade: AdminClassTarget) => {
    const target = item.email ?? item.uid;
    void run(
      `remove:${target}:${grade}`,
      () => revokeAccess(target, grade),
      `${classWord(grade)} removed from ${target}. That class is locked again.`,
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
          `Request denied. ${target} stays locked until a plan is granted.`,
        );
      } else {
        setMessage(`${target} is already on the free plan.`);
      }
      return;
    }
    void run(
      `free:${target}`,
      () => revokeAccess(target),
      `${target} is locked again -- no plan on the account.`,
    );
  };

  /** Choice 3: change nothing at all. */
  const onLeaveAsIs = (item: AdminUser) => {
    setError(null);
    setMessage(`Left ${item.email ?? item.uid} as it is.`);
  };

  /** Admin button: prove FCM delivery on the phones registered for alerts. */
  const onTestPush = async () => {
    setBusy('test-push');
    setMessage(null);
    setError(null);
    try {
      const { sent, devices } = await sendTestPush();
      const phone = (count: number) => `${count} device${count === 1 ? '' : 's'}`;
      if (devices === 0) {
        setError(
          'No phone is registered yet. Open the app on the owner phone, allow notifications, then try again.',
        );
      } else if (sent === 0) {
        setError(
          `FCM delivered to none of ${phone(devices)}. Stale tokens were removed; reopen the app to register this phone.`,
        );
      } else {
        setMessage(`Test notification sent to ${sent} of ${phone(devices)}.`);
      }
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Could not send the test notification.',
      );
    } finally {
      setBusy(null);
    }
  };

  const pushTarget = (): PushTarget | null => {
    if (pushMode === 'all') return { mode: 'all' };
    if (pushMode === 'user') {
      const value = pushWho.trim();
      return value ? { mode: 'user', value } : null;
    }
    const days = Number(pushDays);
    return { mode: 'inactive', days: Number.isFinite(days) && days > 0 ? Math.round(days) : 7 };
  };

  /** Sends the composed notification and reports real delivery counts. */
  const sendPush = async () => {
    const title = pushTitle.trim();
    const text = pushText.trim();
    const target = pushTarget();
    if (!title || !text) {
      setConfirmAll(false);
      setError('Add a title and a message before sending.');
      setMessage(null);
      return;
    }
    if (!target) {
      setError('Enter the email, uid or device token to notify.');
      setMessage(null);
      return;
    }

    setBusy('push-send');
    setConfirmAll(false);
    setMessage(null);
    setError(null);
    try {
      const result = await sendPushNotification({
        title,
        body: text,
        url: pushUrl.trim() || '/admin',
        target,
      });
      const pruned = result.pruned
        ? ` ${result.pruned} invalid token${result.pruned === 1 ? '' : 's'} removed.`
        : '';

      if (result.sent > 0) {
        // The draft was consumed by the send, so tomorrow's message starts empty.
        setPushTitle('');
        setPushText('');
        void AsyncStorage.removeItem(PUSH_DRAFT_KEY).catch(() => {});
      }

      if (result.matchedDevices === 0) {
        setError(
          `No device matches that audience yet (${deviceWord(result.totalDevices)} registered).`,
        );
      } else if (result.sent === 0) {
        setError(`FCM delivered to none of ${deviceWord(result.matchedDevices)}.${pruned}`);
      } else if (result.failed > 0) {
        setMessage(
          `Notification sent to ${result.sent} of ${deviceWord(result.matchedDevices)}; ` +
            `${result.failed} failed.${pruned}`,
        );
      } else {
        setMessage(`Notification sent to ${deviceWord(result.sent)}.${pruned}`);
      }
    } catch (actionError) {
      setError(
        actionError instanceof Error
          ? actionError.message
          : 'Could not send the notification.',
      );
    } finally {
      setBusy(null);
    }
  };

  /** Broad sends ask for one confirmation before they leave the phone. */
  const onSendPush = () => {
    if (busy !== null) return;
    if (pushMode === 'all' && !confirmAll) {
      if (!pushTitle.trim() || !pushText.trim()) {
        setError('Add a title and a message before sending.');
        setMessage(null);
        return;
      }
      setError(null);
      setMessage(null);
      setConfirmAll(true);
      return;
    }
    void sendPush();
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
      <Text style={styles.sectionTitle}>Manage users</Text>
      <Text style={styles.sectionHint}>
        Every registered account with the plan or trial it is on. Grant, revoke or extend access
        below; Nursery is listed alongside Classes 1–5 everywhere.
      </Text>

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
          Unlock every class + Nursery (the Family Pass) or Nursery / one class, for a year. Leave
          days empty for the full 365 days.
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose Nursery"
            disabled={busy !== null}
            onPress={() => setGrantClass('nursery')}
            style={({ pressed }) => [
              styles.classChoice,
              grantClass === 'nursery' && styles.classChoiceActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.classChoiceText,
                grantClass === 'nursery' && styles.classChoiceTextActive,
              ]}
            >
              Nursery
            </Text>
          </Pressable>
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
              {grantClass === 'full' ? 'Grant full access' : `Grant ${classWord(grantClass)}`}
            </Text>
          )}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Test notifications</Text>
        <Text style={styles.cardSub}>
          Sends a real FCM alert to every phone registered for owner alerts. If nothing arrives,
          check that this phone allowed notifications and reopen the app to register it again.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send a test notification to registered owner devices"
          disabled={busy !== null}
          onPress={() => void onTestPush()}
          style={({ pressed }) => [styles.primary, (pressed || busy !== null) && styles.pressed]}
        >
          {busy === 'test-push' ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryText}>Send test notification</Text>
          )}
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Send a notification</Text>
        <Text style={styles.cardSub}>
          Compose an alert for every registered device, one account or device, or devices that
          have not opened the app for N days. It arrives on phones even when the app is closed.
          Your draft stays on this phone until you review and send it.
        </Text>

        <Text style={styles.label}>Audience</Text>
        <View style={styles.classChoices}>
          {PUSH_MODES.map(({ mode, label }) => (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityState={{ selected: pushMode === mode }}
              accessibilityLabel={`Audience: ${label}`}
              disabled={busy !== null}
              onPress={() => {
                setPushMode(mode);
                setConfirmAll(false);
              }}
              style={({ pressed }) => [
                styles.classChoice,
                pushMode === mode && styles.classChoiceActive,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[styles.classChoiceText, pushMode === mode && styles.classChoiceTextActive]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        {pushMode === 'user' ? (
          <>
            <Text style={styles.label}>Email, uid or device token</Text>
            <TextInput
              value={pushWho}
              onChangeText={setPushWho}
              style={styles.input}
              placeholder="parent@example.com"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
              autoCorrect={false}
              editable={busy === null}
            />
          </>
        ) : null}

        {pushMode === 'inactive' ? (
          <>
            <Text style={styles.label}>No app open for (days)</Text>
            <TextInput
              value={pushDays}
              onChangeText={setPushDays}
              style={styles.input}
              placeholder="7"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              editable={busy === null}
            />
          </>
        ) : null}

        <Text style={styles.label}>Title</Text>
        <TextInput
          value={pushTitle}
          onChangeText={setPushTitle}
          style={styles.input}
          placeholder="New tests are ready"
          placeholderTextColor={colors.muted}
          maxLength={120}
          editable={busy === null}
        />

        <Text style={styles.label}>Message</Text>
        <TextInput
          value={pushText}
          onChangeText={setPushText}
          style={[styles.input, styles.messageInput]}
          placeholder="Open Kalquira to try this week's practice papers."
          placeholderTextColor={colors.muted}
          maxLength={500}
          multiline
          textAlignVertical="top"
          editable={busy === null}
        />

        <Text style={styles.label}>Open on tap (optional)</Text>
        <TextInput
          value={pushUrl}
          onChangeText={setPushUrl}
          style={styles.input}
          placeholder="/admin"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          editable={busy === null}
        />

        {confirmAll ? (
          <View style={styles.confirmBox}>
            <Text style={styles.confirmTitle}>Send to every registered device?</Text>
            <Text style={styles.confirmText}>
              This cannot be undone. Everyone with the app registered receives “
              {pushTitle.trim()}”.
            </Text>
            <View style={styles.confirmRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cancel the broadcast"
                disabled={busy !== null}
                onPress={() => setConfirmAll(false)}
                style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Confirm sending to every device"
                disabled={busy !== null}
                onPress={() => void sendPush()}
                style={({ pressed }) => [styles.danger, pressed && styles.pressed]}
              >
                {busy === 'push-send' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryText}>Send to all devices</Text>
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send the notification"
            disabled={busy !== null}
            onPress={onSendPush}
            style={({ pressed }) => [styles.primary, (pressed || busy !== null) && styles.pressed]}
          >
            {busy === 'push-send' ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryText}>
                {pushMode === 'all' ? 'Review & send to all' : 'Send notification'}
              </Text>
            )}
          </Pressable>
        )}
      </View>

      {message ? <Text style={styles.ok}>{message}</Text> : null}
      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.error}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Try loading the accounts again"
            onPress={retryLoad}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Registered accounts</Text>
      <Text style={styles.sectionHint}>
        Tap Nursery or a class to give it for a year. Tap it again (✓) to take it back.{' '}
        Free plan (locked) removes every paid plan and the trial, and Leave as
        it is changes nothing.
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
      <TopBar title="Admin" subtitle="Owner access" accent={colors.primary} />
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
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel loading accounts"
                  onPress={cancelLoad}
                  style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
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
                  <Text style={styles.rowPlan} numberOfLines={1}>
                    {planLabel(item)}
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

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      item.premium
                        ? `Nursery is included in ${target}'s full pack`
                        : item.nursery
                          ? `Remove Nursery from ${target}`
                          : `Give ${target} Nursery for one year`
                    }
                    disabled={busy !== null || item.premium}
                    onPress={() =>
                      item.nursery
                        ? onRemoveClass(item, 'nursery')
                        : onGrantClass(item, 'nursery')
                    }
                    style={({ pressed }) => [
                      styles.chip,
                      (item.nursery || item.premium) && styles.chipActive,
                      (pressed || busy !== null) && styles.pressed,
                    ]}
                  >
                    {busy === `class:${target}:nursery` ||
                    busy === `remove:${target}:nursery` ? (
                      <ActivityIndicator color={item.nursery ? colors.bad : colors.good} />
                    ) : (
                      <Text
                        style={[
                          styles.chipText,
                          (item.nursery || item.premium) && styles.chipTextActive,
                        ]}
                      >
                        {`Nursery${item.nursery || item.premium ? ' ✓' : ''}`}
                      </Text>
                    )}
                  </Pressable>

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
                      accessibilityLabel={`Return ${target} to the free plan`}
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
                          Free plan (locked)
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
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  classChoiceText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.ink,
  },
  classChoiceTextActive: {
    color: colors.primary,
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
  messageInput: {
    minHeight: 96,
    paddingTop: 12,
  },
  confirmBox: {
    backgroundColor: colors.goldSoft,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.gold,
    padding: 14,
  },
  confirmTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.ink,
  },
  confirmText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.ink,
    opacity: 0.75,
    marginTop: 4,
    marginBottom: 12,
  },
  confirmRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancel: {
    flex: 1,
    backgroundColor: colors.bg,
    borderWidth: 1.5,
    borderColor: colors.line,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  danger: {
    flex: 1.4,
    backgroundColor: colors.bad,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  search: {
    marginBottom: 4,
  },
  primary: {
    backgroundColor: colors.primary,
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
  rowPlan: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primary,
    marginTop: 2,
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
    color: colors.primary,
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
  errorBox: {
    marginBottom: 10,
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
  empty: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
  },
});
