import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAppJSONStorage } from './persistStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_FUELING_REMINDER_INTERVAL_MIN,
  type FuelingReminderIntervalMin,
} from '../constants/hydrationConfig';
import type { ExperienceMode } from '../utils/experienceMode';
import type { ActivityDetectionMode } from '../utils/activityDetection';
import type { AutoPauseMode } from '../utils/autoPause';
import { restoredAutoPauseMode } from '../utils/autoPauseSettings';
import type { TreadmillPhonePlacement } from '../utils/treadmillPlacement';

export type UnitSystem = 'imperial' | 'metric';
export type { ExperienceMode };
export type VoiceCueMode = 'silent' | 'minimal' | 'standard' | 'coach';
export type VoiceDistanceUpdateInterval = 'half' | 'one';
export type VoiceCuePreferences = {
  interval: boolean;
  pace: boolean;
  heartRate: boolean;
  runWalk: boolean;
  motivation: boolean;
  technique: boolean;
  fueling: boolean;
  hydration: boolean;
  navigation: boolean;
};

export type HealthWorkoutSyncMode = 'off' | 'review' | 'automatic';

export const DEFAULT_VOICE_CUE_PREFERENCES: VoiceCuePreferences = {
  interval: true,
  pace: true,
  heartRate: true,
  runWalk: true,
  motivation: true,
  technique: true,
  fueling: true,
  hydration: true,
  navigation: true,
};

type SettingsStore = {
  units: UnitSystem;
  experienceMode: ExperienceMode;
  fuelingReminderIntervalMin: FuelingReminderIntervalMin;
  voiceCueMode: VoiceCueMode;
  voiceCuePreferences: VoiceCuePreferences;
  voiceDistanceUpdateInterval: VoiceDistanceUpdateInterval;
  liveActivitiesEnabled: boolean;
  strengthRestTimerEnabled: boolean;
  workoutHapticsEnabled: boolean;
  dismissedTrialExpiry?: number;
  setStrengthRestTimerEnabled: (enabled: boolean) => void;
  setWorkoutHapticsEnabled: (enabled: boolean) => void;
  autoPauseMode: AutoPauseMode;
  announceAutoPause: boolean;
  announceAutoResume: boolean;
  activityDetectionMode: ActivityDetectionMode;
  treadmillPhonePlacementDefault: TreadmillPhonePlacement;
  healthWorkoutSyncMode: HealthWorkoutSyncMode;
  /** Show phone<->watch sync diagnostics on the run screen (off by default). */
  showWatchSyncDetails: boolean;
  setUnits: (units: UnitSystem) => void;
  setExperienceMode: (mode: ExperienceMode) => void;
  setFuelingReminderIntervalMin: (minutes: FuelingReminderIntervalMin) => void;
  setVoiceCueMode: (mode: VoiceCueMode) => void;
  setVoiceCuePreference: (cue: keyof VoiceCuePreferences, enabled: boolean) => void;
  setVoiceDistanceUpdateInterval: (interval: VoiceDistanceUpdateInterval) => void;
  setLiveActivitiesEnabled: (enabled: boolean) => void;
  setAutoPauseMode: (mode: AutoPauseMode) => void;
  setAnnounceAutoPause: (enabled: boolean) => void;
  setAnnounceAutoResume: (enabled: boolean) => void;
  setActivityDetectionMode: (mode: ActivityDetectionMode) => void;
  setTreadmillPhonePlacementDefault: (placement: TreadmillPhonePlacement) => void;
  setHealthWorkoutSyncMode: (mode: HealthWorkoutSyncMode) => void;
  setShowWatchSyncDetails: (enabled: boolean) => void;
};

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      units: 'imperial',
      experienceMode: 'balanced',
      fuelingReminderIntervalMin: DEFAULT_FUELING_REMINDER_INTERVAL_MIN,
      // Coach preserves the complete pre-Build-2 cue behavior. Athletes can
      // deliberately reduce it to Standard/Minimal/Silent.
      voiceCueMode: 'coach',
      voiceCuePreferences: DEFAULT_VOICE_CUE_PREFERENCES,
      voiceDistanceUpdateInterval: 'half',
      liveActivitiesEnabled: true,
      strengthRestTimerEnabled: true,
      workoutHapticsEnabled: true,
      setStrengthRestTimerEnabled: strengthRestTimerEnabled => set({ strengthRestTimerEnabled }),
      setWorkoutHapticsEnabled: workoutHapticsEnabled => set({ workoutHapticsEnabled }),
      autoPauseMode: 'running_and_cycling',
      announceAutoPause: true,
      announceAutoResume: true,
      activityDetectionMode: 'off',
      treadmillPhonePlacementDefault: 'on_body',
      healthWorkoutSyncMode: 'review',
      showWatchSyncDetails: false,
      setUnits: (units) => set({ units }),
      setExperienceMode: (experienceMode) => set({ experienceMode }),
      setFuelingReminderIntervalMin: (fuelingReminderIntervalMin) => set({ fuelingReminderIntervalMin }),
      setVoiceCueMode: (voiceCueMode) => set({ voiceCueMode }),
      setVoiceCuePreference: (cue, enabled) => set(state => ({
        voiceCuePreferences: { ...state.voiceCuePreferences, [cue]: enabled },
      })),
      setVoiceDistanceUpdateInterval: (voiceDistanceUpdateInterval) => set({ voiceDistanceUpdateInterval }),
      setLiveActivitiesEnabled: (liveActivitiesEnabled) => set({ liveActivitiesEnabled }),
      setAutoPauseMode: (autoPauseMode) => set({ autoPauseMode }),
      setAnnounceAutoPause: (announceAutoPause) => set({ announceAutoPause }),
      setAnnounceAutoResume: (announceAutoResume) => set({ announceAutoResume }),
      setActivityDetectionMode: (activityDetectionMode) => set({ activityDetectionMode }),
      setTreadmillPhonePlacementDefault: (treadmillPhonePlacementDefault) => set({ treadmillPhonePlacementDefault }),
      setHealthWorkoutSyncMode: (healthWorkoutSyncMode) => set({ healthWorkoutSyncMode }),
      setShowWatchSyncDetails: (showWatchSyncDetails) => set({ showWatchSyncDetails }),
    }),
    {
      name:    'settings-store',
      storage: createAppJSONStorage(),
      merge: (persisted, current) => {
        const saved = persisted as Partial<SettingsStore> | undefined;
        return {
          ...current,
          ...saved,
          experienceMode: saved?.experienceMode ?? 'balanced',
          fuelingReminderIntervalMin: saved?.fuelingReminderIntervalMin ?? DEFAULT_FUELING_REMINDER_INTERVAL_MIN,
          // Additive migration: old settings keep the complete pre-existing
          // cue behavior rather than silently losing uncategorized legacy
          // cues (which conservatively default to motivation).
          voiceCueMode: saved?.voiceCueMode ?? 'coach',
          voiceCuePreferences: {
            ...DEFAULT_VOICE_CUE_PREFERENCES,
            ...(saved?.voiceCuePreferences ?? {}),
          },
          voiceDistanceUpdateInterval: saved?.voiceDistanceUpdateInterval === 'one' ? 'one' : 'half',
          liveActivitiesEnabled: saved?.liveActivitiesEnabled ?? true,
          autoPauseMode: restoredAutoPauseMode(saved?.autoPauseMode, current.autoPauseMode),
          announceAutoPause: saved?.announceAutoPause ?? true,
          announceAutoResume: saved?.announceAutoResume ?? true,
          activityDetectionMode: saved?.activityDetectionMode ?? 'off',
          treadmillPhonePlacementDefault: saved?.treadmillPhonePlacementDefault ?? 'on_body',
          healthWorkoutSyncMode: saved?.healthWorkoutSyncMode ?? 'review',
          showWatchSyncDetails: saved?.showWatchSyncDetails ?? false,
        };
      },
    },
  ),
);
