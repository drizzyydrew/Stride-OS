import { PAGE_FADE_DURATION_MS, RouteHapticFeedback, usePageFade } from '../src/components/layout/PageMotion';
import { useFonts } from 'expo-font';
import { CormorantGaramond_700Bold } from '@expo-google-fonts/cormorant-garamond';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans';
import { Stack } from 'expo-router';
import { ThemeProvider as NavigationThemeProvider } from 'expo-router/react-navigation';
import { router, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import 'react-native-reanimated';

import { useOnboardingStore } from '../src/store/onboardingStore';
import { useAuthStore }       from '../src/store/authStore';
import { useThemeStore }      from '../src/store/themeStore';
import { rememberAuthCallbackUrl } from '../src/lib/authRedirect';
import { ToastProvider } from '../src/components/ui/Toast';
import { ThemeProvider as StrideThemeProvider } from '../src/theme/ThemeProvider';
import { getNavigationTheme } from '../src/theme/theme';
import { useIntegrationsStore } from '../src/store/integrationsStore';
import { useReadinessStore } from '../src/store/readinessStore';
import { FeatureTourProvider } from '../src/components/featureTour/FeatureTourProvider';
import AchievementAwardReconciler from '../src/components/achievements/AchievementAwardReconciler';
import AchievementUnlockModal from '../src/components/achievements/AchievementUnlockModal';
import WatchWorkoutBridge from '../src/components/watch/WatchWorkoutBridge';
import RunTelemetryBridge from '../src/components/watch/RunTelemetryBridge';
import KeyboardDismiss from '../src/components/layout/KeyboardDismiss';
import StrengthRestFeedback from '../src/components/strength/StrengthRestFeedback';
import RunCompletionRecovery from '../src/components/watch/RunCompletionRecovery';
import CloudBackupBridge from '../src/components/sync/CloudBackupBridge';
import HealthActivityWriter from '../src/components/sync/HealthActivityWriter';
import RaceCalibrationReconciler from '../src/components/sync/RaceCalibrationReconciler';
import ObservabilityBridge from '../src/components/sync/ObservabilityBridge';
import ActiveLocationTrackingReconciler from '../src/components/activity/ActiveLocationTrackingReconciler';
import RecoveredActivityPrompt from '../src/components/activity/RecoveredActivityPrompt';
import {
  clearTrainingNotifications,
  getNotificationAccessStatus,
  scheduleTrainingNotifications,
} from '../src/lib/notifications';
import LiveActivityCommandReconciler from '../src/components/liveActivity/LiveActivityCommandReconciler';
import { FixedNavigationBanner, NavigationEscapeProvider } from '../src/components/layout/NavigationEscape';
import AccountCleanupGate from '../src/components/settings/AccountCleanupGate';

// Register GPS background task at module level (required by expo-task-manager)
import '../src/lib/gpsTracking';
// Register the outdoor-activity (walk/hike/outdoor-cycle) background location
// task at launch too — not just the run task — so iOS can find its handler when
// it relaunches the app in the background to deliver locations. Defining it only
// when the activity screen mounts drops background GPS on a cold relaunch.
import '../src/lib/activityGpsTracking';
import '../src/lib/notifications';

export {
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ duration: 220, fade: true });

export default function RootLayout() {
  return <AccountCleanupGate><AppRootContent /></AccountCleanupGate>;
}

function AppRootContent() {
  const animation = usePageFade();
  const initialize = useAuthStore(s => s.initialize);
  const canAccessLocalData = useAuthStore(s => s.canAccessLocalData);
  const mode = useThemeStore(s => s.mode);
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
    CormorantGaramond_700Bold,
    DMSans_400Regular,
  });

  useEffect(() => { if (error) console.warn('[fonts]', error); }, [error]);
  useEffect(() => {
    if (loaded || error) {
      SplashScreen.hideAsync();
      initialize();
    }
    return undefined;
  }, [loaded, error, initialize]);

  // Expo Router delivers auth links to auth/callback. That screen owns the
  // exchange and recovery navigation, including cold-launch URL fragments.
  useEffect(() => {
    // Capture transport only; never exchange credentials or navigate here.
    const sub = Linking.addEventListener('url', ({ url }) => rememberAuthCallbackUrl(url));
    void Linking.getInitialURL().then(url => { if (url) rememberAuthCallbackUrl(url, true); }).catch(() => undefined);
    return () => sub.remove();
  }, []);

  // Build 37 migration runs at app startup rather than waiting for Settings to
  // mount. This preserves the legacy 5:00 AM preference, removes the legacy
  // identifier, and reschedules only when notification access already exists
  // (startup never triggers a surprise permission prompt).
  useEffect(() => {
    let cancelled = false;
    const waitForHydration = (store: typeof useIntegrationsStore | typeof useReadinessStore) => {
      if (store.persist.hasHydrated()) return Promise.resolve();
      return new Promise<void>(resolve => {
        const unsubscribe = store.persist.onFinishHydration(() => {
          unsubscribe();
          resolve();
        });
      });
    };

    async function migrateMorningReminder() {
      await Promise.all([
        waitForHydration(useIntegrationsStore),
        waitForHydration(useReadinessStore),
      ]);
      if (cancelled) return;
      const before = useIntegrationsStore.getState();
      if (before.morningReminderMigratedV37) return;
      before.migrateMorningReminderV37(useReadinessStore.getState().reminderEnabled);
      const prefs = useIntegrationsStore.getState();
      if (prefs.notificationsEnabled && await getNotificationAccessStatus()) {
        await scheduleTrainingNotifications({
          enabled: prefs.notificationsEnabled,
          time: prefs.notificationTime,
          workout: prefs.workoutNotifications,
          readiness: prefs.readinessNotifications,
          readinessSchedule: prefs.readinessNotificationSchedule,
          readinessDays: prefs.readinessNotificationDays,
        });
      } else {
        await clearTrainingNotifications();
      }
    }

    void migrateMorningReminder().catch(error => console.warn('[morning-reminder-migration]', error));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;

    function redirect(notification: Notifications.Notification) {
      const url = notification.request.content.data?.url;
      if (typeof url === 'string') router.push(url as never);
    }

    Notifications.getLastNotificationResponseAsync().then(response => {
      if (response?.notification) redirect(response.notification);
    });

    const sub = Notifications.addNotificationResponseReceivedListener(response => {
      redirect(response.notification);
    });
    return () => sub.remove();
  }, []);

  if (!loaded && !error) return null;
  return (
    <StrideThemeProvider>
      <KeyboardDismiss>
      <ObservabilityBridge />
      <NavigationThemeProvider value={getNavigationTheme(mode)}>
        <ToastProvider>
          <FeatureTourProvider>
      <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
      <NavigationEscapeProvider>
      <Stack screenOptions={{ gestureEnabled: false, fullScreenGestureEnabled: false, animationDuration: PAGE_FADE_DURATION_MS, animation, header: () => <FixedNavigationBanner /> }}>
        <Stack.Protected guard={canAccessLocalData}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="modal"      options={{ presentation: 'modal' }} />
        </Stack.Protected>
        <Stack.Screen name="auth" />
      </Stack>
      </NavigationEscapeProvider>
      {canAccessLocalData ? <>
      <LiveActivityCommandReconciler />
      <ActiveLocationTrackingReconciler />
      <WatchWorkoutBridge />
      <RunTelemetryBridge />
      <StrengthRestFeedback />
      <RunCompletionRecovery />
      <RecoveredActivityPrompt />
      <CloudBackupBridge />
      <HealthActivityWriter />
      <RaceCalibrationReconciler />
      <AchievementAwardReconciler />
      <AchievementUnlockModal />
      </> : null}
      <RouteHapticFeedback />
      <NavigationGate />
          </FeatureTourProvider>
        </ToastProvider>
      </NavigationThemeProvider>
      </KeyboardDismiss>
    </StrideThemeProvider>
  );
}

// Handles auth → onboarding → tabs routing in one place.
// Must be a child of the Stack so router and segments are available.
function NavigationGate() {
  const canAccessLocalData = useAuthStore(s => s.canAccessLocalData);
  const loading           = useAuthStore(s => s.loading);
  const onboardingComplete = useOnboardingStore(s => s.onboardingComplete);
  const celebrating = useOnboardingStore(s => s.celebrating);
  const segments           = useSegments();

  useEffect(() => {
    if (loading) return;

    const path         = segments.join('/');
    const inAuth       = path.includes('auth');
    const inOnboarding = path.includes('onboarding');
    // A restored session is expected during recovery. Do not let ordinary
    // onboarding/dashboard redirects unmount the one-use link or password form.
    if (path === 'auth/callback' || path === 'auth/new-password') return;

    if (!canAccessLocalData) {
      if (!inAuth) router.replace('/auth/sign-in' as never);
    } else if (!onboardingComplete) {
      if (!inOnboarding) router.replace('/onboarding' as never);
    } else if (inAuth || (inOnboarding && !celebrating)) {
      router.replace('/(tabs)/dashboard');
    }
  }, [canAccessLocalData, loading, onboardingComplete, celebrating, segments]);

  return null;
}
