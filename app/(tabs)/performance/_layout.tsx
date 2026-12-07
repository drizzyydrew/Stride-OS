import { Stack } from 'expo-router';

import { PAGE_FADE_DURATION_MS, usePageFade } from '../../../src/components/layout/PageMotion';

export default function PerformanceLayout() {
  const animation = usePageFade();
  return (
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false, animation, animationDuration: PAGE_FADE_DURATION_MS }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="forecast-report" />
    </Stack>
  );
}
