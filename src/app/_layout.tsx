import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/lib/auth';
import { BillingProvider } from '@/lib/billing';
import { ChildrenProvider } from '@/lib/children';
import { EntitlementProvider } from '@/lib/entitlement';
import { initMonitoring } from '@/lib/monitoring';
import { ProgressProvider } from '@/lib/progress';
import {
  listenForForegroundPush,
  listenForOwnerPushTokenRefresh,
  refreshOwnerPush,
  registerOwnerPush,
} from '@/lib/push';
import { colors } from '@/theme';

// Install the global error and rejection handlers before the first render.
initMonitoring();

/**
 * Registers the owner's phone for request alerts (native builds only), keeps the
 * token current when FCM rotates it, and re-checks permission when the owner
 * returns from the system settings.
 */
function OwnerPushRegistrar() {
  const { user } = useAuth();

  useEffect(() => {
    void registerOwnerPush();

    const stopTokenRefresh = listenForOwnerPushTokenRefresh();
    const stopForeground = listenForForegroundPush();
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') void refreshOwnerPush();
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
        </Stack.Protected>

        <Stack.Protected guard={!showApp}>
          <Stack.Screen name="login" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <EntitlementProvider>
          <BillingProvider>
            <ChildrenProvider>
              <ProgressProvider>
                <OwnerPushRegistrar />
                <RootNavigator />
              </ProgressProvider>
            </ChildrenProvider>
          </BillingProvider>
        </EntitlementProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
