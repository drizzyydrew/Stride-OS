import { PAGE_FADE_DURATION_MS, usePageFade } from '../../../src/components/layout/PageMotion';
import { Stack } from 'expo-router';

export default function ActivityLayout() {
  const animation = usePageFade();
  return (
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false, fullScreenGestureEnabled: false, animationDuration: PAGE_FADE_DURATION_MS, animation }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[activityId]" />
      <Stack.Screen name="manual" />
      <Stack.Screen name="compare" />
      <Stack.Screen name="plans" />
      <Stack.Screen name="preferences" />
      <Stack.Screen name="start" />
      <Stack.Screen name="indoor-ride" />
    </Stack>
  );
}
