import { PAGE_FADE_DURATION_MS, usePageFade } from '../../../src/components/layout/PageMotion';
import { Stack } from 'expo-router';

export default function LegacyActivityLogLayout() {
  const animation = usePageFade();
  return (
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false, fullScreenGestureEnabled: false, animationDuration: PAGE_FADE_DURATION_MS, animation }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[entryId]" />
    </Stack>
  );
}
