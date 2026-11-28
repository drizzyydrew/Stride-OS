// ─── Active Run Store ─────────────────────────────────────────────────────────
//
// Manages a live in-progress GPS run. Location updates arrive from the
// background task (see gpsTracking.ts) which calls addLocationUpdate().
// The UI polls elapsedSeconds via a separate timer; this store tracks
// GPS-derived metrics only.

import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { persist } from 'zustand/middleware';
import { createAppJSONStorage } from './persistStorage';
import type { LocationObject } from 'expo-location';
import type { RichWorkout } from '../types/workout';
import type { DistanceSource, CadenceSample, HeartRateSample, PowerSample, WatchRecordingEvidence } from '../types/activity';
import { appendTelemetrySamples, selectLiveTelemetry, type OutdoorTelemetry } from '../utils/outdoorTelemetry';
import { elapsedSecondsExcludingPause } from '../utils/activeTime';
import { buildWorkoutInstanceId, synthesizeWorkoutInstanceId } from '../utils/workoutInstance';
import { closeOpenSegment, confirmSpeedChange, openSegment, sanitizeSpeedMph, type TreadmillSegment } from '../utils/treadmill';
import type { TreadmillPhonePlacement } from '../utils/treadmillPlacement';
import {
  DEFAULT_DISTANCE_SPLIT_STATE,
  evaluateDistanceSplitCue,
  type DistanceSplitVoiceState,
} from '../utils/voiceCoachingEngine';
import { useSettingsStore } from './settingsStore';
import { enqueueVoiceCue } from '../lib/voiceCue';
import { initialAutoPauseState, reconcileAutoPauseMode, reduceAutoPause, type AutoPauseState } from '../utils/autoPause';
import { captureRunningQualityPrescription } from '../utils/runningQualityFeedback';
import { captureTrainingRunEnd } from '../utils/trainingRunEndSnapshot';
import type { RaceActivityLink } from '../types/raceLink';
import { isValidRaceActivityLink } from '../utils/raceLink';
import type { RunRoute } from './routeStore';
import { snapshotRoute } from '../utils/routeSections';

export type Coordinate = {
  lat:       number;
  lng:       number;
  timestamp: number;
  altitudeM?: number;
  horizontalAccuracyMeters?: number;
};

// Run modes: how the athlete wants this run framed. 'quick' is plain GPS
// tracking; the goal fields only apply to their matching mode.
export type RunMode = 'quick' | 'time' | 'distance' | 'workout' | 'race';

// Whether this run is tracked via GPS outdoors or via confirmed treadmill
// speed indoors. Indoor runs never request location permission, start GPS
// tasks, or record coordinates.
export type RunEnvironment = 'outdoor' | 'indoor';

export type RunModeConfig = {
  mode:                   RunMode;
  goalMinutes?:           number;  // time mode
  goalMiles?:             number;  // distance + race modes
  targetPaceSecPerMile?:  number;  // race mode
  scheduledSessionId?:    string;
  environment?:           RunEnvironment;
  treadmillPhonePlacement?: TreadmillPhonePlacement;
  workoutInstanceId?:     string | null;
  startedAtMs?:           number | null;
  raceLink?:              RaceActivityLink;
  routeSnapshot?: RunRoute | null;
  standaloneRunWalk?: boolean;
};

// Rolling window for pace calculation (seconds of data to average)
const PACE_WINDOW_SEC = 30;
const MAX_ALLOWED_ACCURACY_METERS = 65;
const MAX_REASONABLE_RUNNING_SPEED_MPS = 8.5; // ~5:02/mi, lets fast intervals through while rejecting GPS jumps.
const MIN_DISTANCE_DELTA_METERS = 2.5;
// GPS altitude is noisy (±3-10 m); only count climb once the smoothed gain
// between accepted points exceeds this, so flat runs don't accumulate fake feet.
const MIN_ELEVATION_CLIMB_METERS = 2;

function haversineMiles(a: Coordinate, b: Coordinate): number {
  const R   = 3958.8;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLng = (b.lng - a.lng) * Math.PI / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const chord  = sinLat * sinLat +
    Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * sinLng * sinLng;
  return R * 2 * Math.atan2(Math.sqrt(chord), Math.sqrt(1 - chord));
}

export type ActiveRunStore = {
  watchRecording?: WatchRecordingEvidence;
  rawHeartRateSamples: HeartRateSample[];
  cadenceSamples: CadenceSample[];
  powerSamples: PowerSample[];
  recordingPauses: { startTime: number; endTime: number }[];
  telemetryStartedAt: number | null;
  telemetryEndedAt: number | null;
  lastHeartRateSample: HeartRateSample | null;
  lastCadenceSample: CadenceSample | null;
  lastPowerSample: PowerSample | null;
  appendTelemetry: (workoutInstanceId: string, samples: Partial<OutdoorTelemetry>) => void;
  isActive:               boolean;
  isPaused:               boolean;
  startTime:              number | null;
  pausedAt:               number | null;
  pausedDurationMs:       number;
  distanceMiles:          number;
  currentPaceSecPerMile:  number;
  averagePaceSecPerMile:  number;
  elevationGainFt:        number;
  elevationRefM:          number | null;
  coordinates:            Coordinate[];
  /** Timestamp of the last fix that passed the accuracy filter (drives the weak-GPS indicator). */
  lastGoodFixAt:          number | null;
  lastRunCoordinates:     Coordinate[];
  currentIntervalIndex:   number;
  plannedWorkout:         RichWorkout | null;
  runningQualityPrescription?: import('../types/training').RunningQualityPrescription;
  scheduledSessionId:     string | null;
  runMode:                RunMode;
  standaloneRunWalk:      boolean;
  goalMinutes:            number | null;
  goalMiles:              number | null;
  targetPaceSecPerMile:   number | null;
  raceLink:              RaceActivityLink | null;
  routeSnapshot:         RunRoute | null;
  routeSectionCueState: { seenIds:string[];lastAt:number;maxProgressMeters:number };
  completionRequestedAt:  number | null;

  // Live workout instance identity — see src/utils/workoutInstance.ts. Every
  // startRun() call gets a fresh id; mount guards key off this, not isActive.
  workoutInstanceId:      string | null;

  // Indoor/treadmill support.
  environment:            RunEnvironment;
  treadmillSegments:      TreadmillSegment[];
  currentSpeedMph:        number | null;
  manualDistanceMiles:    number | null;
  distanceSource:         DistanceSource | null;
  treadmillPhonePlacement: TreadmillPhonePlacement;
  // Last outdoor/indoor choice the athlete made on the run-setup screen,
  // persisted so the toggle defaults to it next time (not tied to any one
  // active session — survives finishRun/cancelRun).
  lastEnvironmentPreference: RunEnvironment;

  // Distance-split voice-cue state (mile/km announcements). Reset each run.
  splitVoiceState:        DistanceSplitVoiceState;
  autoPauseState:         AutoPauseState | null;

  startRun:          (plannedWorkout: RichWorkout | null, config?: RunModeConfig) => void;
  confirmRaceOutcome: (workoutInstanceId: string, outcome: 'finished' | 'did_not_finish', ownerUserId: string, endedAt?: number) => boolean;
  pauseRun:          (source?: 'manual' | 'auto') => void;
  resumeRun:         (source?: 'manual' | 'auto') => void;
  addLocationUpdate: (loc: LocationObject) => void;
  advanceInterval:   () => void;
  finishRun:         () => void;
  cancelRun:         () => void;
  requestCompletion: (endedAt?: number) => void;
  clearCompletionRequest: () => void;
  syncAutoPauseMode: () => void;
  confirmTreadmillSpeed:  (speedMph: number) => void;
  setManualLiveDistance:  (miles: number) => void;
  setEquipmentLiveDistance: (miles: number, source: DistanceSource) => void;
  setEquipmentLiveSpeed: (speedMph: number) => void;
  setLastEnvironmentPreference: (environment: RunEnvironment) => void;
};

export function activeRunElapsedSeconds(
  state: Pick<ActiveRunStore, 'startTime' | 'isPaused' | 'pausedAt' | 'pausedDurationMs'>,
  now = Date.now(),
): number {
  return elapsedSecondsExcludingPause({
    startedAt: state.startTime,
    isPaused: state.isPaused,
    pausedAt: state.pausedAt,
    pausedDurationMs: state.pausedDurationMs,
  }, now);
}

export const useActiveRunStore = create<ActiveRunStore>()(persist((set, get) => ({
  rawHeartRateSamples: [], cadenceSamples: [], powerSamples: [], recordingPauses: [],
  telemetryStartedAt: null, telemetryEndedAt: null,
  lastHeartRateSample: null, lastCadenceSample: null, lastPowerSample: null,
  isActive:               false,
  isPaused:               false,
  startTime:              null,
  pausedAt:               null,
  pausedDurationMs:       0,
  distanceMiles:          0,
  currentPaceSecPerMile:  0,
  averagePaceSecPerMile:  0,
  elevationGainFt:        0,
  elevationRefM:          null,
  coordinates:            [],
  lastGoodFixAt:          null,
  lastRunCoordinates:     [],
  currentIntervalIndex:   0,
  plannedWorkout:         null,
  scheduledSessionId:     null,
  runMode:                'quick',
  standaloneRunWalk:      false,
  goalMinutes:            null,
  goalMiles:              null,
  targetPaceSecPerMile:   null,
  raceLink:              null,
  routeSnapshot:         null,
  routeSectionCueState: {seenIds:[],lastAt:0,maxProgressMeters:0},
  completionRequestedAt:  null,
  workoutInstanceId:      null,
  environment:            'outdoor',
  treadmillSegments:      [],
  currentSpeedMph:        null,
  manualDistanceMiles:    null,
      distanceSource:         null,
      treadmillPhonePlacement: 'on_body',
      lastEnvironmentPreference: 'outdoor',
      splitVoiceState:        DEFAULT_DISTANCE_SPLIT_STATE,
      autoPauseState:         null,

  startRun: (plannedWorkout, config) => {
    if (config?.raceLink && (!isValidRaceActivityLink(config.raceLink) || config.mode !== 'race')) {
      throw new Error('Choose a valid race before starting this recording');
    }
    const now = Date.now();
    const startedAt = Number.isFinite(config?.startedAtMs ?? NaN) && (config?.startedAtMs ?? 0) > 0
      ? Number(config?.startedAtMs)
      : now;
    const environment = config?.environment ?? 'outdoor';
    const settings = useSettingsStore.getState();
    set({
      isActive:               true,
      watchRecording: undefined,
      rawHeartRateSamples: [], cadenceSamples: [], powerSamples: [], recordingPauses: [],
      telemetryStartedAt: startedAt, telemetryEndedAt: null,
      lastHeartRateSample: null, lastCadenceSample: null, lastPowerSample: null,
      isPaused:               false,
      startTime:              startedAt,
      pausedAt:               null,
      pausedDurationMs:       0,
      distanceMiles:          0,
      currentPaceSecPerMile:  0,
      averagePaceSecPerMile:  0,
      elevationGainFt:        0,
      elevationRefM:          null,
      coordinates:            [],
      lastGoodFixAt:          null,
      currentIntervalIndex:   0,
      plannedWorkout,
      runningQualityPrescription: captureRunningQualityPrescription(plannedWorkout),
      scheduledSessionId:     config?.scheduledSessionId ?? null,
      runMode:                config?.mode ?? (plannedWorkout ? 'workout' : 'quick'),
      standaloneRunWalk:      config?.standaloneRunWalk === true,
      goalMinutes:            config?.goalMinutes ?? null,
      goalMiles:              config?.goalMiles ?? null,
      targetPaceSecPerMile:   config?.targetPaceSecPerMile ?? null,
      raceLink:              config?.raceLink ? JSON.parse(JSON.stringify(config.raceLink)) : null,
      routeSnapshot:         environment === 'outdoor' ? snapshotRoute(config?.routeSnapshot ?? null) : null,
      routeSectionCueState: {seenIds:[],lastAt:0,maxProgressMeters:0},
      completionRequestedAt:  null,
      workoutInstanceId:      config?.workoutInstanceId ?? buildWorkoutInstanceId(config?.scheduledSessionId ?? null, startedAt),
      environment,
      treadmillSegments:      [],
      currentSpeedMph:        null,
      manualDistanceMiles:    null,
      distanceSource:         null,
      treadmillPhonePlacement: config?.treadmillPhonePlacement ?? get().treadmillPhonePlacement,
      lastEnvironmentPreference: environment,
      splitVoiceState:        DEFAULT_DISTANCE_SPLIT_STATE,
      autoPauseState:         environment === 'outdoor'
        ? initialAutoPauseState('running', settings.autoPauseMode)
        : null,
    });
  },

  setLastEnvironmentPreference: (environment) => set({ lastEnvironmentPreference: environment }),

  confirmRaceOutcome: (workoutInstanceId, outcome, ownerUserId, endedAt = Date.now()) => {
    const state = get();
    if (!state.isActive || state.workoutInstanceId !== workoutInstanceId || state.completionRequestedAt != null
      || !state.raceLink || !isValidRaceActivityLink(state.raceLink, ownerUserId)
      || state.raceLink.outcome !== 'unrecorded' || state.startTime == null
      || !Number.isFinite(endedAt) || endedAt <= state.startTime || endedAt > Date.now() + 5_000
      || !['finished', 'did_not_finish'].includes(outcome)) return false;
    set({ raceLink: { ...state.raceLink, outcome } });
    get().requestCompletion(endedAt);
    return true;
  },

  appendTelemetry: (workoutInstanceId, samples) => {
    const state = get();
    if (!state.isActive || state.isPaused || state.completionRequestedAt != null || !state.startTime || state.workoutInstanceId !== workoutInstanceId) return;
    const next = appendTelemetrySamples(state, samples, state.startTime, Date.now());
    const live = selectLiveTelemetry(next, state.startTime, Date.now());
    set({ ...next,
      lastHeartRateSample: live.heartRateSample ?? null,
      lastCadenceSample: live.cadenceSample ?? null,
      lastPowerSample: live.powerSample ?? null,
    });
  },

  pauseRun: (source = 'manual') => {
    const state = get();
    if (!state.isActive || state.isPaused || state.completionRequestedAt != null) return;
    const now = Date.now();
    // Treadmill segments never span a pause: close the open one now, reopen
    // at the same confirmed speed on resume.
    const treadmillSegments = state.environment === 'indoor'
      ? closeOpenSegment(state.treadmillSegments, now)
      : state.treadmillSegments;
    set({
      isPaused: true,
      pausedAt: now,
      treadmillSegments,
      autoPauseState: state.autoPauseState
        ? { ...state.autoPauseState, paused: true, manualPaused: source === 'manual' }
        : null,
    });
  },

  resumeRun: (_source = 'manual') => {
    const state = get();
    if (!state.isActive || !state.isPaused || state.completionRequestedAt != null) return;
    const now = Date.now();
    const pausedFor = state.pausedAt ? now - state.pausedAt : 0;
    const treadmillSegments = state.environment === 'indoor' && state.currentSpeedMph != null
      ? [...state.treadmillSegments, openSegment(state.currentSpeedMph, now)]
      : state.treadmillSegments;
    set({
      isPaused: false,
      recordingPauses: state.pausedAt ? [...state.recordingPauses, { startTime: state.pausedAt, endTime: now }] : state.recordingPauses,
      pausedAt: null,
      pausedDurationMs: state.pausedDurationMs + pausedFor,
      treadmillSegments,
      autoPauseState: state.autoPauseState
        ? { ...state.autoPauseState, paused: false, manualPaused: false }
        : null,
    });
  },

  syncAutoPauseMode: () => {
    if (!(useSettingsStore.persist?.hasHydrated?.() ?? true)) return;
    const state = get();
    if (!state.isActive || state.environment !== 'outdoor' || state.completionRequestedAt != null) return;
    const mode = useSettingsStore.getState().autoPauseMode;
    const before = state.autoPauseState ?? {
      ...initialAutoPauseState('running', mode), paused: state.isPaused, manualPaused: state.isPaused,
    };
    const next = reconcileAutoPauseMode(before, mode, state.isPaused);
    if (!state.autoPauseState || next !== before) set({ autoPauseState: next });
  },

  confirmTreadmillSpeed: (speedMph) => {
    const state = get();
    if (!state.isActive || state.isPaused) return;
    const now = Date.now();
    const speed = sanitizeSpeedMph(speedMph);
    set({
      treadmillSegments: confirmSpeedChange(state.treadmillSegments, speed, now),
      currentSpeedMph: speed,
      distanceSource: 'confirmed_speed_estimate',
    });
  },

  setManualLiveDistance: (miles) => {
    if (!Number.isFinite(miles) || miles < 0) return;
    set({ manualDistanceMiles: miles, distanceSource: 'manual_entry' });
  },

  setEquipmentLiveDistance: (miles, source) => {
    const state = get();
    if (state.environment !== 'indoor' || !Number.isFinite(miles) || miles < 0) return;
    set({ manualDistanceMiles: miles, distanceSource: source });
  },

  setEquipmentLiveSpeed: (speedMph) => {
    const state = get();
    if (state.environment !== 'indoor' || !Number.isFinite(speedMph) || speedMph < 0) return;
    set({ currentSpeedMph: speedMph, distanceSource: state.distanceSource ?? 'treadmill_reported' });
  },

  addLocationUpdate: (loc) => {
    get().syncAutoPauseMode();
    const state = get();
    if (!state.isActive || state.completionRequestedAt != null) return;
    if (typeof loc.coords.accuracy === 'number' && loc.coords.accuracy > MAX_ALLOWED_ACCURACY_METERS) return;

    const coord: Coordinate = {
      lat:       loc.coords.latitude,
      lng:       loc.coords.longitude,
      timestamp: loc.timestamp,
      altitudeM: typeof loc.coords.altitude === 'number' ? loc.coords.altitude : undefined,
      ...(typeof loc.coords.accuracy === 'number' && Number.isFinite(loc.coords.accuracy) && loc.coords.accuracy >= 0
        ? { horizontalAccuracyMeters: loc.coords.accuracy } : {}),
    };

    const previousCoord = state.coordinates.at(-1);
    if (previousCoord && coord.timestamp <= previousCoord.timestamp) return;
    const resumedAt = state.recordingPauses.at(-1)?.endTime;
    // A background batch may arrive after manual Resume with fixes captured
    // during the pause. They must not become unpaused distance or a new anchor.
    if (!state.isPaused && resumedAt != null && coord.timestamp < resumedAt) return;
    set({ lastGoodFixAt: coord.timestamp });

    if ((useSettingsStore.persist?.hasHydrated?.() ?? true)
      && state.environment === 'outdoor' && state.autoPauseState && previousCoord) {
      const deltaSeconds = Math.max(0, (coord.timestamp - previousCoord.timestamp) / 1000);
      const displacementMeters = haversineMiles(previousCoord, coord) * 1609.344;
      const gpsSpeedMps = typeof loc.coords.speed === 'number' && loc.coords.speed >= 0
        ? loc.coords.speed
        : deltaSeconds > 0 ? displacementMeters / deltaSeconds : 0;
      const decision = reduceAutoPause(state.autoPauseState, {
        atMs: coord.timestamp,
        speedMps: gpsSpeedMps,
        displacementMeters,
        horizontalAccuracyMeters: loc.coords.accuracy,
        motion: 'unknown',
      });
      if (decision.action === 'auto_pause') {
        set({ isPaused: true, pausedAt: coord.timestamp, autoPauseState: decision.state });
        if (useSettingsStore.getState().announceAutoPause) enqueueVoiceCue('Pausing workout.', 'interval');
        return;
      }
      if (state.isPaused) {
        if (decision.action === 'auto_resume') {
          const pausedFor = state.pausedAt ? coord.timestamp - state.pausedAt : 0;
          set({
            isPaused: false,
            recordingPauses: state.pausedAt ? [...state.recordingPauses, { startTime: state.pausedAt, endTime: coord.timestamp }] : state.recordingPauses,
            pausedAt: null,
            pausedDurationMs: state.pausedDurationMs + Math.max(0, pausedFor),
            coordinates: [...state.coordinates, coord],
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

    if (state.isPaused) return;

    if (previousCoord && resumedAt != null && previousCoord.timestamp < resumedAt) {
      // The first actual post-pause fix starts a new measurement segment. Never
      // count movement or elevation between it and the pre-pause coordinate.
      set({ coordinates: [...state.coordinates, coord],
        elevationRefM: coord.altitudeM != null && Number.isFinite(coord.altitudeM) ? coord.altitudeM : null });
      return;
    }

    // Fixes now arrive every second even when standing still (auto-pause needs
    // them). Don't store points that haven't moved: long workouts would grow
    // and re-persist the coordinate array every second for no distance.
    if (previousCoord && haversineMiles(previousCoord, coord) * 1609.344 < MIN_DISTANCE_DELTA_METERS) return;

    const coords  = [...state.coordinates, coord];
    let totalDist = state.distanceMiles;
    let elevationGainFt = state.elevationGainFt;

    if (previousCoord) {
      const deltaMiles = haversineMiles(previousCoord, coord);
      const deltaMeters = deltaMiles * 1609.344;
      const deltaSeconds = (coord.timestamp - previousCoord.timestamp) / 1000;
      const speedMps = deltaSeconds > 0 ? (deltaMiles * 1609.344) / deltaSeconds : 0;
      if (speedMps > MAX_REASONABLE_RUNNING_SPEED_MPS) return;
      if (deltaMeters >= MIN_DISTANCE_DELTA_METERS) {
        totalDist += deltaMiles;
      }
    }

    // Elevation gain vs a low-water reference: accumulate only when the climb
    // above the reference clears the noise threshold, then move the reference
    // up; descending moves the reference down without subtracting.
    let elevationRefM = state.elevationRefM;
    if (coord.altitudeM !== undefined) {
      if (elevationRefM === null) {
        elevationRefM = coord.altitudeM;
      } else if (coord.altitudeM >= elevationRefM + MIN_ELEVATION_CLIMB_METERS) {
        elevationGainFt += (coord.altitudeM - elevationRefM) * 3.28084;
        elevationRefM = coord.altitudeM;
      } else if (coord.altitudeM < elevationRefM) {
        elevationRefM = coord.altitudeM;
      }
    }

    // Rolling 30-second pace
    const windowStart = coord.timestamp - PACE_WINDOW_SEC * 1000;
    const windowCoords = coords.filter(c => c.timestamp >= windowStart);
    let windowDist = 0;
    for (let i = 1; i < windowCoords.length; i++) {
      windowDist += haversineMiles(windowCoords[i - 1], windowCoords[i]);
    }
    const windowSec = windowCoords.length > 1
      ? (windowCoords[windowCoords.length - 1].timestamp - windowCoords[0].timestamp) / 1000
      : 0;
    const pace = windowDist > 0 && windowSec > 0 ? windowSec / windowDist : state.currentPaceSecPerMile;
    const elapsedMovingSec = state.startTime
      ? Math.max(0, (coord.timestamp - state.startTime - state.pausedDurationMs) / 1000)
      : 0;
    const averagePace = totalDist > 0.005 && elapsedMovingSec > 0
      ? elapsedMovingSec / totalDist
      : state.averagePaceSecPerMile;

    // Distance-split voice cue (mile/km). Evaluated here in the store so it
    // fires no matter which run UI is mounted, and from the background GPS
    // task with the screen locked. Gating (mode/preferences/cooldown) happens
    // inside enqueueVoiceCue; treadmill/indoor distance never routes through
    // this reducer, so only outdoor GPS splits are announced.
    const settings = useSettingsStore.getState();
    const splitEval = evaluateDistanceSplitCue({
      state: state.splitVoiceState,
      distanceMiles: totalDist,
      elapsedMovingSec,
      units: settings.units,
      interval: settings.voiceDistanceUpdateInterval,
    });

    set({
      coordinates: coords,
      distanceMiles: totalDist,
      currentPaceSecPerMile: pace,
      averagePaceSecPerMile: averagePace,
      elevationGainFt,
      elevationRefM,
      splitVoiceState: splitEval.state,
    });

    if (splitEval.text) enqueueVoiceCue(splitEval.text, 'pace');
  },

  advanceInterval: () => {
    set(state => ({ currentIntervalIndex: state.currentIntervalIndex + 1 }));
  },

  finishRun: () => {
    const state = get();
    set({
      isActive:               false,
      telemetryEndedAt: Date.now(),
      recordingPauses: state.pausedAt ? [...state.recordingPauses, { startTime: state.pausedAt, endTime: Date.now() }] : state.recordingPauses,
      isPaused:               false,
      startTime:              null,
      pausedAt:               null,
      pausedDurationMs:       0,
      distanceMiles:          0,
      currentPaceSecPerMile:  0,
      averagePaceSecPerMile:  0,
      elevationGainFt:        0,
      elevationRefM:          null,
      coordinates:            [],
      lastGoodFixAt:          null,
      currentIntervalIndex:   0,
      plannedWorkout:         null,
      runningQualityPrescription: undefined,
      scheduledSessionId:     null,
      runMode:                'quick',
  standaloneRunWalk:      false,
      raceLink:               null,
      routeSnapshot:          null,
      goalMinutes:            null,
      goalMiles:              null,
      targetPaceSecPerMile:   null,
      completionRequestedAt:  null,
      lastRunCoordinates:     state.coordinates,
      workoutInstanceId:      null,
      environment:            'outdoor',
      treadmillSegments:      [],
      currentSpeedMph:        null,
      manualDistanceMiles:    null,
      distanceSource:         null,
      treadmillPhonePlacement: state.treadmillPhonePlacement,
      splitVoiceState:        DEFAULT_DISTANCE_SPLIT_STATE,
      autoPauseState:         null,
    });
  },

  cancelRun: () => {
    const state = get();
    set({
      isActive:               false,
      telemetryEndedAt: Date.now(),
      recordingPauses: state.pausedAt ? [...state.recordingPauses, { startTime: state.pausedAt, endTime: Date.now() }] : state.recordingPauses,
      isPaused:               false,
      startTime:              null,
      pausedAt:               null,
      pausedDurationMs:       0,
      distanceMiles:          0,
      currentPaceSecPerMile:  0,
      averagePaceSecPerMile:  0,
      elevationGainFt:        0,
      elevationRefM:          null,
      coordinates:            [],
      lastGoodFixAt:          null,
      currentIntervalIndex:   0,
      plannedWorkout:         null,
      runningQualityPrescription: undefined,
      scheduledSessionId:     null,
      runMode:                'quick',
  standaloneRunWalk:      false,
      raceLink:               null,
      routeSnapshot:          null,
      goalMinutes:            null,
      goalMiles:              null,
      targetPaceSecPerMile:   null,
      completionRequestedAt:  null,
      workoutInstanceId:      null,
      environment:            'outdoor',
      treadmillSegments:      [],
      currentSpeedMph:        null,
      manualDistanceMiles:    null,
      distanceSource:         null,
      treadmillPhonePlacement: state.treadmillPhonePlacement,
      splitVoiceState:        DEFAULT_DISTANCE_SPLIT_STATE,
      autoPauseState:         null,
    });
  },

  requestCompletion: (endedAt = Date.now()) => {
    const state = get();
    if (!state.isActive || state.completionRequestedAt != null || state.startTime == null
      || !Number.isFinite(endedAt) || endedAt < state.startTime || endedAt > Date.now() + 5_000) return;
    if (state.environment !== 'indoor') {
      if (!state.workoutInstanceId) return;
      const snapshot = captureTrainingRunEnd(state, { workoutInstanceId: state.workoutInstanceId, endedAt });
      set({ completionRequestedAt: endedAt, isPaused: true, pausedAt: endedAt,
        pausedDurationMs: Math.max(0, endedAt - state.startTime - snapshot.durationMinutes * 60_000),
        distanceMiles: snapshot.distanceMiles, coordinates: snapshot.routeCoordinates ?? [],
        recordingPauses: snapshot.activityMetrics?.recordingPauses ?? [],
      });
      return;
    }
    // Watch End freezes the estimate, but only the existing sheet may confirm distance.
    const pauses = state.recordingPauses
      .map(pause => ({ start: Math.max(state.startTime!, pause.startTime), end: Math.min(endedAt, pause.endTime) }))
      .filter(pause => pause.end > pause.start).sort((a, b) => a.start - b.start);
    if (state.isPaused && state.pausedAt != null && state.pausedAt < endedAt) {
      pauses.push({ start: Math.max(state.startTime, state.pausedAt), end: endedAt });
      pauses.sort((a, b) => a.start - b.start);
    }
    let pausedDurationMs = 0;
    let lastEnd = state.startTime;
    for (const pause of pauses) {
      pausedDurationMs += Math.max(0, pause.end - Math.max(lastEnd, pause.start));
      lastEnd = Math.max(lastEnd, pause.end);
    }
    set({ completionRequestedAt: endedAt, isPaused: true, pausedAt: endedAt, pausedDurationMs,
      treadmillSegments: state.treadmillSegments.filter(segment => segment.startedAtMs < endedAt)
        .map(segment => ({ ...segment, endedAtMs: Math.min(segment.endedAtMs ?? endedAt, endedAt) })),
    });
  },
  clearCompletionRequest: () => set({ completionRequestedAt: null }),
}), {
  name: 'active-run-store-v1',
  version: 1,
  storage: createAppJSONStorage(),
  partialize: state => state,
  // Old persisted sessions (pre-instance-identity) get a synthesized
  // workoutInstanceId and safe defaults for the new treadmill/environment
  // fields rather than being discarded on rehydrate.
  merge: (persisted, current) => {
    const merged = { ...current, ...(persisted as Partial<ActiveRunStore> | undefined) };
    if (merged.isActive) {
      merged.workoutInstanceId = synthesizeWorkoutInstanceId({
        workoutInstanceId: merged.workoutInstanceId,
        scheduledSessionId: merged.scheduledSessionId,
        startedAtMs: merged.startTime,
      });
    }
    if (!merged.environment) merged.environment = 'outdoor';
    if (!merged.treadmillSegments) merged.treadmillSegments = [];
    if (!merged.treadmillPhonePlacement) merged.treadmillPhonePlacement = 'on_body';
    if (merged.environment !== 'outdoor') merged.autoPauseState = null;
    if (merged.environment === 'outdoor' && !merged.autoPauseState) {
      merged.autoPauseState = {
        ...initialAutoPauseState('running', useSettingsStore.getState().autoPauseMode),
        paused: merged.isPaused, manualPaused: merged.isPaused,
      };
    }
    if (
      !merged.splitVoiceState
      || !Number.isFinite(merged.splitVoiceState.lastSplitIndex)
      || !Number.isFinite(merged.splitVoiceState.lastSplitElapsedSec)
    ) {
      merged.splitVoiceState = DEFAULT_DISTANCE_SPLIT_STATE;
    }
    return merged;
  },
}));

function syncHydratedRunAutoPauseMode() {
  if (!useActiveRunStore.persist.hasHydrated() || !(useSettingsStore.persist?.hasHydrated?.() ?? true)) return;
  useActiveRunStore.getState().syncAutoPauseMode();
}

// Both stores hydrate independently. Whichever finishes second reconciles a
// retained recording against the athlete's actual saved preference.
useActiveRunStore.persist.onFinishHydration(syncHydratedRunAutoPauseMode);
useSettingsStore.persist?.onFinishHydration?.(syncHydratedRunAutoPauseMode);
useSettingsStore.subscribe?.((next, previous) => {
  if (next.autoPauseMode !== previous.autoPauseMode) syncHydratedRunAutoPauseMode();
});
syncHydratedRunAutoPauseMode();
