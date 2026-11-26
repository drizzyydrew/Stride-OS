import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LocationObject } from 'expo-location';
import { MAX_TRACKING_ACCURACY_METERS } from '../utils/activityTracking';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { getAppStorage } from './persistStorage';
import { ownerLeaseIsCurrent, type OwnerLease } from '../lib/localDataOwner';

import type { ActivitySubtype, ActivityType, CadenceSample, HeartRateSample, PowerSample, RunWalkInterval, WatchRecordingEvidence } from '../types/activity';
import { TRACKED_ACTIVITIES, type TrackedActivityType } from '../utils/outdoorSports';
import { appendTelemetrySamples, selectLiveTelemetry } from '../utils/outdoorTelemetry';
import {
  appendTrackingPoint,
  evaluateRunWalkCue,
  type TrackingAggregate,
} from '../utils/activityTracking';
import { elapsedSecondsExcludingPause } from '../utils/activeTime';
import { buildWorkoutInstanceId, synthesizeWorkoutInstanceId } from '../utils/workoutInstance';
import { enqueueVoiceCue } from '../lib/voiceCue';
import { initialAutoPauseState, reconcileAutoPauseMode, reduceAutoPause, type AutoPauseActivity, type AutoPauseState } from '../utils/autoPause';
import { useSettingsStore } from './settingsStore';

export type ActiveOutdoorType = TrackedActivityType;

const EMPTY_AGGREGATE: TrackingAggregate = {
  points: [],
  distanceMeters: 0,
  elevationGainMeters: 0,
  elevationLossMeters: 0,
  currentMetersPerSecond: 0,
  averageMetersPerSecond: 0,
  maximumMetersPerSecond: 0,
};

let activeWrites: Promise<unknown> = Promise.resolve();
function serializeActiveWrite<T>(operation: () => T | Promise<T>): Promise<T> {
  const write = activeWrites.then(operation);
  activeWrites = write.catch(() => undefined);
  return write;
}

const activeRecordingStorage = createJSONStorage<ActiveActivityStore>(() => ({
  getItem: (key: string) => getAppStorage().getItem(key),
  setItem: (key: string, value: string) => serializeActiveWrite(() => getAppStorage().setItem(key, value)),
  removeItem: (key: string) => serializeActiveWrite(() => getAppStorage().removeItem(key)),
}));

/** Shares ordering with every normal active-store write; reads state inside the queue. */
export function awaitActiveActivityPersistence(lease: OwnerLease): Promise<void> {
  return serializeActiveWrite(async () => {
    if (!ownerLeaseIsCurrent(lease)) throw new Error('Account changed before recording cleanup persistence');
    await getAppStorage().setItem('active-activity-store', JSON.stringify({ state: useActiveActivityStore.getState(), version: 1 }));
    if (!ownerLeaseIsCurrent(lease)) throw new Error('Account changed during recording cleanup persistence');
  });
}

export type ActiveActivityStore = {
  watchRecording?: WatchRecordingEvidence;
  activityId: string | null;
  activityType: ActiveOutdoorType;
  subtype: ActivitySubtype;
  name: string;
  scheduledSessionId: string | null;
  associatedTrainingBlockId: string | null;
  associatedGoalId: string | null;
  isActive: boolean;
  isPaused: boolean;
  startedAt: number | null;
  pausedAt: number | null;
  pausedDurationMs: number;
  aggregate: TrackingAggregate;
  rawHeartRateSamples: HeartRateSample[];
  cadenceSamples: CadenceSample[];
  powerSamples: PowerSample[];
  lastHeartRateSample: HeartRateSample | null;
  lastCadenceSample: CadenceSample | null;
  lastPowerSample: PowerSample | null;
  recordingPauses: { startTime: number; endTime: number }[];
  appendTelemetry: (workoutInstanceId: string, samples: {
    rawHeartRateSamples?: HeartRateSample[];
    cadenceSamples?: CadenceSample[];
    powerSamples?: PowerSample[];
  }) => void;
  /** Timestamp of the last fix that passed the accuracy filter (drives the weak-GPS indicator). */
  lastGoodFixAt: number | null;
  runWalkIntervals: RunWalkInterval[];
  paceCoachingEnabled: boolean;
  heartRateCoachingEnabled: boolean;
  intervalPromptsEnabled: boolean;
  hydrationPromptsEnabled: boolean;
  fuelPromptsEnabled: boolean;
  navigationPromptsEnabled: boolean;
  routeId: string | null;
  navigationMode: 'off' | 'walking' | 'cycling';
  nextInstruction: string | null;
  lastRunWalkCueElapsedSeconds: number;
  tickRunWalkCue: (elapsedSeconds: number) => void;
  completionRequestedAt: number | null;
  // Live workout instance identity — see src/utils/workoutInstance.ts.
  workoutInstanceId: string | null;
  autoPauseState: AutoPauseState | null;
  syncAutoPauseMode: () => void;
  start: (input: {
    activityType: ActiveOutdoorType;
    subtype?: ActivitySubtype;
    name?: string;
    runWalkIntervals?: RunWalkInterval[];
    routeId?: string;
    navigationMode?: 'off' | 'walking' | 'cycling';
    scheduledSessionId?: string;
    associatedTrainingBlockId?: string;
    associatedGoalId?: string;
    workoutInstanceId?: string;
  }) => void;
  pause: (source?: 'manual' | 'auto') => void;
  resume: (source?: 'manual' | 'auto') => void;
  addLocation: (location: LocationObject, activeSeconds: number) => void;
  setNextInstruction: (instruction: string | null) => void;
  setPaceCoachingEnabled: (enabled: boolean) => void;
  setHeartRateCoachingEnabled: (enabled: boolean) => void;
  setIntervalPromptsEnabled: (enabled: boolean) => void;
  setHydrationPromptsEnabled: (enabled: boolean) => void;
  setFuelPromptsEnabled: (enabled: boolean) => void;
  setNavigationPromptsEnabled: (enabled: boolean) => void;
  requestCompletion: () => void;
  clearCompletionRequest: () => void;
  prepareEnd: (workoutInstanceId: string, endedAt: number) => void;
  finish: () => void;
  discard: () => void;
};

export function activeOutdoorElapsedSeconds(
  state: Pick<ActiveActivityStore, 'startedAt' | 'isPaused' | 'pausedAt' | 'pausedDurationMs'>,
  now = Date.now(),
): number {
  return elapsedSecondsExcludingPause(state, now);
}

function labelFor(type: ActiveOutdoorType): string {
  return TRACKED_ACTIVITIES[type].label;
}

function gpsAutoPauseActivity(state: Pick<ActiveActivityStore, 'activityType' | 'subtype'>): AutoPauseActivity | null {
  if (state.subtype === 'indoor' || state.subtype === 'treadmill' || state.subtype === 'stationary') return null;
  return state.activityType === 'running' || state.activityType === 'cycling' ? state.activityType : null;
}

export const useActiveActivityStore = create<ActiveActivityStore>()(
  persist(
    (set, get) => ({
      activityId: null,
      activityType: 'walking',
      subtype: 'outdoor',
      name: 'Walk',
      scheduledSessionId: null,
      associatedTrainingBlockId: null,
      associatedGoalId: null,
      isActive: false,
      isPaused: false,
      startedAt: null,
      pausedAt: null,
      pausedDurationMs: 0,
      aggregate: EMPTY_AGGREGATE,
      rawHeartRateSamples: [],
      cadenceSamples: [],
      powerSamples: [],
      lastHeartRateSample: null, lastCadenceSample: null, lastPowerSample: null,
      recordingPauses: [],
      lastGoodFixAt: null,
      runWalkIntervals: [],
      paceCoachingEnabled: true,
      heartRateCoachingEnabled: true,
      intervalPromptsEnabled: true,
      hydrationPromptsEnabled: true,
      fuelPromptsEnabled: true,
      navigationPromptsEnabled: true,
      routeId: null,
      navigationMode: 'off',
      nextInstruction: null,
      lastRunWalkCueElapsedSeconds: 0,
      completionRequestedAt: null,
      workoutInstanceId: null,
      autoPauseState: null,

      start: input => {
        const now = Date.now();
        const autoPauseActivity = gpsAutoPauseActivity({ activityType: input.activityType, subtype: input.subtype ?? 'outdoor' });
        set({
          activityId: `active_${now}`,
          activityType: input.activityType,
          subtype: input.activityType === 'other' ? 'general' : input.subtype ?? 'outdoor',
          name: input.name ?? labelFor(input.activityType),
          scheduledSessionId: input.scheduledSessionId ?? null,
          associatedTrainingBlockId: input.associatedTrainingBlockId ?? null,
          associatedGoalId: input.associatedGoalId ?? null,
          isActive: true,
          isPaused: false,
          startedAt: now,
          pausedAt: null,
          pausedDurationMs: 0,
          aggregate: EMPTY_AGGREGATE,
          watchRecording: undefined,
          rawHeartRateSamples: [],
          cadenceSamples: [],
          powerSamples: [],
          lastHeartRateSample: null, lastCadenceSample: null, lastPowerSample: null,
          recordingPauses: [],
      lastGoodFixAt: null,
          runWalkIntervals: input.activityType === 'other' ? [] : input.runWalkIntervals ?? [],
          routeId: input.activityType === 'other' ? null : input.routeId ?? null,
          navigationMode: input.activityType === 'other' ? 'off' : input.navigationMode ?? 'off',
          nextInstruction: null,
          lastRunWalkCueElapsedSeconds: 0,
          completionRequestedAt: null,
          workoutInstanceId: input.workoutInstanceId ?? buildWorkoutInstanceId(input.scheduledSessionId ?? null, now),
          autoPauseState: autoPauseActivity
            ? initialAutoPauseState(autoPauseActivity, useSettingsStore.getState().autoPauseMode)
            : null,
        });
      },

      appendTelemetry: (workoutInstanceId, samples) => {
        const state = get();
        if (!state.isActive || state.isPaused || state.completionRequestedAt != null || state.workoutInstanceId !== workoutInstanceId || !state.startedAt) return;
        const next = appendTelemetrySamples(state, samples, state.startedAt, Date.now());
        const live = selectLiveTelemetry(next, state.startedAt, Date.now());
        set({ ...next, lastHeartRateSample: live.heartRateSample ?? null,
          lastCadenceSample: live.cadenceSample ?? null, lastPowerSample: live.powerSample ?? null });
      },

      pause: (source = 'manual') => {
        const state = get();
        if (!state.isActive || state.isPaused || state.completionRequestedAt != null) return;
        set({
          isPaused: true,
          pausedAt: Date.now(),
          autoPauseState: state.autoPauseState
            ? { ...state.autoPauseState, paused: true, manualPaused: source === 'manual' }
            : null,
        });
      },

      resume: (_source = 'manual') => {
        const state = get();
        if (!state.isActive || !state.isPaused || state.completionRequestedAt != null) return;
        set({
          isPaused: false,
          recordingPauses: state.pausedAt ? [...state.recordingPauses, { startTime: state.pausedAt, endTime: Date.now() }] : state.recordingPauses,
          pausedDurationMs: state.pausedDurationMs + (state.pausedAt ? Date.now() - state.pausedAt : 0),
          pausedAt: null,
          autoPauseState: state.autoPauseState
            ? { ...state.autoPauseState, paused: false, manualPaused: false }
            : null,
        });
      },

      syncAutoPauseMode: () => {
        if (!(useSettingsStore.persist?.hasHydrated?.() ?? true)) return;
        const state = get();
        const activity = gpsAutoPauseActivity(state);
        if (!state.isActive || !activity || state.completionRequestedAt != null) return;
        const mode = useSettingsStore.getState().autoPauseMode;
        const before = state.autoPauseState ?? {
          ...initialAutoPauseState(activity, mode), paused: state.isPaused, manualPaused: state.isPaused,
        };
        const next = reconcileAutoPauseMode(before, mode, state.isPaused);
        if (!state.autoPauseState || next !== before) set({ autoPauseState: next });
      },

      addLocation: (location, activeSeconds) => {
        get().syncAutoPauseMode();
        const state = get();
        if (!state.isActive || state.completionRequestedAt != null || state.activityType === 'other') return;
        const point = {
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          timestamp: location.timestamp,
          altitudeMeters: typeof location.coords.altitude === 'number' && Number.isFinite(location.coords.altitude)
            && typeof location.coords.altitudeAccuracy === 'number' && location.coords.altitudeAccuracy >= 0
            ? location.coords.altitude : undefined,
          accuracyMeters: location.coords.accuracy ?? undefined,
        };
        const resumedAt = state.recordingPauses.at(-1)?.endTime;
        if (!state.isPaused && resumedAt != null && point.timestamp < resumedAt) return;
        if ((point.accuracyMeters ?? 0) <= MAX_TRACKING_ACCURACY_METERS) {
          set({ lastGoodFixAt: point.timestamp });
        }
        if ((useSettingsStore.persist?.hasHydrated?.() ?? true) && gpsAutoPauseActivity(state) && state.autoPauseState) {
          const previous = state.aggregate.points.at(-1);
          if (previous && point.timestamp > previous.timestamp) {
            const deltaSeconds = Math.max(0, (point.timestamp - previous.timestamp) / 1000);
            const displacementMeters = distanceBetween(previous.latitude, previous.longitude, point.latitude, point.longitude);
            const gpsSpeedMps = typeof location.coords.speed === 'number' && location.coords.speed >= 0
              ? location.coords.speed
              : deltaSeconds > 0 ? displacementMeters / deltaSeconds : 0;
            const decision = reduceAutoPause(state.autoPauseState, {
              atMs: point.timestamp,
              speedMps: gpsSpeedMps,
              displacementMeters,
              horizontalAccuracyMeters: location.coords.accuracy,
              motion: 'unknown',
            });
            if (decision.action === 'auto_pause') {
              set({ isPaused: true, pausedAt: point.timestamp, autoPauseState: decision.state });
              if (useSettingsStore.getState().announceAutoPause) enqueueVoiceCue('Pausing workout.', 'interval');
              return;
            }
            if (state.isPaused) {
              if (decision.action === 'auto_resume') {
                const pausedFor = state.pausedAt ? point.timestamp - state.pausedAt : 0;
                set({
                  isPaused: false,
                  recordingPauses: state.pausedAt ? [...state.recordingPauses, { startTime: state.pausedAt, endTime: point.timestamp }] : state.recordingPauses,
                  pausedAt: null,
                  pausedDurationMs: state.pausedDurationMs + Math.max(0, pausedFor),
                  aggregate: { ...state.aggregate, points: [...state.aggregate.points, point] },
                  autoPauseState: decision.state,
                });
                if (useSettingsStore.getState().announceAutoResume) enqueueVoiceCue('Resuming workout.', 'interval');
              } else {
                set({ autoPauseState: decision.state });
              }
              return;
            }
            if (decision.state !== state.autoPauseState) {
              set({ autoPauseState: decision.state });
            }
          }
        }
        if (state.isPaused) return;
        const previousPoint = state.aggregate.points.at(-1);
        if (previousPoint && resumedAt != null && previousPoint.timestamp < resumedAt) {
          if ((point.accuracyMeters ?? 0) > MAX_TRACKING_ACCURACY_METERS) return;
          set({ aggregate: { ...state.aggregate, points: [...state.aggregate.points, point] } });
          return;
        }
        set({
          aggregate: appendTrackingPoint(state.aggregate, {
            latitude: point.latitude,
            longitude: point.longitude,
            timestamp: point.timestamp,
            altitudeMeters: point.altitudeMeters,
            accuracyMeters: point.accuracyMeters,
          }, state.activityType as ActivityType, activeSeconds),
        });
        get().tickRunWalkCue(activeSeconds);
      },

      tickRunWalkCue: elapsedSeconds => {
        const state = get();
        if (!state.isActive || state.isPaused || state.completionRequestedAt != null
          || state.runWalkIntervals.length === 0 || elapsedSeconds <= state.lastRunWalkCueElapsedSeconds) return;
        const cue = state.intervalPromptsEnabled ? evaluateRunWalkCue({
          intervals: state.runWalkIntervals,
          previousElapsedSeconds: state.lastRunWalkCueElapsedSeconds,
          elapsedSeconds,
        }) : null;
        set({ lastRunWalkCueElapsedSeconds: elapsedSeconds });
        if (cue) enqueueVoiceCue(cue.text, 'runWalk');
      },

      setNextInstruction: nextInstruction => set({ nextInstruction }),
      setPaceCoachingEnabled: paceCoachingEnabled => set({ paceCoachingEnabled }),
      setHeartRateCoachingEnabled: heartRateCoachingEnabled => set({ heartRateCoachingEnabled }),
      setIntervalPromptsEnabled: intervalPromptsEnabled => set({ intervalPromptsEnabled }),
      setHydrationPromptsEnabled: hydrationPromptsEnabled => set({ hydrationPromptsEnabled }),
      setFuelPromptsEnabled: fuelPromptsEnabled => set({ fuelPromptsEnabled }),
      setNavigationPromptsEnabled: navigationPromptsEnabled => set({ navigationPromptsEnabled }),
      requestCompletion: () => set({ completionRequestedAt: Date.now() }),
      clearCompletionRequest: () => set({ completionRequestedAt: null }),
      prepareEnd: (workoutInstanceId, endedAt) => {
        const state = get();
        if (!state.isActive || state.workoutInstanceId !== workoutInstanceId || state.startedAt == null
          || !Number.isFinite(endedAt) || endedAt < state.startedAt || state.completionRequestedAt != null) return;
        set({ completionRequestedAt: endedAt, isPaused: true, pausedAt: state.isPaused ? state.pausedAt : endedAt });
      },

      finish: () => set({
        isActive: false,
        isPaused: false,
        pausedAt: null,
        nextInstruction: null,
        lastRunWalkCueElapsedSeconds: 0,
        completionRequestedAt: null,
        autoPauseState: null,
      }),

      discard: () => set({
        watchRecording: undefined,
        activityId: null,
        scheduledSessionId: null,
        associatedTrainingBlockId: null,
        associatedGoalId: null,
        isActive: false,
        isPaused: false,
        startedAt: null,
        pausedAt: null,
        pausedDurationMs: 0,
        aggregate: EMPTY_AGGREGATE,
        rawHeartRateSamples: [],
        cadenceSamples: [],
        powerSamples: [],
        lastHeartRateSample: null, lastCadenceSample: null, lastPowerSample: null,
        recordingPauses: [],
      lastGoodFixAt: null,
        runWalkIntervals: [],
        routeId: null,
        navigationMode: 'off',
        nextInstruction: null,
        lastRunWalkCueElapsedSeconds: 0,
        completionRequestedAt: null,
        workoutInstanceId: null,
        autoPauseState: null,
      }),
    }),
    {
      name: 'active-activity-store',
      version: 1,
      storage: activeRecordingStorage,
      partialize: state => state,
      merge: (persisted, current) => {
        const p = persisted as Partial<ActiveActivityStore> | undefined;
        const merged: ActiveActivityStore = {
          ...current,
          ...p,
          aggregate: {
            ...EMPTY_AGGREGATE,
            ...p?.aggregate,
          },
        };
        if (merged.isActive) {
          merged.workoutInstanceId = synthesizeWorkoutInstanceId({
            workoutInstanceId: merged.workoutInstanceId,
            scheduledSessionId: merged.scheduledSessionId,
            startedAtMs: merged.startedAt,
          });
        }
        if (!Number.isFinite(merged.lastRunWalkCueElapsedSeconds)) {
          merged.lastRunWalkCueElapsedSeconds = 0;
        }
        const autoPauseActivity = gpsAutoPauseActivity(merged);
        if (!autoPauseActivity) {
          merged.autoPauseState = null;
        }
        if (merged.isActive && autoPauseActivity && !merged.autoPauseState) {
          merged.autoPauseState = {
            ...initialAutoPauseState(autoPauseActivity, useSettingsStore.getState().autoPauseMode),
            paused: merged.isPaused, manualPaused: merged.isPaused,
          };
        }
        return merged;
      },
    },
  ),
);

function syncHydratedActivityAutoPauseMode() {
  if (!useActiveActivityStore.persist.hasHydrated() || !(useSettingsStore.persist?.hasHydrated?.() ?? true)) return;
  useActiveActivityStore.getState().syncAutoPauseMode();
}

useActiveActivityStore.persist.onFinishHydration(syncHydratedActivityAutoPauseMode);
useSettingsStore.persist?.onFinishHydration?.(syncHydratedActivityAutoPauseMode);
useSettingsStore.subscribe?.((next, previous) => {
  if (next.autoPauseMode !== previous.autoPauseMode) syncHydratedActivityAutoPauseMode();
});
syncHydratedActivityAutoPauseMode();

function distanceBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const radius = 6_371_000;
  const toRad = (value: number) => value * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
