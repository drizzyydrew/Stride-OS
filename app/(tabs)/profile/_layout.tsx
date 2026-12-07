import { PAGE_FADE_DURATION_MS, usePageFade } from '../../../src/components/layout/PageMotion';
import { Stack } from 'expo-router';

export default function ProfileLayout() {
  const animation = usePageFade();
  return (
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false, fullScreenGestureEnabled: false, animationDuration: PAGE_FADE_DURATION_MS, animation }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="availability" />
      <Stack.Screen name="calibration" />
      <Stack.Screen name="measurements" />
      <Stack.Screen name="progress" />
    </Stack>
  );
}
