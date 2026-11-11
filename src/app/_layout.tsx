import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MaintenanceScreen } from '@/components/MaintenanceScreen';
import { isOwnerEmail } from '@/config/owner';
import { AuthProvider, useAuth } from '@/lib/auth';
import { EntitlementProvider } from '@/lib/entitlement';
import { MaintenanceProvider, useMaintenance } from '@/lib/maintenance';
import { ProgressProvider } from '@/lib/progress';
import { registerOwnerPush } from '@/lib/push';
import { colors } from '@/theme';

/** Registers the owner's phone for request alerts (native builds only). */
function OwnerPushRegistrar() {
  const { user } = useAuth();

  useEffect(() => {
    void registerOwnerPush();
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

function Splash() {
  return (
    <View style={styles.splash}>
      <Text style={styles.splashLogo}>🚀</Text>
      <Text style={styles.splashTitle}>kalquira</Text>
      <ActivityIndicator color={colors.ink} style={styles.splashSpinner} />
    </View>
  );
}

function RootNavigator() {
  const { user, initializing, signOut } = useAuth();
  const { enabled: maintenanceMode, message, checking, refresh } = useMaintenance();
  useOwnerNotificationTaps();

  if (initializing) return <Splash />;

  // The kill switch replaces the navigator itself, so no screen or game can be
  // opened by a normal account. The owner's address always passes through, and
  // the login screen stays reachable while signed out so the owner can sign in
  // (a non-owner who signs in is blocked before any screen appears).
  if (maintenanceMode && user && !isOwnerEmail(user.email)) {
    return (
      <MaintenanceScreen
        message={message}
        checking={checking}
        onRetry={() => void refresh()}
        onSignOut={() => void signOut()}
      />
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Protected guard={Boolean(user)}>
          <Stack.Screen name="index" />
          <Stack.Screen name="class/[grade]" />
          <Stack.Screen name="tests/[grade]" />
          <Stack.Screen name="test/[id]" />
          <Stack.Screen name="quiz/[grade]/[activity]" />
          <Stack.Screen name="match/[grade]" />
          <Stack.Screen name="picture-match/[grade]" />
          <Stack.Screen name="paywall" />
          <Stack.Screen name="access" />
          <Stack.Screen name="requests" />
          <Stack.Screen name="admin" />
          <Stack.Screen name="tracing" />
        </Stack.Protected>

        <Stack.Protected guard={!user}>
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
        <MaintenanceProvider>
          <EntitlementProvider>
            <ProgressProvider>
              <OwnerPushRegistrar />
              <RootNavigator />
            </ProgressProvider>
          </EntitlementProvider>
        </MaintenanceProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  splashLogo: {
    fontSize: 58,
  },
  splashTitle: {
    fontSize: 30,
    fontWeight: '900',
    color: colors.ink,
    marginTop: 6,
  },
  splashSpinner: {
    marginTop: 18,
  },
});
