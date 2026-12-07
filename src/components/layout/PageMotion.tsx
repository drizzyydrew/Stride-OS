import { usePathname } from 'expo-router';
import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSettingsStore } from '../../store/settingsStore';

export const PAGE_FADE_DURATION_MS = 180;

export function usePageFade(): 'fade' | 'none' {
  return useReducedMotion() ? 'none' : 'fade';
}

export function playNavigationHaptic() {
  if (Platform.OS === 'web' || !useSettingsStore.getState().workoutHapticsEnabled) return;
  void impactAsync(ImpactFeedbackStyle.Light).catch(() => undefined);
}

/** Compare screen paths so tab changes and back navigation use the same feedback. */
export function RouteHapticFeedback() {
  const path = usePathname();
  const previous = useRef(path);
  useEffect(() => {
    if (previous.current === path) return;
    previous.current = path;
    playNavigationHaptic();
  }, [path]);
  return null;
}
