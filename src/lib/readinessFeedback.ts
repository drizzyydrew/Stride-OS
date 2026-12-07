import { requireOptionalNativeModule } from 'expo-modules-core';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { useSettingsStore } from '../store/settingsStore';

const nativeAudio = Platform.OS === 'ios'
  ? requireOptionalNativeModule<{ playReadinessDetent?: () => Promise<void> }>('StrideLiveActivity')
  : null;

export function readinessFeedback(detent = false) {
  if (Platform.OS === 'web') return;
  if (useSettingsStore.getState().workoutHapticsEnabled) {
    const haptic = detent ? Haptics.selectionAsync() : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void haptic.catch(() => undefined);
  }
  if (detent) void nativeAudio?.playReadinessDetent?.().catch(() => undefined);
}
