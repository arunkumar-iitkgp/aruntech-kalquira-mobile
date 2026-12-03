import { Stack, useRouter, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { MaintenanceGate } from '@/components/MaintenanceGate';
import { SplashAnimation } from '@/components/SplashAnimation';
import { WidgetSync } from '@/components/WidgetSync';
import { AuthProvider, useAuth } from '@/lib/auth';
import { BillingProvider } from '@/lib/billing';
import { ChildrenProvider } from '@/lib/children';
import { syncConsent } from '@/lib/consent';
import { EntitlementProvider } from '@/lib/entitlement';
import { initMonitoring, setReportingEnabled } from '@/lib/monitoring';
import { ProgressProvider } from '@/lib/progress';
import {
  listenForForegroundPush,
  listenForPushTokenRefresh,
  refreshPush,
  registerPush,
} from '@/lib/push';
import { colors } from '@/theme';

/**
 * Expo Router renders this when a route throws during render. Keeping the
 * export in the root layout covers the signed-in and signed-out trees alike.
 */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <AppErrorBoundary {...props} />;
}

/**
 * Install crash reporting only once an account is signed in. Nothing is sent
 * from a device before the parent has seen the notice and signed in, which is
 * what a child-directed app (DPDP / Families Policy) requires.
 */
function MonitoringGate() {
  const { user } = useAuth();

  useEffect(() => {
    // Install the global handlers on the first render so an early crash is
    // logged, but only transmit after sign-in (the DPDP consent gate).
    initMonitoring();
    setReportingEnabled(Boolean(user));
  }, [user]);

  return null;
}

/**
 * Sends the parent's local consent receipt once per notice version (DPDP
 * Section 6). The gate itself already ran on the sign-in screen; this only
 * makes the acceptance verifiable on the server. It carries no child data.
 */
function ConsentRegistrar() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (uid) void syncConsent(uid);
  }, [uid]);

  return null;
}

/**
 * Registers this phone for owner-sent notifications (native builds only), keeps
 * the token current when FCM rotates it, and refreshes the last-opened time
 * when the user returns to the app.
 */
function PushRegistrar() {
  const { user } = useAuth();

  useEffect(() => {
    void registerPush();

    const stopTokenRefresh = listenForPushTokenRefresh();
    const stopForeground = listenForForegroundPush();
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') void refreshPush();
    });

    return () => {
      stopTokenRefresh();
      stopForeground();
      appState.remove();
    };
  }, [user]);

  return null;
}

let lastHandledResponse: string | null = null;

/** Opens Manage users when the owner taps a request notification. */
function useOwnerNotificationTaps() {
  const router = useRouter();
  const { user } = useAuth();

  useEffect(() => {
    if (Platform.OS === 'web' || !user) return;

    const open = (response: Notifications.NotificationResponse) => {
      const url = response.notification.request.content.data?.url;
      if (url === '/requests') router.push('/requests');
      else if (url === '/admin') router.push('/admin');
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(open);

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const id = response.notification.request.identifier;
      if (lastHandledResponse === id) return;
      lastHandledResponse = id;
      open(response);
      void Notifications.clearLastNotificationResponseAsync();
    });

    return () => subscription.remove();
  }, [router, user]);
}

function RootNavigator() {
  const { user, initializing } = useAuth();
  useOwnerNotificationTaps();

  // Paint the interface on the first frame. Until Firebase reports the cached
  // session the signed-in tree stays mounted (that is the common case), and a
  // signed-out launch simply swaps to the login screen once the check lands.
  // Children, stars and purchases keep loading in the background meanwhile.
  const showApp = Boolean(user) || initializing;

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Protected guard={showApp}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="children" />
          <Stack.Screen name="class/[grade]" />
          <Stack.Screen name="tests/[grade]" />
          <Stack.Screen name="test/[id]" />
          <Stack.Screen name="quiz/[grade]/[activity]" />
          <Stack.Screen name="match/[grade]" />
          <Stack.Screen name="picture-match/[grade]" />
          <Stack.Screen name="sides-corners/[grade]" />
          <Stack.Screen name="shape-picker/[grade]" />
          <Stack.Screen name="paywall" />
          <Stack.Screen name="access" />
          <Stack.Screen name="requests" />
          <Stack.Screen name="admin" />
          <Stack.Screen name="tracing" />
          <Stack.Screen name="nursery-match" />
        </Stack.Protected>

        <Stack.Protected guard={!showApp}>
          <Stack.Screen name="login" />
        </Stack.Protected>

        {/* Legal pages are readable signed in or out: parents must be able to
            read them before creating an account, and no child data is involved. */}
        <Stack.Screen name="privacy" />
        <Stack.Screen name="terms" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        {/* Above every data provider: a maintenance window unmounts them, so
            no background polling or retry keeps hitting a closed Worker. The
            signed-in owner is let through by email and verifies patches via
            the allowlisted admin routes. */}
        <MaintenanceGate>
          <EntitlementProvider>
            <BillingProvider>
              <ChildrenProvider>
                <ProgressProvider>
                  <MonitoringGate />
                  <ConsentRegistrar />
                  <PushRegistrar />
                  <WidgetSync />
                  <RootNavigator />
                </ProgressProvider>
              </ChildrenProvider>
            </BillingProvider>
          </EntitlementProvider>
        </MaintenanceGate>
      </AuthProvider>
      {/* Cold-launch branding: flies the owl in beside the wordmark, then fades
          away to reveal this tree. Decorative only, so it ignores touches. */}
      <SplashAnimation />
    </SafeAreaProvider>
  );
}
