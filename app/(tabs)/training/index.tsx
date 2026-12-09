import Button from '../../../src/components/ui/Button';
import { assertProAccess, requireProAccess } from '../../../src/lib/pro-access';
import FeatureTourScrollView from '../../../src/components/featureTour/FeatureTourScrollView';
import Animated, { FadeIn, FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { LegacyBackControl, useFixedBackAction } from '../../../src/components/layout/NavigationEscape';
import Modal from '../../../src/components/ui/RecoverableModal';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { usePageSafeAreaInsets as useSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { requestLocationRecovery } from '../../../src/lib/locationPermissionRecovery';
import MapView, { Marker, Polyline, type LatLng, type MapViewRef, type Region } from '../../../src/components/maps/MapComponents';
import RoutePreviewMap from '../../../src/components/maps/RoutePreviewMap';
import WatchStatusDiagnostics from '../../../src/components/watch/WatchStatusDiagnostics';
import WatchConnectionStatus, { useWatchStartRequest } from '../../../src/components/watch/WatchConnectionStatus';
import { createWatchStartCoordinator } from '../../../src/utils/watchAvailability';
import GpsSignalChip from '../../../src/components/activity/GpsSignalChip';
import RaceEventPicker from '../../../src/components/activity/RaceEventPicker';
import RunningAutoPauseControl from '../../../src/components/running/RunningAutoPauseControl';
import { playNavigationHaptic } from '../../../src/components/layout/PageMotion';
import type { RaceEventSnapshot } from '../../../src/types/raceLink';
import { createRaceActivityLink, raceEventSnapshot } from '../../../src/utils/raceLink';
import { todayDateOnly } from '../../../src/utils/dateOnly';
import { useTrainingPlanStore } from '../../../src/store/trainingPlanStore';
import { intervalAtElapsed } from '../../../src/utils/activityTracking';
import DisclosureBody from '../../../src/components/ui/DisclosureBody';
import { FittedMetricText, livePrimaryMetricBasis } from '../../../src/components/activity/ActiveOutdoorSession';
import {
  INITIAL_PACE_CUE_STATE,
  nextPaceCue,
  type PaceCueState,
  segmentFeedbackCue,
  segmentStartCue,
  segmentTarget,
} from '../../../src/utils/workoutSegmentCoaching';

import { useColors } from '../../../src/theme/useColors';
import { spacing } from '../../../src/theme/spacing';
import { radiusTokens, typographyTokens } from '../../../src/theme/tokens';
import { useThemeMode } from '../../../src/store/themeStore';
import { useSettingsStore, type VoiceCuePreferences } from '../../../src/store/settingsStore';
import { evaluateRunReminders } from '../../../src/utils/runReminderScheduler';
import { clearVoiceCueQueue, enqueueRunReminderVoice, enqueueVoiceCue } from '../../../src/lib/voiceCue';
import { shouldSpeakVoiceCue, voiceCueModeAllows, type VoiceCueCategory } from '../../../src/utils/voiceCoaching';
import { useHydrationPlannerStore } from '../../../src/store/hydrationPlannerStore';
import HydrationPlannerScreen from './hydration';
import { useOnboardingStore } from '../../../src/store/onboardingStore';
import {
  activeRunElapsedSeconds,
  useActiveRunStore,
  type RunEnvironment,
  type RunMode,
  type RunModeConfig,
} from '../../../src/store/activeRunStore';
import { useAthleteStore } from '../../../src/store/athleteStore';
import { useWorkoutStore } from '../../../src/store/workoutStore';
import { runCompletionKey } from '../../../src/utils/runCompletionIdentity';
import { legacyRouteSections, routeGeometryMeters, routeSectionCue, routeSectionTarget, routeSectionSummary, nextRouteSection, advanceRouteSectionProgress } from '../../../src/utils/routeSections';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../../src/lib/localDataOwner';
import { useActivityStore } from '../../../src/store/activityStore';
import { useCustomWorkoutStore } from '../../../src/store/customWorkoutStore';
import { useCalibration, useProfileStore } from '../../../src/store/profileStore';
import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { canStartScheduledWorkout } from '../../../src/utils/todayTraining';
import { useExperienceModeAllows } from '../../../src/hooks/useExperienceMode';
import { addDays as addCalendarDays, toYMD } from '../../../src/utils/calendarEngine';
import type { RichWorkout } from '../../../src/types/workout';
import PickerWheel, { DistanceHundredthsPickerWheel } from '../../../src/components/ui/PickerWheel';
import {
  effectiveAttachedRoute,
  useRouteStore,
  routeDistanceMiles,
  type RunRoute,
  type RoutePoint,
} from '../../../src/store/routeStore';
import {
  deleteRouteOfflinePack,
  downloadRouteOfflinePack,
  routeOfflineButtonLabel,
  routeOfflineDeleteButtonLabel,
  routeOfflinePackName,
  routeOfflineStatusLabel,
} from '../../../src/lib/mapboxOffline';
import { isMapboxConfigured } from '../../../src/lib/mapboxConfig';
import { startLocationTracking, stopLocationTrackingWhen } from '../../../src/lib/gpsTracking';
import { capturedRunTelemetryMetrics } from '../../../src/utils/capturedRunTelemetryMetrics';
import {
  buildRouteGuidance,
  formatTurnAnnouncement,
  guidanceAlertCue,
  guidanceDisplayText,
  INITIAL_GUIDANCE_ALERT_STATE,
  isSilentGuidanceInstruction,
  turnAnnouncementPhase,
  updateRouteGuidanceProgress,
  type GuidanceAlertState,
  type RouteGuidancePlan,
  type RouteGuidanceProgress,
} from '../../../src/lib/routing';
import { selectLiveTelemetry } from '../../../src/utils/outdoorTelemetry';
import {
  selectLatestLiveMetric,
  selectLiveDistance,
  useLiveSensorStore,
} from '../../../src/store/liveSensorStore';
import {
  activateStrideWatchConnectivity,
  addStrideWatchErrorListener,
  addStrideWatchStatusListener,
  endStrideWatchRun,
  getStrideWatchStatus,
  pauseStrideWatchRun,
  resumeStrideWatchRun,
  pauseStrideWatchWorkoutExplicit,
  resumeStrideWatchWorkoutExplicit,
  startStrideWatchRun,
  type StrideWatchStatus,
} from 'stride-watch-connectivity';
import { sendRunAlertNotification } from '../../../src/lib/notifications';
import { endRunLiveActivity, startRunLiveActivity, updateRunLiveActivity } from '../../../src/lib/runLiveActivity';
import {
  calculateHydrationPlan,
  explainPlan,
  weatherBandForTemp,
  type CrampingFrequency,
  type FluidComfort,
  type HydrationGoal,
  type Saltiness,
  type Sweatiness,
} from '../../../src/utils/hydrationEngine';
import { LAYOUT } from '../../../src/constants/layout';
import { displayLabel } from '../../../src/utils/displayLabels';
import {
  activeSessionStoresHydrated,
  discardActiveSession,
  getConflictingActiveSession,
  isActiveSessionStale,
} from '../../../src/lib/activeSessionCoordinator';
import { evaluateRunWalkCue, evaluateSustainedEffortCue, type EffortCueState } from '../../../src/utils/activityTracking';
import { estimateDistanceMiles, estimateMilesFromPrescription, safePaceSecPerMile, type FinalDistanceResult } from '../../../src/utils/treadmill';
import type { DistanceSource, RunWalkInterval } from '../../../src/types/activity';
import { treadmillMetricAvailability, type TreadmillPhonePlacement } from '../../../src/utils/treadmillPlacement';
import { labelForMetricSource } from '../../../src/utils/metricSources';
import { paceSecPerMileToSecPerKm } from '../../../src/utils/units';
import { zoneStatusForHeartRate } from '../../../src/utils/heartRateZones';
import TreadmillPanel from '../../../src/components/run/TreadmillPanel';
import TreadmillCompletionSheet from '../../../src/components/run/TreadmillCompletionSheet';
import FeatureTourTarget from '../../../src/components/featureTour/FeatureTourTarget';
import { useFeatureTour } from '../../../src/components/featureTour/FeatureTourProvider';
import { customRunToRichWorkout } from '../../../src/utils/customRunWorkout';

// ─── Sub-tab types ─────────────────────────────────────────────────────────────
type RunTab = 'plan' | 'active' | 'hydration' | 'routes';
type RunState = 'idle' | 'active' | 'paused';

type TrackingPermissionState = {
  foreground: Location.PermissionStatus | 'unknown';
  background: Location.PermissionStatus | 'unknown';
};

// ─── Run modes ─────────────────────────────────────────────────────────────────
const RUN_MODE_OPTIONS: { key: RunMode; label: string; icon: keyof typeof Ionicons.glyphMap; desc: string }[] = [
  { key: 'quick',    label: 'Quick Start', icon: 'flash-outline',   desc: 'GPS tracking starts immediately — no target.' },
  { key: 'time',     label: 'Time Goal',   icon: 'time-outline',    desc: 'Run for a set duration.' },
  { key: 'distance', label: 'Distance',    icon: 'flag-outline',    desc: 'Run to a set distance.' },
  { key: 'workout',  label: 'Workout',     icon: 'list-outline',    desc: "Follow today's structured plan." },
  { key: 'race',     label: 'Race',        icon: 'trophy-outline',  desc: 'Target pace, predicted finish, fueling cues.' },
];

const RUN_VOICE_OPTIONS: { key: keyof VoiceCuePreferences; label: string; detail: string }[] = [
  { key: 'interval', label: 'Starts + Segments', detail: 'Start, pause, resume, segment changes, and workout complete.' },
  { key: 'pace', label: 'Pace + Distance', detail: 'Split updates and pace guidance.' },
  { key: 'heartRate', label: 'Heart Rate', detail: 'Zone target feedback when a target exists.' },
  { key: 'runWalk', label: 'Run/Walk', detail: 'Run and walk interval transitions.' },
  { key: 'hydration', label: 'Hydration', detail: 'Drink reminders from the hydration planner.' },
  { key: 'fueling', label: 'Fuel', detail: 'Carb reminders from the hydration planner.' },
  { key: 'navigation', label: 'Route Guidance', detail: 'Attached route marker guidance.' },
  { key: 'technique', label: 'Technique', detail: 'Occasional form reminders.' },
  { key: 'motivation', label: 'Motivation', detail: 'Sparse encouragement during longer runs.' },
];

const TREADMILL_PLACEMENT_OPTIONS: {
  key: TreadmillPhonePlacement;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  desc: string;
}[] = [
  {
    key: 'on_body',
    label: 'On my body',
    icon: 'body-outline',
    desc: 'Phone motion may estimate steps, cadence, pace, and distance.',
  },
  {
    key: 'resting_on_treadmill',
    label: 'Resting on treadmill',
    icon: 'tablet-landscape-outline',
    desc: 'Phone motion will not be used for cadence, pace, or distance.',
  },
  {
    key: 'connected_sensor',
    label: 'Connected sensor',
    icon: 'bluetooth-outline',
    desc: 'StrideOS will prioritize the connected treadmill, foot pod, watch, or wearable source.',
  },
];

const TIME_GOAL_VALUES = Array.from({ length: 35 }, (_, i) => 10 + i * 5);            // 10–180 min
const RACE_PACE_VALUES = Array.from({ length: 121 }, (_, i) => 300 + i * 5);           // 5:00–15:00 /mi

function todayWorkoutIndex(): number {
  // richWeek.workouts is Monday-indexed (see [dayIndex].tsx DAY_NAMES)
  return (new Date().getDay() + 6) % 7;
}

function fmtClockDuration(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

function fmt(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

const BEND_REGION: Region = {
  latitude: 44.0582,
  longitude: -121.3153,
  latitudeDelta: 0.045,
  longitudeDelta: 0.045,
};

const DARK_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#141414' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8B927C' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0a0a0a' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2a2a2a' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#111820' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1a241a' }] },
];

const LIGHT_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#EFE7DA' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#708489' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f5ede0' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#FFF9EF' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#DDE7E2' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#DCE7CF' }] },
];

const MAP_TOOL_SIZE = 44;
const RUN_PRIMARY_CONTROL_SIZE = 68;

function paceLabel(secPerMile: number): string {
  if (!secPerMile || !Number.isFinite(secPerMile)) return '--:--';
  const m = Math.floor(secPerMile / 60);
  const s = Math.round(secPerMile % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function routeRegion(points: RoutePoint[]): Region {
  if (points.length === 0) return BEND_REGION;
  const lats = points.map(p => p.latitude);
  const lngs = points.map(p => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.6, 0.012),
    longitudeDelta: Math.max((maxLng - minLng) * 1.6, 0.012),
  };
}

function routePointsToLatLng(points: RoutePoint[]): LatLng[] {
  return points.map(({ latitude, longitude }) => ({ latitude, longitude }));
}

async function getTrackingPermissionState(): Promise<TrackingPermissionState> {
  const [foreground, background] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
  ]);
  return {
    foreground: foreground.status,
    background: background.status,
  };
}

async function requestTrackingPermissionState(): Promise<TrackingPermissionState> {
  try {
    return await requestLocationRecovery();
  } catch {
    Alert.alert('Location unavailable', 'Check Settings > StrideOS > Location. Choose Always and enable Precise Location, then return to StrideOS.');
    return getTrackingPermissionState().catch(() => ({ foreground: 'unknown', background: 'unknown' }));
  }
}

function milesToMeters(miles: number): number {
  return miles * 1609.344;
}

function metersBetween(a: RoutePoint, b: RoutePoint): number {
  return milesToMeters(routeDistanceMiles([a, b]));
}

function closestRoutePoint(points: RoutePoint[], tap: RoutePoint): { point: RoutePoint; distanceMiles: number } | null {
  if (points.length === 0) return null;
  if (points.length === 1) return { point: points[0], distanceMiles: 0 };

  let accumulatedMiles = 0;
  let best = { point: points[0], distanceMiles: 0 };
  let bestMeters = Number.POSITIVE_INFINITY;
  for (let i = 1; i < points.length; i += 1) {
    const start = points[i - 1];
    const end = points[i];
    const latSpan = end.latitude - start.latitude;
    const lngSpan = end.longitude - start.longitude;
    const denominator = latSpan ** 2 + lngSpan ** 2;
    const ratio = denominator === 0
      ? 0
      : Math.max(0, Math.min(1, ((tap.latitude - start.latitude) * latSpan + (tap.longitude - start.longitude) * lngSpan) / denominator));
    const projected = {
      latitude: start.latitude + latSpan * ratio,
      longitude: start.longitude + lngSpan * ratio,
    };
    const meters = metersBetween(projected, tap);
    if (meters < bestMeters) {
      bestMeters = meters;
      best = {
        point: projected,
        distanceMiles: accumulatedMiles + routeDistanceMiles([start, projected]),
      };
    }
    accumulatedMiles += routeDistanceMiles([start, end]);
  }

  return best;
}

function routeProgressForLocation(route: RunRoute, point: RoutePoint): number {
  const closest = closestRoutePoint(route.points, point);
  return closest?.distanceMiles ?? 0;
}

function ElevationProfile({ profile, color }: { profile: number[]; color: string }) {
  if (profile.length < 2) return null;
  const min = Math.min(...profile);
  const max = Math.max(...profile);
  const range = Math.max(max - min, 10);

  return (
    <View style={styles.elevationProfile}>
      {profile.map((point, index) => {
        const heightPct = 24 + ((point - min) / range) * 76;
        return (
          <View
            key={`${point}-${index}`}
            style={[
              styles.elevationBar,
              {
                height: `${heightPct}%`,
                backgroundColor: color,
                opacity: 0.35 + (heightPct / 100) * 0.45,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

function ElevationPlaceholder({ label }: { label?: string }) {
  const C = useColors();
  return (
    <View style={[styles.elevationPlaceholder, { backgroundColor: C.bg, borderColor: C.border }]}>
      <Text style={[{ fontSize: 12, color: C.textMuted }]}>{label ?? 'Elevation profile coming soon'}</Text>
    </View>
  );
}

function RunStat({
  label,
  value,
  unit,
  color,
  muted,
}: {
  label: string;
  value: string;
  unit: string;
  color: string;
  muted: string;
}) {
  const { fontScale = 1 } = useWindowDimensions();
  return (
    <View style={[styles.runStatCell, { flexBasis: 110 * fontScale }]}>
      <Text style={[styles.runSecondaryValue, { color }]}>
        {value} <Text style={[styles.runSecondaryUnit, { color: muted }]}>{unit}</Text>
      </Text>
      <Text style={[styles.runMetricLabel, { color: muted }]}>{label}</Text>
    </View>
  );
}

function RunPrimaryMetrics({ time, distance, unit }: { time: string; distance: string; unit: string }) {
  const C = useColors();
  const { width, fontScale = 1 } = useWindowDimensions();
  const flexBasis = livePrimaryMetricBasis(time, distance, width - 48, fontScale);
  return <View style={styles.runPrimaryRow}>
    <View style={[styles.runPrimaryCell, { flexBasis }]}>
      <FittedMetricText value={time} primary align="center" color={C.text} />
      <Text style={[styles.runMetricLabel, { color: C.textMuted }]}>Time</Text>
    </View>
    <View style={[styles.runPrimaryCell, { flexBasis }]}>
      <FittedMetricText value={distance} unit={unit} primary align="center" color={C.accent} />
      <Text style={[styles.runMetricLabel, { color: C.textMuted }]}>Distance</Text>
    </View>
  </View>;
}

function speakCue(text: string, category: VoiceCueCategory = 'motivation'): void {
  enqueueVoiceCue(text, category);
}

function workoutSegments(workout: RichWorkout | null): RichWorkout['mainSet'] {
  if (!workout) return [];
  return [workout.warmup, ...workout.mainSet, workout.cooldown].filter(segment => segment.duration.trim().length > 0);
}


function coachingMoments(totalSeconds: number): number[] {
  if (totalSeconds < 1800) return [Math.round(totalSeconds * 0.55)];
  if (totalSeconds < 5400) return [Math.round(totalSeconds * 0.42), Math.round(totalSeconds * 0.78)];
  return [Math.round(totalSeconds * 0.25), Math.round(totalSeconds * 0.55), Math.round(totalSeconds * 0.82)];
}

function nearDistanceSplit(distanceMiles: number, intervalMiles: number): boolean {
  if (distanceMiles <= 0 || intervalMiles <= 0) return false;
  const offset = distanceMiles % intervalMiles;
  return offset <= 0.04 || intervalMiles - offset <= 0.04;
}

function runWalkIntervalsForSession(session: ReturnType<typeof useScheduledSessions>['activeTodayRun']): RunWalkInterval[] {
  const prescription = session?.runWalk;
  if (!prescription) return [];
  const intervals: RunWalkInterval[] = [];
  if (prescription.warmupMinutes > 0) {
    intervals.push({ kind: 'walk', durationSeconds: prescription.warmupMinutes * 60 });
  }
  for (let i = 0; i < prescription.rounds; i += 1) {
    intervals.push({ kind: 'run', durationSeconds: prescription.runSeconds });
    intervals.push({ kind: 'walk', durationSeconds: prescription.walkSeconds });
  }
  if (prescription.cooldownMinutes > 0) {
    intervals.push({ kind: 'walk', durationSeconds: prescription.cooldownMinutes * 60 });
  }
  return intervals;
}

// ─── Plan Tab ─────────────────────────────────────────────────────────────────
function PlanTab() {
  const [planDetailsOpen, setPlanDetailsOpen] = useState(false);
  const C = useColors();
  const router = useRouter();
  const mode = useThemeMode();
  const { units, treadmillPhonePlacementDefault, setTreadmillPhonePlacementDefault } = useSettingsStore();
  const showDataRichDetails = useExperienceModeAllows('data_rich');
  const imp = units === 'imperial';
  const pUnit = imp ? '/mi' : '/km';

  const weekPlan = useWeekPlan();
  const scheduled = useScheduledSessions(weekPlan);
  const beforeStart = weekPlan.metadata.currentWeek === 0;
  const todayYMD = toYMD(new Date());
  const customLogs = useCustomWorkoutStore(s => s.logs);
  const notTodayLogIds = useCustomWorkoutStore(s => s.notTodayLogIds);
  const markNotToday = useCustomWorkoutStore(s => s.markNotToday);
  const restoreLegacyLogToday = useCustomWorkoutStore(s => s.restoreLegacyLogToday);
  const [showAllSavedRuns, setShowAllSavedRuns] = useState(false);
  const customRuns = useCustomWorkoutStore(s => s.customRuns);
  const selectedTodayCustomRunId = useCustomWorkoutStore(s => s.selectedTodayCustomRunId);
  const selectedTodayDate = useCustomWorkoutStore(s => s.selectedTodayDate);
  const dismissedTodayCustomRunId = useCustomWorkoutStore(s => s.dismissedTodayCustomRunId);
  const selectCustomRunToday = useCustomWorkoutStore(s => s.selectCustomRunToday);
  const dismissCustomRunToday = useCustomWorkoutStore(s => s.dismissCustomRunToday);
  const deleteCustomRun = useCustomWorkoutStore(s => s.deleteCustomRun);
  const selectedCustomRunToday = selectedTodayDate === todayYMD
    ? customRuns.find(run => run.id === selectedTodayCustomRunId)
    : undefined;
  const dismissedCustomRunToday = selectedTodayDate === todayYMD
    ? customRuns.find(run => run.id === dismissedTodayCustomRunId)
    : undefined;
  const legacyCustomRunToday = customLogs.find(log =>
    log.date === todayYMD
    && log.category === 'running'
    && !notTodayLogIds.includes(log.id),
  );
  const dismissedLegacyRun = customLogs.find(log =>
    log.date === todayYMD && log.category === 'running' && notTodayLogIds.includes(log.id),
  );
  const customRunToday = selectedCustomRunToday ?? legacyCustomRunToday;

  async function useSavedCustomRun(runId: string) {
    const lease = captureOwnerLease(true);
    if (!lease) { Alert.alert('StrideOS Pro', 'Sign in online to use saved custom workouts.'); return; }
    try {
      await requireProAccess('custom-workouts');
      if (!ownerLeaseIsCurrent(lease, true)) return;
      assertProAccess('custom-workouts');
      if (!useCustomWorkoutStore.getState().customRuns.some(run => run.id === runId)) return;
      selectCustomRunToday(runId, todayYMD);
    } catch (error) { if (ownerLeaseIsCurrent(lease, true)) Alert.alert('StrideOS Pro', error instanceof Error ? error.message : 'Membership could not be verified.'); }
  }

  function confirmDeleteCustomRun(runId: string, runName: string) {
    Alert.alert(
      'Delete Custom Run?',
      `Delete "${runName}" from your saved custom runs? This does not delete logged activities.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteCustomRun(runId),
        },
      ],
    );
  }

  // Single source of truth for "today's workout": activeTodaySessions applies
  // the same selection/removal overrides (scheduledSessionSelectionStore)
  // that the Running tab's activeTodayRun uses, so "Perform Today" / "Remove
  // from Today" on a session stays consistent between the plan overview and
  // the Running surface instead of one showing a session the other hid.
  const todayEntries = scheduled.activeTodaySessions;
  const todayRunSession = todayEntries.find(e => e.activityType === 'run' || e.activityType === 'run_walk' || e.activityType === 'walk');
  const todayRaceEntry = (weekPlan.calendarMap.get(todayYMD) ?? []).find(e => e.type === 'race');
  const todayWorkout: RichWorkout | null =
    todayRunSession?.richWorkout
    ?? null;
  const isRestToday = !todayRaceEntry && !todayRunSession && !customRunToday;

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addCalendarDays(weekPlan.weekStartDate, i);
      const dateYMD = toYMD(date);
      const entries = scheduled.sessionsForDate(dateYMD);
      const primary = entries.find(entry => entry.priority === 'primary') ?? entries[0];
      const isToday = dateYMD === todayYMD;
      const isPast = dateYMD < todayYMD;
      return {
        key: dateYMD,
        label: date.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2),
        name: primary ? primary.title : 'Rest',
        zone: primary ? (primary.activityType === 'strength' ? 'Lift' : primary.activityType === 'race' ? 'Race' : 'Run') : 'Off',
        done: isPast && (primary ? primary.status === 'completed' : true),
        missed: primary?.status === 'missed',
        today: isToday,
        future: dateYMD > todayYMD,
      };
    });
  }, [scheduled, weekPlan.weekStartDate, todayYMD]);

  const activeZoneKey  = !beforeStart && todayWorkout ? todayWorkout.zone : null;
  const activeHrZone   = !beforeStart && todayWorkout ? todayWorkout.hrZoneTarget : null;

  const paceZones: { zone: string; label: string; pace: string; zoneKey: string }[] = [
    { zone: 'Recovery',     label: 'Zone 1', pace: imp ? ">11'00\"" : ">6'50\"", zoneKey: 'recovery'  },
    { zone: 'Easy Aerobic', label: 'Zone 2', pace: imp ? "9'14\""   : "5'44\"",  zoneKey: 'easy'      },
    { zone: 'Moderate',     label: 'Zone 3', pace: imp ? "8'40\""   : "5'23\"",  zoneKey: 'aerobic'   },
    { zone: 'Threshold',    label: 'Zone 4', pace: imp ? "7'30\""   : "4'39\"",  zoneKey: 'threshold' },
    { zone: 'VO₂ Max',      label: 'Zone 5', pace: imp ? "6'20\""   : "3'56\"",  zoneKey: 'vo2'       },
    { zone: 'Anaerobic',    label: 'Zone 6', pace: imp ? "<5'50\""  : "<3'37\"", zoneKey: 'anaerobic' },
  ];

  return (
    <ScrollView contentContainerStyle={styles.runScrollContent} showsVerticalScrollIndicator={false}>
      {/* Week mini-calendar */}
      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>THIS WEEK</Text>
          <Text style={[{ fontSize: 11, color: C.textMuted }]}>
            {weekPlan.weekStartDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
            {' – '}
            {addCalendarDays(weekPlan.weekStartDate, 6).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </Text>
        </View>
        {beforeStart ? (
          <Text style={[{ fontSize: 12, color: C.textMuted, marginTop: 8, lineHeight: 17 }]}>
            {weekPlan.metadata.startsOn
              ? `Your plan starts ${weekPlan.metadata.startsOn}.`
              : weekPlan.metadata.trainingMode === 'open' ? 'Open training — record workouts at your own pace. Choose a goal whenever you are ready.' : 'Set a program start date in Settings to see your week here.'}
          </Text>
        ) : (
          <>
            <View style={styles.dayRow}>
              {weekDays.map(d => (
                <View
                  key={d.key}
                  style={[
                    styles.dayCol,
                    d.today && { backgroundColor: C.primary, borderRadius: 8, paddingVertical: 8 },
                    d.future && { opacity: 0.5 },
                  ]}
                >
                  <Text style={[styles.dayLabel, { color: d.today ? C.onPrimary : d.done ? C.positive : d.missed ? C.critical : C.textDim }]}>{d.label}</Text>
                  <Text style={[styles.dayName, { color: d.today ? C.onPrimary : C.text, fontSize: 10 }]} numberOfLines={1}>{d.name}</Text>
                  <View style={[styles.dayZoneBadge, { backgroundColor: d.today ? 'rgba(10,10,10,0.14)' : C.cardAlt }]}>
                    <Text style={[{ fontSize: 8, fontWeight: '700', color: d.today ? C.onPrimary : C.textDim }]}>{d.zone}</Text>
                  </View>
                  {d.done ? (
                    <Text style={[{ fontSize: 12, color: C.positive }]}>✓</Text>
                  ) : d.missed ? (
                    <Text style={[{ fontSize: 10, color: C.critical }]}>✕</Text>
                  ) : d.today ? (
                    <Text style={[{ fontSize: 8, fontWeight: '700', color: C.onPrimary }]}>NOW</Text>
                  ) : (
                    <Text style={[{ fontSize: 12, color: C.textDim }]}>–</Text>
                  )}
                </View>
              ))}
            </View>
            {weekPlan.metadata.focus || weekPlan.adaptations.length ? <>
              <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: planDetailsOpen }}
                onPress={() => setPlanDetailsOpen(open => !open)} style={{ minHeight: 44, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Text style={{ color: C.primary, fontWeight: '600' }}>Plan details</Text>
                <Ionicons name={planDetailsOpen ? 'chevron-up' : 'chevron-down'} size={14} color={C.primary} />
              </TouchableOpacity>
              {planDetailsOpen ? <View style={{ gap: 8 }}>
                {weekPlan.metadata.focus ? <Text style={{ fontSize: 13, color: C.text, lineHeight: 19 }}>{weekPlan.metadata.focus}</Text> : null}
                {weekPlan.adaptations.map(note => <Text key={note} style={{ fontSize: 12, color: C.textMuted, lineHeight: 17 }}>{note}</Text>)}
              </View> : null}
            </> : null}
          </>
        )}
      </View>

      {/* Today's Run */}
      {beforeStart ? (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>TODAY'S RUN</Text>
          <Text style={[styles.subTitle, { color: C.text, marginTop: 8 }]}>
            {weekPlan.metadata.trainingMode === 'open' ? 'Open training' : weekPlan.metadata.startsOn ? `Your plan starts ${weekPlan.metadata.startsOn}` : 'Your plan hasn\'t started yet'}
          </Text>
          <Text style={[{ fontSize: 13, color: C.textMuted, marginTop: 6, lineHeight: 18 }]}>
            {weekPlan.metadata.trainingMode === 'open' ? 'Use the Active tab to record a run, or choose your next goal when it suits you.' : 'Set a goal and program start date in onboarding or Settings to see a personalized week here.'}
          </Text>
          {weekPlan.metadata.trainingMode === 'open' ? <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/(tabs)/settings/next-goal' as never)} style={{ minHeight: 44, justifyContent: 'center', marginTop: 8 }}>
            <Text style={{ color: C.primary, fontWeight: '700' }}>Choose a goal</Text>
          </TouchableOpacity> : null}
        </View>
      ) : customRunToday ? (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.primary, borderWidth: 1.5 }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>TODAY'S CUSTOM RUN</Text>
          <Text style={[styles.subTitle, { color: C.text, marginTop: 8 }]}>
            {'name' in customRunToday
              ? customRunToday.name
              : customRunToday.notes?.split(' — ')[0] || displayLabel(customRunToday.runType) || 'Custom Run'}
          </Text>
          <Text style={[{ fontSize: 13, color: C.textMuted, marginTop: 6 }]}>
            {customRunToday.durationMinutes ? `${Math.round(customRunToday.durationMinutes)} min` : ''}
            {customRunToday.durationMinutes && customRunToday.distanceMiles ? ' · ' : ''}
            {customRunToday.distanceMiles ? `${customRunToday.distanceMiles.toFixed(2)} mi` : ''}
          </Text>
          <TouchableOpacity
            style={{ alignSelf: 'flex-start', marginTop: 12, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: C.cardAlt }}
            onPress={() => 'parameters' in customRunToday ? dismissCustomRunToday(todayYMD) : markNotToday(customRunToday.id)}
          >
            <Text style={{ color: C.textMuted, fontSize: 12, fontWeight: '700' }}>Not Today</Text>
          </TouchableOpacity>
          {'parameters' in customRunToday ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <TouchableOpacity
                style={{ alignSelf: 'flex-start', marginTop: 8, paddingVertical: 6, paddingHorizontal: 10 }}
                onPress={() => router.push({ pathname: '/(tabs)/training/run-creator', params: { editId: customRunToday.id } } as never)}
              >
                <Text style={{ color: C.primary, fontSize: 12, fontWeight: '700' }}>Edit Workout</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ alignSelf: 'flex-start', marginTop: 8, paddingVertical: 6, paddingHorizontal: 10 }}
                onPress={() => confirmDeleteCustomRun(customRunToday.id, customRunToday.name)}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${customRunToday.name}`}
              >
                <Text style={{ color: C.critical, fontSize: 12, fontWeight: '700' }}>Delete Workout</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : todayRaceEntry ? (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: '#DCC0A7', borderWidth: 1.5 }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>TODAY'S RUN</Text>
          <Text style={[styles.subTitle, { color: C.text, marginTop: 8 }]}>{todayRaceEntry.label}</Text>
          <Text style={[{ fontSize: 13, color: C.textMuted, marginTop: 6 }]}>Good luck out there — trust your training.</Text>
        </View>
      ) : isRestToday || !todayWorkout || todayWorkout.type === 'rest' ? (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>TODAY'S RUN</Text>
          <Text style={[styles.subTitle, { color: C.text, marginTop: 8 }]}>Rest Day</Text>
          <Text style={[{ fontSize: 13, color: C.textMuted, marginTop: 6 }]}>No structured session today — prioritize sleep and recovery.</Text>
          <TouchableOpacity
            style={{ alignSelf: 'flex-start', marginTop: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: C.primaryDim }}
            onPress={() => router.push('/(tabs)/training/run-creator' as never)}
            accessibilityRole="button"
            accessibilityLabel="Build custom running workout"
          >
            <Text style={{ color: C.primary, fontSize: 12, fontWeight: '800' }}>Build Workout</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>TODAY'S RUN</Text>
          <Text style={[styles.subTitle, { color: C.text, marginTop: 8 }]}>{todayWorkout.title}</Text>
          <Text style={[{ fontSize: 13, color: C.textMuted, marginBottom: 10 }]}>{todayWorkout.purpose}</Text>
          <View style={[styles.paceBox, { backgroundColor: C.cardAlt }]}>
            <Text style={[{ fontSize: 10, fontWeight: '700', color: C.textDim, letterSpacing: 0.7, marginBottom: 6 }]}>TARGET PACE</Text>
            <Text style={[{ fontSize: 26, fontWeight: '800', color: C.text }]}>{todayWorkout.paceGuidance.targetPace}</Text>
            <View style={[{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: C.border }]}>
              <Text style={[{ fontSize: 11, color: C.textMuted, lineHeight: 16 }]}>{todayWorkout.paceGuidance.description}</Text>
            </View>
          </View>
          {/* Scheduled and deload days can still be replaced with a custom build. */}
          <TouchableOpacity
            style={{ alignSelf: 'flex-start', marginTop: 12, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: C.primaryDim }}
            onPress={() => router.push('/(tabs)/training/run-creator' as never)}
            accessibilityRole="button"
            accessibilityLabel="Build a custom workout instead of today's scheduled run"
          >
            <Text style={{ color: C.primary, fontSize: 12, fontWeight: '800' }}>Build Custom Workout Instead</Text>
          </TouchableOpacity>
        </View>
      )}

      {!customRunToday && (dismissedCustomRunToday || dismissedLegacyRun) ? (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>CUSTOM RUN SAVED</Text>
          <Text style={[{ fontSize: 13, color: C.textMuted, marginTop: 6, lineHeight: 18 }]}>Your custom run was removed from today only. The workout, route, logs, and generated plan were not deleted.</Text>
          <TouchableOpacity
            style={{ alignSelf: 'flex-start', marginTop: 10, paddingVertical: 7, paddingHorizontal: 11, borderRadius: 8, backgroundColor: C.primaryDim }}
            onPress={() => dismissedCustomRunToday
              ? void useSavedCustomRun(dismissedCustomRunToday.id)
              : dismissedLegacyRun ? restoreLegacyLogToday(dismissedLegacyRun.id) : undefined}
          >
            <Text style={{ color: C.primary, fontSize: 12, fontWeight: '700' }}>Restore for Today</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {customRuns.length > 0 ? (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>SAVED CUSTOM RUNS</Text>
          <View style={{ gap: 8, marginTop: 8 }}>
            {(showAllSavedRuns ? customRuns : customRuns.slice(0, 5)).map(run => (
              <View
                key={run.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 8, backgroundColor: C.cardAlt }}
              >
                <TouchableOpacity
                  style={{ flex: 1 }}
                  onPress={() => { void useSavedCustomRun(run.id); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${run.name} for today`}
                >
                  <Text style={{ color: C.text, fontSize: 13, fontWeight: '700' }}>{run.name}</Text>
                  <Text style={{ color: C.textMuted, fontSize: 11, marginTop: 2 }}>{run.durationMinutes} min · {run.distanceMiles.toFixed(2)} mi · Select for today</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => router.push({ pathname: '/(tabs)/training/run-creator', params: { editId: run.id } })}
                  style={styles.savedRunAction}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${run.name} in Build a Run`}
                >
                  <Ionicons name="create-outline" size={18} color={C.primary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => confirmDeleteCustomRun(run.id, run.name)}
                  style={styles.savedRunAction}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${run.name}`}
                >
                  <Ionicons name="trash-outline" size={17} color={C.critical} />
                </TouchableOpacity>
              </View>
            ))}
            {customRuns.length > 5 ? (
              <Button label={showAllSavedRuns ? 'Show fewer workouts' : `Show all ${customRuns.length} workouts`}
                variant="tertiary" size="sm" expanded={showAllSavedRuns}
                onPress={() => setShowAllSavedRuns(value => !value)} />
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Pace zones */}
      {showDataRichDetails ? <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.cardLabel, { color: C.textDim }]}>V·DOT PACE ZONES</Text>
        <View style={{ gap: 6, marginTop: 10 }}>
          {paceZones.map(z => {
            const active = z.zoneKey === activeZoneKey;
            return (
              <View
                key={z.zone}
                style={[
                  styles.zoneRow,
                  active
                    ? { backgroundColor: C.primaryDim, borderWidth: 1.5, borderColor: C.primary }
                    : { backgroundColor: C.cardAlt },
                ]}
              >
                <View>
                  <Text style={[{ fontSize: 13, fontWeight: '700', color: C.text }]}>{z.zone}</Text>
                  <Text style={[{ fontSize: 11, color: C.textMuted }]}>{z.label}{active ? ' · Today' : ''}</Text>
                </View>
                <Text style={[{ fontSize: 13, fontWeight: '700', color: active ? C.primary : C.textMuted }]}>{z.pace} {pUnit}</Text>
              </View>
            );
          })}
        </View>
      </View> : null}

      {/* HR Zones */}
      {showDataRichDetails ? <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.cardLabel, { color: C.textDim }]}>HEART RATE ZONES</Text>
        <View style={{ gap: 6, marginTop: 10 }}>
          {[
            { name: 'Zone 1 · Recovery', range: '< 114 bpm', dot: '#8B9080', hrZone: 1 },
            { name: 'Zone 2 · Easy Aerobic', range: '114–133 bpm', dot: C.primary, hrZone: 2 },
            { name: 'Zone 3 · Moderate', range: '133–152 bpm', dot: C.warning, hrZone: 3 },
            { name: 'Zone 4 · Threshold', range: '152–171 bpm', dot: C.critical, hrZone: 4 },
            { name: 'Zone 5 · Max', range: '171+ bpm', dot: '#B84040', hrZone: 5 },
          ].map(z => {
            const active = z.hrZone === activeHrZone;
            return (
              <View
                key={z.name}
                style={[
                  styles.zoneRow,
                  active
                    ? { backgroundColor: C.primaryDim, borderWidth: 1.5, borderColor: C.primary }
                    : { backgroundColor: C.cardAlt },
                ]}
              >
                <View>
                  <Text style={[{ fontSize: 13, fontWeight: '700', color: C.text }]}>{z.name}</Text>
                  <Text style={[{ fontSize: 11, color: C.textMuted }]}>{z.range}{active ? " · Today's target" : ''}</Text>
                </View>
                <View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: z.dot }]} />
              </View>
            );
          })}
        </View>
      </View> : null}
    </ScrollView>
  );
}

// ─── Active Tab ────────────────────────────────────────────────────────────────
function liveRunCompletionKey(
  _kind: 'gps_run' | 'treadmill_run',
  workoutInstanceId: string | null | undefined,
  startedAt: number | null | undefined,
): string {
  return runCompletionKey(workoutInstanceId, startedAt);
}

function ActiveTab({ onFinished, onOpenRoutes, fullScreen = false, requestedSessionId, requestedCustomRunId, activityRunMode }: {
  onFinished?: (activityId?: string) => void;
  onOpenRoutes?: () => void;
  fullScreen?: boolean;
  requestedSessionId?: string;
  requestedCustomRunId?: string;
  activityRunMode?: string;
}) {
  const C = useColors();
  const router = useRouter();
  const mode = useThemeMode();
  const insets = useSafeAreaInsets();
  const raceParams = useLocalSearchParams<{ raceId?: string }>();
  const plannedRaces = useTrainingPlanStore(state => state.races);
  const activeAthleteId = useProfileStore(state => state.activeAthleteId);
  const [pendingRaceEvent, setPendingRaceEvent] = useState<RaceEventSnapshot | null>(null);
  const selectedRaceParam = useRef<string | null>(null);
  const raceEvents = useMemo(() => plannedRaces.flatMap(race => {
    try { return [raceEventSnapshot(race)]; } catch { return []; }
  }), [plannedRaces]);
  const {
    units,
    treadmillPhonePlacementDefault,
    setTreadmillPhonePlacementDefault,
    voiceCueMode,
    voiceCuePreferences,
    setVoiceCuePreference,
    announceAutoPause,
    announceAutoResume,
    setAnnounceAutoPause,
    setAnnounceAutoResume,
    showWatchSyncDetails,
    voiceDistanceUpdateInterval,
  } = useSettingsStore();
  const calibration = useCalibration();
  const {
    fatigueScore,
    recoveryScore,
    currentWeek,
    setFatigueScore,
    setRecentEasyLoad,
  } = useAthleteStore();
  const saveLiveRun = useWorkoutStore(s => s.saveLiveRun);
  const imp = units === 'imperial';
  const plannerReminder = useHydrationPlannerStore();
  const plannerWeightKg = useOnboardingStore(s => s.data.weightKg || 70);
  const {
    isActive,
    isPaused,
    startTime,
    lastGoodFixAt,
    pausedAt,
    pausedDurationMs,
    distanceMiles,
    currentPaceSecPerMile,
    averagePaceSecPerMile,
    elevationGainFt,
    coordinates,
    runMode,
    standaloneRunWalk,
    goalMinutes,
    goalMiles,
    targetPaceSecPerMile,
    raceLink,
    plannedWorkout,
    scheduledSessionId: activeScheduledSessionId,
    workoutInstanceId,
    watchRecording,
    completionRequestedAt,
    lastHeartRateSample,
    lastCadenceSample,
    lastPowerSample,
    startRun,
    pauseRun,
    resumeRun,
    finishRun,
    cancelRun,
    clearCompletionRequest,
    environment,
    treadmillSegments,
    currentSpeedMph,
    manualDistanceMiles,
    distanceSource,
    currentIntervalIndex,
    lastEnvironmentPreference,
    autoPauseState,
    confirmTreadmillSpeed,
    setManualLiveDistance,
    setEquipmentLiveDistance,
    setEquipmentLiveSpeed,
    advanceInterval,
    setLastEnvironmentPreference,
  } = useActiveRunStore();
  const weekPlan = useWeekPlan();
  const activeScheduled = useScheduledSessions(weekPlan);
  const requestedSession = requestedSessionId
    ? activeScheduled.activeTodaySessions.find(session =>
      session.scheduledSessionId === requestedSessionId && canStartScheduledWorkout(session)) ?? null
    : activeScheduled.activeTodayRun;
  const todayPlannedSession = isActive
    ? (activeScheduledSessionId ? activeScheduled.getSessionById(activeScheduledSessionId) : null)
    : requestedCustomRunId ? null : requestedSession;
  const todayPlannedWorkout = todayPlannedSession?.richWorkout ?? null;
  const todayYMD = toYMD(new Date());
  const customRuns = useCustomWorkoutStore(s => s.customRuns);
  const selectedTodayCustomRunId = useCustomWorkoutStore(s => s.selectedTodayCustomRunId);
  const selectedTodayDate = useCustomWorkoutStore(s => s.selectedTodayDate);
  const selectedRunId = requestedCustomRunId
    ?? (!activityRunMode && !requestedSessionId && selectedTodayDate === todayYMD ? selectedTodayCustomRunId : null);
  const selectedCustomRun = customRuns.find(run => run.id === selectedRunId) ?? null;
  const selectedCustomWorkout = useMemo(
    () => selectedCustomRun ? customRunToRichWorkout(selectedCustomRun) : null,
    [selectedCustomRun],
  );
  const workoutForStart = selectedCustomWorkout ?? todayPlannedWorkout;
  const usingCustomWorkout = Boolean(selectedCustomWorkout);
  const runWalkForStart = usingCustomWorkout ? null : todayPlannedSession?.runWalk;
  const routeAttachment = useRouteStore(s => s.routeAttachment);
  const attachedRoute = useRouteStore(s => s.routes.find(r => r.id === s.routeAttachment.routeId) ?? null);
  const plannedRoute=useMemo(()=>effectiveAttachedRoute(attachedRoute,routeAttachment),[attachedRoute,routeAttachment]);
  const liveRouteSnapshot=useActiveRunStore(s=>s.routeSnapshot);
  const selectedRoute=isActive?liveRouteSnapshot:plannedRoute;
  const geographicSections=useMemo(()=>selectedRoute?(selectedRoute.sections??legacyRouteSections(selectedRoute.segments,routeGeometryMeters(selectedRoute.points))):[],[selectedRoute]);
  const detachRouteFromToday = useRouteStore(s => s.detachRouteFromToday);
  const reverseAttachedRoute = useRouteStore(s => s.reverseAttachedRoute);
  const liveSensorReadings = useLiveSensorStore(s => s.readings);
  const [runOptionsOpen, setRunOptionsOpen] = useState(false);
  const openRunOptions = () => {
    playNavigationHaptic();
    setRunOptionsOpen(true);
  };
  const closeRunOptions = useCallback(() => setRunOptionsOpen(false), []);
  useFixedBackAction(runOptionsOpen ? closeRunOptions : undefined);
  useEffect(() => {
    if (!runOptionsOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      closeRunOptions();
      return true;
    });
    return () => subscription.remove();
  }, [closeRunOptions, runOptionsOpen]);
  const [showRouteActions, setShowRouteActions] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [watchStatus, setWatchStatus] = useState<StrideWatchStatus>(() => getStrideWatchStatus());
  const runWatchStart = useWatchStartRequest(setWatchStatus, workoutInstanceId);
  const [permission, setPermission] = useState<TrackingPermissionState>({ foreground: 'unknown', background: 'unknown' });
  const [turnGuidance, setTurnGuidance] = useState<RouteGuidancePlan | null>(null);
  const [turnGuidanceProgress, setTurnGuidanceProgress] = useState<RouteGuidanceProgress | null>(null);
  const [pendingMode, setPendingMode] = useState<RunMode>(() => (requestedSessionId || requestedCustomRunId || selectedCustomWorkout ? 'workout' : 'quick'));
  useEffect(() => {
    if (isActive || !raceParams.raceId || selectedRaceParam.current === raceParams.raceId) return;
    const event = raceEvents.find(item => item.id === raceParams.raceId);
    if (!event) return;
    selectedRaceParam.current = event.id;
    setPendingRaceEvent(event); setPendingMode('race');
  }, [isActive, raceEvents, raceParams.raceId]);
  // An explicit library preview takes precedence over the daily selection.
  useEffect(() => {
    if ((requestedSessionId || requestedCustomRunId || selectedCustomWorkout?.id) && !isActive && !raceParams.raceId) setPendingMode('workout');
  }, [requestedSessionId, requestedCustomRunId, selectedCustomWorkout?.id, isActive, raceParams.raceId]);
  const requestedWorkoutUnavailable = Boolean((requestedSessionId || requestedCustomRunId) && pendingMode === 'workout' && !workoutForStart && !runWalkForStart);
  const [pendingEnvironment, setPendingEnvironment] = useState<RunEnvironment>(() => activityRunMode ? 'outdoor' : lastEnvironmentPreference);
  useEffect(() => {
    if (activityRunMode && !isActive) {
      setPendingEnvironment('outdoor');
      setPendingMode(requestedSessionId ? 'workout' : 'quick');
    }
  }, [activityRunMode, requestedSessionId, isActive]);
  const [pendingTreadmillPlacement, setPendingTreadmillPlacement] = useState<TreadmillPhonePlacement>(() => treadmillPhonePlacementDefault);
  const [showTreadmillCompletion, setShowTreadmillCompletion] = useState(false);
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const treadmillCompletionRef = useRef<{
    estimateMiles: number;
    movingSeconds: number;
    estimateSource: DistanceSource;
    workoutInstanceId: string | null;
    startedAt: number | null;
    endedAt: number;
  } | null>(null);
  const [goalMinutesInput, setGoalMinutesInput] = useState(45);
  const [goalMilesInput, setGoalMilesInput] = useState(5);
  const [raceMilesInput, setRaceMilesInput] = useState(13.1);
  const [racePaceSecInput, setRacePaceSecInput] = useState(540);
  const [goalPickerFor, setGoalPickerFor] = useState<null | 'time' | 'distance' | 'raceDist' | 'racePace'>(null);
  const workoutSegmentStartRef = useRef<{ index: number; elapsed: number; miles: number } | null>(null);
  const paceCueStateRef = useRef<PaceCueState>(INITIAL_PACE_CUE_STATE);
  const previousTurnGuidanceProgress = useRef<RouteGuidanceProgress | null>(null);
  const lastTurnAnnouncementRef = useRef<string | null>(null);
  const lastTurnSpokenAt=useRef(0);
  const guidanceAlertRef = useRef<GuidanceAlertState>(INITIAL_GUIDANCE_ALERT_STATE);
  const effortCueRef = useRef<EffortCueState>({ consecutiveHighSamples: 0, consecutiveLowSamples: 0, wasOutOfRange: false, lastCueElapsedSeconds: -9999 });
  const reminderCueRef = useRef({ lastHydrationCueSec: 0, lastFuelCueSec: 0 });
  const runWalkCueRef = useRef(0);
  const coachMomentRef = useRef(0);
  const goalDoneRef = useRef(false);
  const stopInFlightRef = useRef(false);
  const [savingRun, setSavingRun] = useState(false);
  const lastMirroredAutoPauseDecisionRef = useRef<number | null>(null);
  const activeMapRef = useRef<MapViewRef>(null);
  const [mapType, setMapType] = useState<'standard' | 'hybrid'>('standard');
  const runState: RunState = !isActive ? 'idle' : isPaused ? 'paused' : 'active';

  // Display-only watch listeners. Applying watch pause/resume/end to the run
  // store, sensor readings, and live activities is owned solely by
  // WatchWorkoutBridge (mounted once in app/_layout.tsx); doing it here as well
  // would double-apply events and could save a run twice.
  useEffect(() => {
    const statusSub = addStrideWatchStatusListener(setWatchStatus);
    const errorSub = addStrideWatchErrorListener(event => {
      setWatchStatus(current => ({ ...current, lastError: event.message }));
    });

    activateStrideWatchConnectivity().then(setWatchStatus).catch(() => undefined);

    return () => {
      statusSub?.remove();
      errorSub?.remove();
    };
  }, []);

  function connectRunWatch(expectedId = useActiveRunStore.getState().workoutInstanceId) {
    const started = useActiveRunStore.getState();
    const lease = captureOwnerLease();
    const isCurrent = () => {
      const current = useActiveRunStore.getState();
      return !!lease && ownerLeaseIsCurrent(lease) && current.isActive && !current.isPaused
        && current.completionRequestedAt == null && current.workoutInstanceId === expectedId;
    };
    if (!expectedId || !isCurrent()) return;
    void runWatchStart.request({
      workoutInstanceId: expectedId,
      workoutKind: 'run',
      isCurrent,
      getStatus: getStrideWatchStatus,
      activate: activateStrideWatchConnectivity,
      setContext: async () => undefined,
      start: () => startStrideWatchRun({ workoutInstanceId: expectedId,
        title: started.plannedWorkout?.title ?? (started.runMode === 'race' ? 'StrideOS Race' : 'StrideOS Run'),
        environment: started.environment,
        targetZone: started.runMode === 'race' ? 3 : started.plannedWorkout?.hrZoneTarget ?? null }),
    });
  }

  async function centerOnMyLocation() {
    const lastCoord = coordinates.at(-1);
    let target = lastCoord ? { latitude: lastCoord.lat, longitude: lastCoord.lng } : null;
    if (!target) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
      if (!location) return;
      target = { latitude: location.coords.latitude, longitude: location.coords.longitude };
    }
    activeMapRef.current?.animateToRegion({ ...target, latitudeDelta: 0.012, longitudeDelta: 0.012 }, 350);
  }

  useEffect(() => {
    getTrackingPermissionState()
      .then(setPermission)
      .catch(() => setPermission({ foreground: 'unknown', background: 'unknown' }));
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void getTrackingPermissionState().then(setPermission).catch(() => undefined);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const tick = () => {
      const currentPausedMs = isPaused && pausedAt ? Date.now() - pausedAt : 0;
      setElapsed(startTime ? Math.max(0, Math.floor((Date.now() - startTime - pausedDurationMs - currentPausedMs) / 1000)) : 0);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isPaused, pausedAt, pausedDurationMs, startTime]);

  useEffect(() => {
    if (!isActive || environment !== 'outdoor' || !autoPauseState?.lastDecisionAtMs) return;
    if (autoPauseState.manualPaused) return;
    if (lastMirroredAutoPauseDecisionRef.current === autoPauseState.lastDecisionAtMs) return;

    lastMirroredAutoPauseDecisionRef.current = autoPauseState.lastDecisionAtMs;
    if (autoPauseState.paused && isPaused) {
      pauseStrideWatchRun(workoutInstanceId).then(setWatchStatus).catch(() => undefined);
    } else if (!autoPauseState.paused && !isPaused) {
      resumeStrideWatchRun(workoutInstanceId).then(setWatchStatus).catch(() => undefined);
    }
  }, [
    autoPauseState?.lastDecisionAtMs,
    autoPauseState?.manualPaused,
    autoPauseState?.paused,
    environment,
    isActive,
    isPaused,
    workoutInstanceId,
  ]);

  useEffect(() => {
    previousTurnGuidanceProgress.current = null;
    lastTurnAnnouncementRef.current = null;
    setTurnGuidanceProgress(null);
    workoutSegmentStartRef.current = isActive ? { index: 0, elapsed: 0, miles: 0 } : null;
    runWalkCueRef.current = 0;
    coachMomentRef.current = 0;
  }, [isActive, selectedRoute?.id]);

  useEffect(() => {
    if(isActive) return;
    previousTurnGuidanceProgress.current = null;
    lastTurnAnnouncementRef.current = null;
    setTurnGuidanceProgress(null);
  }, [isActive, routeAttachment.direction, routeAttachment.status]);

  useEffect(() => {
    let cancelled = false;
    previousTurnGuidanceProgress.current = null;
    lastTurnAnnouncementRef.current = null;
    setTurnGuidanceProgress(null);
    if (!selectedRoute) {
      setTurnGuidance(null);
      return undefined;
    }
    buildRouteGuidance(selectedRoute.points, 'walking', selectedRoute.maneuvers)
      .then(plan => {
        if (!cancelled) setTurnGuidance(plan);
      })
      .catch(() => {
        if (!cancelled) setTurnGuidance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRoute]);

  function confirmReverseRoute() {
    if(isActive) return;
    const lease=captureOwnerLease();
    if(!lease) return;
    const preview=effectiveAttachedRoute(attachedRoute,{...routeAttachment,direction:routeAttachment.direction==='reverse'?'forward':'reverse'});
    Alert.alert('Review reversed route',routeSectionSummary(preview?.sections??[],imp)||'The route direction will change for your next run.',[
      {text:'Cancel',style:'cancel'},
      {text:'Use this direction',onPress:()=>{if(ownerLeaseIsCurrent(lease)) reverseAttachedRoute();}},
    ]);
    setShowRouteActions(false);
  }

  function removeRouteFromToday() {
    if(isActive) { Alert.alert('Current route is fixed','Saved route changes apply to your next run.'); return; }
    detachRouteFromToday();
    setShowRouteActions(false);
    setTurnGuidance(null);
    setTurnGuidanceProgress(null);
    previousTurnGuidanceProgress.current = null;
    lastTurnAnnouncementRef.current = null;
    speakCue('Route guidance stopped. Continuing in free run mode.', 'navigation');
  }

  useEffect(() => {
    if (!isActive || !completionRequestedAt) return;
    void stop();
  }, [clearCompletionRequest, completionRequestedAt, isActive]);

  async function start(confirmedRaceDate?: string) {
    if (requestedWorkoutUnavailable) {
      Alert.alert('Workout unavailable', requestedCustomRunId
        ? 'Open your saved workouts to choose a run.'
        : 'Check Calendar for the latest schedule, or choose another run mode.');
      return;
    }
    if (!activeSessionStoresHydrated()) {
      Alert.alert('Restoring session', 'StrideOS is restoring your active-session state. Try again in a moment.');
      return;
    }
    const conflict = getConflictingActiveSession('running');
    if (conflict) {
      const stale = isActiveSessionStale();
      Alert.alert(
        'Another session is active',
        stale
          ? `${conflict.name} started a while ago and is still open. Continue it, or end it and start this run.`
          : `${conflict.name} is still in progress. Continue it or end it before starting a run.`,
        [
          {
            text: 'Continue Current Session',
            onPress: () => router.push(conflict.route as never),
          },
          {
            text: 'End Previous Session and Start New',
            style: 'destructive',
            onPress: () => { void discardActiveSession(conflict).then(() => start()); },
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
      return;
    }
    setLastEnvironmentPreference(pendingEnvironment);
    const customStartLease = pendingMode === 'workout' && usingCustomWorkout ? captureOwnerLease(true) : null;
    if (pendingMode === 'workout' && usingCustomWorkout) {
      try { await requireProAccess('custom-workouts'); }
      catch (error) { Alert.alert('StrideOS Pro', error instanceof Error ? error.message : 'Membership could not be verified.'); return; }
      if (!customStartLease || !ownerLeaseIsCurrent(customStartLease, true)) return;
    }
    const startWorkout = pendingMode === 'workout' ? workoutForStart : null;
    // Picker values are in display units; the store always holds miles and sec/mi.
    const toMiles = (v: number) => imp ? v : v / 1.609344;
    const toSecPerMile = (v: number) => imp ? v : v * 1.609344;
    const config: RunModeConfig =
      pendingMode === 'time'     ? { mode: 'time', goalMinutes: goalMinutesInput } :
      pendingMode === 'distance' ? { mode: 'distance', goalMiles: toMiles(goalMilesInput) } :
      pendingMode === 'race'     ? { mode: 'race', goalMiles: toMiles(raceMilesInput), targetPaceSecPerMile: toSecPerMile(racePaceSecInput) } :
      pendingMode === 'workout' && (startWorkout || runWalkForStart) ? { mode: 'workout', scheduledSessionId: usingCustomWorkout ? undefined : todayPlannedSession?.scheduledSessionId } :
      { mode: 'quick' };
    const raceOwner = pendingMode === 'race' && pendingRaceEvent ? captureOwnerLease() : null;
    if (pendingMode === 'race' && pendingRaceEvent) {
      if (!raceOwner || !ownerLeaseIsCurrent(raceOwner) || activeAthleteId !== 'athlete_default') {
        Alert.alert('Race unavailable', 'Use the original athlete profile and confirm its account before linking a race.'); return;
      }
      const currentRace = useTrainingPlanStore.getState().races.find(item => item.id === pendingRaceEvent.id);
      let currentEvent: RaceEventSnapshot | null = null;
      try { if (currentRace) currentEvent = raceEventSnapshot(currentRace); } catch { /* Re-select an invalid/edited event. */ }
      if (!currentRace || JSON.stringify(currentEvent) !== JSON.stringify(pendingRaceEvent)) {
        Alert.alert('Race changed', 'Choose the race again to review its current date and distance.'); return;
      }
      if (pendingEnvironment !== 'outdoor') {
        Alert.alert('Link after saving', 'Record the indoor run, then use Link to race from its saved activity.'); return;
      }
      if (pendingRaceEvent.date !== todayDateOnly() && confirmedRaceDate !== `${pendingRaceEvent.id}:${pendingRaceEvent.date}`) {
        Alert.alert('Race date differs', `${pendingRaceEvent.name} is scheduled for ${pendingRaceEvent.date}. Record it today?`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Record this race', onPress: () => { void start(`${pendingRaceEvent.id}:${pendingRaceEvent.date}`); } },
        ]); return;
      }
      config.raceLink = createRaceActivityLink(currentRace, raceOwner.ownerUserId, Date.now());
      config.goalMiles = pendingRaceEvent.distanceMeters / 1609.344;
    }
    config.environment = pendingEnvironment;
    config.standaloneRunWalk = activityRunMode === 'run_walk' && config.mode === 'quick';
    if (pendingEnvironment === 'indoor') {
      config.treadmillPhonePlacement = pendingTreadmillPlacement;
      setTreadmillPhonePlacementDefault(pendingTreadmillPlacement);
    }

    // Indoor: never request location permission, never start GPS tasks, no
    // map/route. Outdoor: request background location before committing to
    // starting (unchanged behavior).
    if (pendingEnvironment === 'outdoor') {
      try {
        const nextPermission = await requestTrackingPermissionState();
        setPermission(nextPermission);
        if (nextPermission.foreground !== 'granted' || nextPermission.background !== 'granted') {
          Alert.alert(
            'Background location needed',
            'StrideOS needs Always/background location to keep recording the route when the phone locks.',
          );
          return;
        }
      } catch (error) {
        Alert.alert('Location unavailable', error instanceof Error ? error.message : 'Could not start GPS tracking.');
        return;
      }
    }

    workoutSegmentStartRef.current = { index: 0, elapsed: 0, miles: 0 };
    reminderCueRef.current = { lastHydrationCueSec: 0, lastFuelCueSec: 0 };
    runWalkCueRef.current = 0;
    coachMomentRef.current = 0;
    goalDoneRef.current = false;
    paceCueStateRef.current = INITIAL_PACE_CUE_STATE;

    if (config.raceLink && (!raceOwner || !ownerLeaseIsCurrent(raceOwner)
      || useProfileStore.getState().activeAthleteId !== 'athlete_default')) {
      Alert.alert('Account changed', 'Choose the race again in its original account.'); return;
    }
    if (customStartLease) {
      if (!ownerLeaseIsCurrent(customStartLease, true)) return;
      if (selectedCustomRun && !useCustomWorkoutStore.getState().customRuns.includes(selectedCustomRun)) {
        Alert.alert('Workout changed', 'Review the current workout before starting.');
        return;
      }
      try { assertProAccess('custom-workouts'); }
      catch (error) { Alert.alert('StrideOS Pro', error instanceof Error ? error.message : 'Membership could not be verified.'); return; }
    }
    config.routeSnapshot=pendingEnvironment==='outdoor'?plannedRoute:null;
    startRun(startWorkout, config);
    const firstSegment = startWorkout ? workoutSegments(startWorkout)[0] : null;
    if (config.standaloneRunWalk) speakCue('Begin running.', 'runWalk');
    else speakCue(firstSegment ? `Starting workout. ${segmentStartCue(firstSegment, 0, imp)}` : 'Starting workout.', 'interval');
    const activeRun = useActiveRunStore.getState();
    const activeWorkoutInstanceId = activeRun.workoutInstanceId ?? '';
    await startRunLiveActivity({
      sessionId: activeWorkoutInstanceId || (activeRun.startTime ? `run:${activeRun.startTime}` : ''),
      workoutInstanceId: activeWorkoutInstanceId,
      sessionSource: 'running',
      elapsedSeconds: 0,
      distanceMiles: 0,
      averagePace: '--:--',
      heartRateBpm: null,
      zoneLabel: 'Zone --',
      zoneStatus: 'unknown',
      isPaused: false,
    }).catch(console.warn);
    connectRunWatch(activeWorkoutInstanceId);

    if (pendingEnvironment === 'indoor') {
      const workoutName = startWorkout?.title ?? 'treadmill run';
      speakCue(`${workoutName}. Confirm your speed when you start moving.`, 'motivation');
      return;
    }

    try {
      await startLocationTracking();
      const unitWord = imp ? 'mile' : 'kilometer';
      if (config.mode === 'time') {
        speakCue(`${goalMinutesInput} minute run. Settle into a rhythm.`);
      } else if (config.mode === 'distance') {
        speakCue(`${goalMilesInput} ${unitWord} run. Start easy.`);
      } else if (config.mode === 'race') {
        const raceDistance = config.goalMiles == null ? raceMilesInput : Number((config.goalMiles * (imp ? 1 : 1.609344)).toFixed(2));
        speakCue(`Race mode. Target pace ${paceLabel(racePaceSecInput)} per ${unitWord} over ${raceDistance} ${unitWord}s. Hold back the first ${unitWord}.`, 'pace');
      } else if (config.mode === 'workout') {
        speakCue(`${startWorkout?.title ?? todayPlannedSession?.title ?? 'Run / Walk'}. ${startWorkout?.purpose ?? todayPlannedSession?.purpose ?? ''}`);
      } else if (selectedRoute) {
        speakCue(`Route: ${selectedRoute.name}. ${selectedRoute.segments.length} interval markers set.`, 'navigation');
      }
    } catch (error) {
      endStrideWatchRun(workoutInstanceId).then(setWatchStatus).catch(() => undefined);
      clearVoiceCueQueue();
      cancelRun();
      Alert.alert('Location unavailable', error instanceof Error ? error.message : 'Could not start GPS tracking.');
    }
  }

  function pause() {
    pauseRun();
    pauseStrideWatchWorkoutExplicit(workoutInstanceId).then(setWatchStatus).catch(() => undefined);
    speakCue('Pausing workout.', 'interval');
  }

  function resume() {
    resumeRun();
    resumeStrideWatchWorkoutExplicit(workoutInstanceId).then(setWatchStatus).catch(() => undefined);
    speakCue('Resuming workout.', 'interval');
  }

  function requestStop() {
    const current = useActiveRunStore.getState();
    if (!current.raceLink || current.completionRequestedAt != null) { void stop(); return; }
    const lease = captureOwnerLease();
    const instance = current.workoutInstanceId;
    if (!lease || !instance || !ownerLeaseIsCurrent(lease) || current.raceLink.ownerUserId !== lease.ownerUserId
      || useProfileStore.getState().activeAthleteId !== 'athlete_default') {
      Alert.alert('Confirm recording owner', 'Return to this recording’s original account before saving its race result.'); return;
    }
    function finish(outcome: 'finished' | 'did_not_finish') {
      if (!ownerLeaseIsCurrent(lease) || useProfileStore.getState().activeAthleteId !== 'athlete_default'
        || !useActiveRunStore.getState().confirmRaceOutcome(instance!, outcome, lease!.ownerUserId)) {
        Alert.alert('Recording changed', 'The recording has already ended or changed. Review its saved activity to link a result.'); return;
      }
      // Latch outcome and the first End together before any native/storage await.
      useActiveRunStore.getState().requestCompletion(Date.now());
      void stop();
    }
    Alert.alert('Save race result', `Confirm the outcome for ${current.raceLink.event.name}. Finish race uses the full recorded elapsed time, including pauses.`, [
      { text: 'Keep recording', style: 'cancel' },
      { text: 'Stop race early', style: 'destructive', onPress: () => finish('did_not_finish') },
      { text: 'Finish race', onPress: () => finish('finished') },
    ]);
  }

  async function stop() {
    if (environment === 'indoor') {
      if (treadmillCompletionRef.current || showTreadmillCompletion) return;
      // Capture the estimate + moving time before finishRun() resets the
      // store, then hand off to the completion-correction sheet — the actual
      // save happens in completeIndoorRun() once the athlete resolves it.
      const finalState = useActiveRunStore.getState();
      const endedAt = finalState.completionRequestedAt ?? Date.now();
      const movingSeconds = activeRunElapsedSeconds(finalState, endedAt);
      const confirmedEstimate = estimateDistanceMiles(finalState.treadmillSegments);
      // No speed was ever confirmed: fall back to a prescribed-pace estimate
      // (distinct DistanceSource) rather than reporting 0.00 miles.
      const neverConfirmedSpeed = finalState.treadmillSegments.length === 0;
      const prescribedEstimate = neverConfirmedSpeed
        ? estimateMilesFromPrescription(movingSeconds / 60, finalState.plannedWorkout?.paceRange ?? null)
        : null;
      treadmillCompletionRef.current = {
        estimateMiles: prescribedEstimate ?? confirmedEstimate,
        movingSeconds,
        estimateSource: prescribedEstimate != null ? 'prescribed_estimate' : 'confirmed_speed_estimate',
        workoutInstanceId: finalState.workoutInstanceId,
        startedAt: finalState.startTime,
        endedAt,
      };
      setShowTreadmillCompletion(true);
      return;
    }
    if (stopInFlightRef.current) return;
    stopInFlightRef.current = true;
    setSavingRun(true);
    try {
    const endingState = useActiveRunStore.getState();
    const endedAt = endingState.completionRequestedAt ?? Date.now();
    endingState.requestCompletion(endedAt);
    const finalState = useActiveRunStore.getState();
    let finalElapsed = activeRunElapsedSeconds(finalState, endedAt);
    const completionOwner = captureOwnerLease();
    if (!completionOwner) throw new Error('Recording owner is not available');
    const completionStillOwned = () => ownerLeaseIsCurrent(completionOwner)
      && useActiveRunStore.getState().workoutInstanceId === finalState.workoutInstanceId;
    let finalDurationMin = Math.max(1, Math.round(finalElapsed / 60));
    let finalDistanceMiles = Math.round(finalState.distanceMiles * 100) / 100;
    const routeCoordinates = [...finalState.coordinates];
    const id = liveRunCompletionKey('gps_run', finalState.workoutInstanceId, finalState.startTime);
    // Captured before finishRun() resets the store — this is the link back to
    // the scheduled session the athlete started this run against, if any.
    const completedScheduledSessionId = finalState.scheduledSessionId ?? undefined;
    const completedTrainingBlockId = todayPlannedSession?.trainingBlockId;
    const completedGoalPlanId = todayPlannedSession?.goalPlanId;

    const keepLinkedRace = Boolean(finalState.raceLink && endedAt > (finalState.startTime ?? endedAt));
    let savedActivityId: string | undefined;
    if (finalElapsed >= 300 || keepLinkedRace) {
      const modeNote =
        runMode === 'time' && goalMinutes ? ` · Time goal ${goalMinutes} min` :
        runMode === 'distance' && goalMiles ? ` · Distance goal ${goalMiles.toFixed(1)} mi` :
        runMode === 'race' && goalMiles ? ` · Race ${goalMiles.toFixed(1)} mi${targetPaceSecPerMile ? ` @ target ${paceLabel(targetPaceSecPerMile)}/mi` : ''}` :
        runMode === 'workout' && plannedWorkout ? ` · Workout: ${plannedWorkout.title}` :
        '';
      savedActivityId = await saveLiveRun(
        {
          completionKey: id,
          workoutInstanceId: finalState.workoutInstanceId ?? undefined,
          runningQualityPrescription: finalState.runningQualityPrescription,
          watchRecording: finalState.watchRecording,
          ...(finalState.raceLink ? { raceLink: finalState.raceLink } : {}),
          actualStartTime: finalState.startTime ?? undefined,
          actualEndTime: endedAt,
          scheduledSessionId: completedScheduledSessionId,
          associatedTrainingBlockId: completedTrainingBlockId,
          associatedGoalId: completedGoalPlanId,
          routeCoordinates,
          activityMetrics: capturedRunTelemetryMetrics(finalState, endedAt),
          distanceSource: 'gps',
          activitySubtype: finalState.standaloneRunWalk ? 'run_walk' : undefined,
          type: runMode === 'race' ? 'tempo' : runMode === 'workout' && plannedWorkout ? plannedWorkout.type : 'easy_run',
          intensity: runMode === 'race' ? 'hard' : 'easy',
          durationMinutes: finalElapsed / 60,
          distanceMiles: Math.max(0, finalDistanceMiles),
          notes: `Saved from live GPS tracking${modeNote}${selectedRoute ? ` · Route: ${selectedRoute.name}` : ''}.`,
        },
        currentWeek,
        fatigueScore,
        recoveryScore,
        setFatigueScore,
        setRecentEasyLoad,
      );
      const saved = useWorkoutStore.getState().history.find(record => record.workoutInstanceId === finalState.workoutInstanceId);
      if (saved) {
        finalElapsed = (saved.actualDurationMinutes ?? saved.durationMinutes) * 60;
        finalDurationMin = Math.max(1, Math.round(finalElapsed / 60));
        finalDistanceMiles = saved.actualDistanceMiles ?? saved.estimatedDistanceMiles;
      }
    } else {
      await useWorkoutStore.getState().discardRunEnd({
        completionKey: id, workoutInstanceId: finalState.workoutInstanceId ?? undefined,
        actualStartTime: finalState.startTime ?? undefined, actualEndTime: endedAt,
        durationMinutes: finalElapsed / 60, distanceMiles: Math.max(0, finalDistanceMiles),
        type: 'easy_run', intensity: 'easy', distanceSource: 'gps',
      }, currentWeek, fatigueScore, recoveryScore, completionOwner);
    }
    if (!completionStillOwned()) return;
    await endRunLiveActivity({ ...liveActivitySnapshot, elapsedSeconds: finalElapsed, distanceMiles: finalDistanceMiles, isPaused: false }).catch(console.warn);
    if (!completionStillOwned()) return;
    endStrideWatchRun(finalState.workoutInstanceId).then(setWatchStatus).catch(() => undefined);
    await stopLocationTrackingWhen(completionStillOwned).catch(console.warn);
    if (!completionStillOwned()) return;
    clearVoiceCueQueue();
    if (finalElapsed >= 300 || keepLinkedRace) {
      speakCue(`Run complete. ${finalDurationMin} minutes, ${(finalDistanceMiles * (imp ? 1 : 1.609344)).toFixed(2)} ${imp ? 'miles' : 'kilometers'} saved.`, 'interval');
    }
    finishRun();
    setElapsed(0);
    onFinished?.(savedActivityId);
    if (!savedActivityId) Alert.alert('Run discarded', 'Runs under 5 minutes are not saved.');
    } catch {
      Alert.alert('Run not yet saved', 'Your recording has not been cleared. Unlock the device, confirm the original account, and retry saving.');
    } finally {
      stopInFlightRef.current = false;
      setSavingRun(false);
    }
  }

  function cancelTreadmillCompletion() {
    setShowTreadmillCompletion(false);
    treadmillCompletionRef.current = null;
  }

  async function completeIndoorRun(result: FinalDistanceResult) {
    if (stopInFlightRef.current) return;
    stopInFlightRef.current = true;
    setSavingRun(true);
    try {
    setShowTreadmillCompletion(false);
    const captured = treadmillCompletionRef.current;
    const latestState = useActiveRunStore.getState();
    const completionOwner = captureOwnerLease();
    if (!completionOwner) throw new Error('Recording owner is not available');
    const completionStillOwned = () => ownerLeaseIsCurrent(completionOwner)
      && useActiveRunStore.getState().workoutInstanceId === latestState.workoutInstanceId;
    if (!captured || captured.workoutInstanceId !== latestState.workoutInstanceId) {
      treadmillCompletionRef.current = null;
      Alert.alert('Recording changed', 'This completion belongs to an earlier recording. Your current recording has not been changed.');
      return;
    }
    let movingSeconds = captured?.movingSeconds ?? activeRunElapsedSeconds(useActiveRunStore.getState());
    let finalDurationMin = Math.max(1, Math.round(movingSeconds / 60));
    let finalDistanceMiles = Math.round(result.distanceMiles * 100) / 100;
    const id = liveRunCompletionKey(
      'treadmill_run',
      captured?.workoutInstanceId ?? latestState.workoutInstanceId,
      captured?.startedAt ?? latestState.startTime,
    );
    const completedScheduledSessionId = latestState.scheduledSessionId ?? undefined;
    const completedTrainingBlockId = todayPlannedSession?.trainingBlockId;
    const completedGoalPlanId = todayPlannedSession?.goalPlanId;

    let savedActivityId: string | undefined;
    if (movingSeconds >= 300) {
      const modeNote =
        runMode === 'time' && goalMinutes ? ` · Time goal ${goalMinutes} min` :
        runMode === 'workout' && plannedWorkout ? ` · Workout: ${plannedWorkout.title}` :
        '';
      const recalculatedPaceSecPerMile = safePaceSecPerMile(finalDistanceMiles, movingSeconds);
      savedActivityId = await saveLiveRun(
        {
          completionKey: id,
          workoutInstanceId: captured?.workoutInstanceId ?? latestState.workoutInstanceId ?? undefined,
          runningQualityPrescription: latestState.runningQualityPrescription,
          watchRecording: latestState.watchRecording,
          actualStartTime: captured?.startedAt ?? latestState.startTime ?? undefined,
          actualEndTime: captured.endedAt,
          scheduledSessionId: completedScheduledSessionId,
          associatedTrainingBlockId: completedTrainingBlockId,
          associatedGoalId: completedGoalPlanId,
          distanceSource: result.distanceSource,
          indoor: true,
          activitySubtype: 'treadmill',
          activityMetrics: {
            ...capturedRunTelemetryMetrics(latestState, captured.endedAt),
            originalEstimatedDistanceMiles: result.originalEstimatedDistanceMiles,
            pace: recalculatedPaceSecPerMile != null ? {
              averageSecondsPerKilometer: paceSecPerMileToSecPerKm(recalculatedPaceSecPerMile) ?? undefined,
            } : undefined,
          },
          type: runMode === 'workout' && plannedWorkout ? plannedWorkout.type : 'easy_run',
          intensity: 'easy',
          durationMinutes: movingSeconds / 60,
          distanceMiles: Math.max(0, finalDistanceMiles),
          notes: `Saved from indoor treadmill run${modeNote}.`,
        },
        currentWeek,
        fatigueScore,
        recoveryScore,
        setFatigueScore,
        setRecentEasyLoad,
      );
      const saved = useWorkoutStore.getState().history.find(record => record.workoutInstanceId === captured.workoutInstanceId);
      if (saved) {
        movingSeconds = (saved.actualDurationMinutes ?? saved.durationMinutes) * 60;
        finalDurationMin = Math.max(1, Math.round(movingSeconds / 60));
        finalDistanceMiles = saved.actualDistanceMiles ?? saved.estimatedDistanceMiles;
      }
    } else {
      await useWorkoutStore.getState().discardRunEnd({
        completionKey: id, workoutInstanceId: captured.workoutInstanceId ?? undefined,
        actualStartTime: captured.startedAt ?? undefined, actualEndTime: captured.endedAt,
        durationMinutes: movingSeconds / 60, distanceMiles: Math.max(0, finalDistanceMiles),
        type: 'easy_run', intensity: 'easy', indoor: true, activitySubtype: 'treadmill',
        distanceSource: result.distanceSource,
      }, currentWeek, fatigueScore, recoveryScore, completionOwner);
    }
    if (!completionStillOwned()) return;
    treadmillCompletionRef.current = null;
    await endRunLiveActivity({ ...liveActivitySnapshot, elapsedSeconds: movingSeconds, distanceMiles: finalDistanceMiles, isPaused: false }).catch(console.warn);
    if (!completionStillOwned()) return;
    endStrideWatchRun(captured?.workoutInstanceId ?? latestState.workoutInstanceId).then(setWatchStatus).catch(() => undefined);
    clearVoiceCueQueue();
    if (movingSeconds >= 300) {
      speakCue(`Run complete. ${finalDurationMin} minutes, ${(finalDistanceMiles * (imp ? 1 : 1.609344)).toFixed(2)} ${imp ? 'miles' : 'kilometers'} saved.`, 'interval');
    }
    finishRun();
    setElapsed(0);
    onFinished?.(savedActivityId);
    if (!savedActivityId) Alert.alert('Run discarded', 'Runs under 5 minutes are not saved.');
    } catch {
      setShowTreadmillCompletion(true);
      Alert.alert('Run not yet saved', 'Your recording has not been cleared. Unlock the device, confirm the original account, and retry saving.');
    } finally {
      stopInFlightRef.current = false;
      setSavingRun(false);
    }
  }

  const dist = imp ? distanceMiles : distanceMiles * 1.609344;
  const distStr = dist.toFixed(2);
  const distUnit = imp ? 'mi' : 'km';
  const pace = imp ? paceLabel(currentPaceSecPerMile) : paceLabel(currentPaceSecPerMile / 1.609344);
  const avgPaceSecPerMile = averagePaceSecPerMile || (distanceMiles > 0 && elapsed > 0 ? elapsed / distanceMiles : 0);
  const avgPace = imp ? paceLabel(avgPaceSecPerMile) : paceLabel(avgPaceSecPerMile / 1.609344);
  const activeWorkoutSegments = useMemo(() => workoutSegments(plannedWorkout), [plannedWorkout]);
  const currentWorkoutSegment = runMode === 'workout' && activeWorkoutSegments.length
    ? activeWorkoutSegments[Math.min(currentIntervalIndex, activeWorkoutSegments.length - 1)]
    : null;
  const liveTelemetry = useMemo(() => isActive && !isPaused && startTime != null
    ? selectLiveTelemetry({ rawHeartRateSamples: lastHeartRateSample ? [lastHeartRateSample] : [],
      cadenceSamples: lastCadenceSample ? [lastCadenceSample] : [],
      powerSamples: lastPowerSample ? [lastPowerSample] : [] }, startTime, Date.now()) : null,
  [isActive, isPaused, startTime, lastHeartRateSample, lastCadenceSample, lastPowerSample, elapsed]);
  const liveBleDistance = useMemo(
    () => selectLiveDistance(liveSensorReadings, Date.now()),
    [liveSensorReadings, elapsed],
  );
  const liveBleSpeed = useMemo(
    () => selectLatestLiveMetric(liveSensorReadings, 'speed', Date.now()),
    [liveSensorReadings, elapsed],
  );
  const heartRateBpm = liveTelemetry?.heartRateBpm == null ? null : Math.round(liveTelemetry.heartRateBpm);
  const cadenceSpm = liveTelemetry?.cadenceSample?.kind === 'steps' ? Math.round(liveTelemetry.cadenceSample.cadenceSpm) : null;
  const heartRateSourceLabel = liveTelemetry?.heartRateSample?.source === 'apple_watch' ? 'Apple Watch live'
    : liveTelemetry?.heartRateSample?.source === 'heart_rate_monitor' ? 'Bluetooth live'
      : liveTelemetry?.heartRateSample?.source === 'healthkit' ? 'Apple Health observation' : 'No live source';
  const watchConnection = <WatchConnectionStatus status={watchStatus} workoutInstanceId={workoutInstanceId}
    active={isActive} paused={isPaused} ending={completionRequestedAt != null} recording={watchRecording}
    requesting={runWatchStart.busy} requestError={runWatchStart.requestError} onRetry={() => connectRunWatch()} />;
  const targetZone = currentWorkoutSegment?.hrZone ?? (runMode === 'workout' ? plannedWorkout?.hrZoneTarget ?? null : runMode === 'race' ? 3 : null);
  const zoneStatus = targetZone
    ? zoneStatusForHeartRate(heartRateBpm, targetZone, calibration?.hrZones)
    : { label: heartRateBpm ? `${heartRateBpm}` : 'HR', detail: heartRateBpm ? 'bpm' : 'NO TARGET', tone: 'unknown' as const, guidance: null };
  const runWalkIntervals = useMemo<RunWalkInterval[]>(() => {
    if (standaloneRunWalk) return Array.from({ length: 12 }, (_, index) => ({
      kind: index % 2 === 0 ? 'run' : 'walk', durationSeconds: index % 2 === 0 ? 60 : 90,
    }));
    return runMode === 'workout' ? runWalkIntervalsForSession(todayPlannedSession) : [];
  }, [standaloneRunWalk, runMode, todayPlannedSession]);
  const liveRunWalkInterval = runWalkIntervals.length ? intervalAtElapsed(runWalkIntervals, elapsed) : null;
  const workoutDuration = plannedWorkout?.durationMinutes ?? todayPlannedSession?.runWalk?.totalMinutes;
  const coachingTotalSeconds = runMode === 'workout' && workoutDuration
    ? workoutDuration * 60
    : runMode === 'time' && goalMinutes
      ? goalMinutes * 60
      : runMode === 'distance' && goalMiles && avgPaceSecPerMile
        ? goalMiles * avgPaceSecPerMile
        : Math.max(1800, elapsed + 1);
  const zoneToneColor = zoneStatus.tone === 'in'
    ? C.positive
    : zoneStatus.tone === 'near'
      ? C.warning
      : zoneStatus.tone === 'out'
        ? C.critical
        : C.accent;
  const liveActivitySnapshot = {
    sessionId: workoutInstanceId ?? (startTime ? `run:${startTime}` : ''),
    workoutInstanceId: workoutInstanceId ?? undefined,
    sessionSource: 'running' as const,
    elapsedSeconds: elapsed,
    distanceMiles,
    averagePace: paceLabel(avgPaceSecPerMile),
    unitSystem: units,
    heartRateBpm,
    heartRateObservedAt: liveTelemetry?.heartRateSample?.timestamp,
    cadenceValue: cadenceSpm ?? undefined,
    cadenceUnit: 'spm' as const,
    cadenceObservedAt: liveTelemetry?.cadenceSample?.timestamp,
    powerWatts: liveTelemetry?.powerSample?.watts,
    powerKind: liveTelemetry?.powerSample?.kind,
    powerObservedAt: liveTelemetry?.powerSample?.timestamp,
    zoneLabel: zoneStatus.label,
    zoneStatus: zoneStatus.tone,
    isPaused,
  };
  const routeCoords = selectedRoute ? routePointsToLatLng(selectedRoute.points) : [];
  const liveCoords = coordinates.map(c => ({ latitude: c.lat, longitude: c.lng }));
  const region = liveCoords.length ? routeRegion(liveCoords) : selectedRoute ? routeRegion(selectedRoute.points) : BEND_REGION;
  const mapStyle = mode === 'light' ? LIGHT_MAP_STYLE : DARK_MAP_STYLE;
  const currentPoint = coordinates.length ? {
    latitude: coordinates[coordinates.length - 1].lat,
    longitude: coordinates[coordinates.length - 1].lng,
  } : null;
  const rawRouteProgress = selectedRoute && currentPoint ? (turnGuidanceProgress?.alongMeters!=null?turnGuidanceProgress.alongMeters/1609.344:routeProgressForLocation(selectedRoute,currentPoint)) : 0;
  const savedRouteProgress=(useActiveRunStore.getState().routeSectionCueState?.maxProgressMeters??0)/1609.344;
  const routeProgress=isActive?Math.max(savedRouteProgress,rawRouteProgress<=distanceMiles+150/1609.344?rawRouteProgress:savedRouteProgress):rawRouteProgress;
  const upcomingGeographicSection=nextRouteSection(geographicSections,routeProgress*1609.344);
  const nextSegment=upcomingGeographicSection?{label:upcomingGeographicSection.name,distanceMiles:upcomingGeographicSection.startMeters/1609.344}:null;
  const turnInstructionText = turnGuidanceProgress?.isOffRoute || turnGuidanceProgress?.isWrongWay
    ? guidanceDisplayText(turnGuidanceProgress)
    : turnGuidanceProgress?.nextInstruction && turnGuidanceProgress.distanceToNextStepMeters !== null
      ? formatTurnAnnouncement(turnGuidanceProgress.nextInstruction, turnGuidanceProgress.distanceToNextStepMeters)
      : null;
  // Live GPS climb while running; planned-route gain as the idle preview.
  const elevationDisplay = isActive
    ? Math.round(imp ? elevationGainFt : elevationGainFt * 0.3048).toString()
    : selectedRoute
      ? Math.round(imp ? selectedRoute.elevationGainFt : selectedRoute.elevationGainFt * 0.3048).toString()
      : '--';
  const elevationUnit = imp ? 'ft' : 'm';

  // ── Goal progress (mode-specific) ────────────────────────────────────────────
  const goalRemainingSec = runMode === 'time' && goalMinutes ? Math.max(0, goalMinutes * 60 - elapsed) : null;
  const goalRemainingMiles = (runMode === 'distance' || runMode === 'race') && goalMiles
    ? Math.max(0, goalMiles - distanceMiles)
    : null;
  const effectivePaceSec = averagePaceSecPerMile > 0
    ? averagePaceSecPerMile
    : runMode === 'race' && targetPaceSecPerMile ? targetPaceSecPerMile : 0;
  const predictedFinishSec = runMode === 'race' && goalMiles && effectivePaceSec > 0
    ? goalMiles * effectivePaceSec
    : null;
  const estRemainingSec = runMode === 'distance' && goalRemainingMiles !== null && effectivePaceSec > 0
    ? goalRemainingMiles * effectivePaceSec
    : null;
  const racePaceDeltaSec = runMode === 'race' && targetPaceSecPerMile && averagePaceSecPerMile > 0
    ? Math.round(averagePaceSecPerMile - targetPaceSecPerMile)
    : null;
  const goalProgressPct = runMode === 'time' && goalMinutes
    ? Math.min(100, (elapsed / (goalMinutes * 60)) * 100)
    : (runMode === 'distance' || runMode === 'race') && goalMiles
      ? Math.min(100, (distanceMiles / goalMiles) * 100)
      : null;
  const secondaryMetrics = [
    { label: 'Avg Pace', value: avgPace, unit: imp ? '/mi' : '/km' },
    { label: 'Heart Rate', value: heartRateBpm ? String(heartRateBpm) : '--', unit: 'bpm' },
    { label: 'Cadence', value: cadenceSpm == null ? '--' : String(cadenceSpm), unit: 'spm' },
    { label: 'Elev Gain', value: elevationDisplay, unit: elevationUnit },
  ];
  const mapLineColor = C.positive;
  const plannedRouteColor = C.chartSeriesSecondary;
  const panelBg = mode === 'light' ? C.cardAlt : C.bg;
  const softPanelBg = mode === 'light' ? C.card : C.cardElevated;
  const pendingTreadmillAvailability = treadmillMetricAvailability({ placement: pendingTreadmillPlacement });

  useEffect(() => {
    if (!selectedRoute || !currentPoint || !isActive || isPaused || !turnGuidance) return;
    const progress = updateRouteGuidanceProgress({
      point: currentPoint,
      plan: turnGuidance,
      previous: previousTurnGuidanceProgress.current,
    });
    previousTurnGuidanceProgress.current = progress;
    setTurnGuidanceProgress(progress);

    const alert = guidanceAlertCue(progress, guidanceAlertRef.current, Date.now());
    guidanceAlertRef.current = alert.state;
    if (!voiceCuePreferences.navigation) return;
    if (progress.isOffRoute || progress.isWrongWay) {
      if (alert.cue) speakCue(alert.cue, 'navigation');
      return;
    }
    if (!progress.nextInstruction || progress.distanceToNextStepMeters === null) return;
    if (isSilentGuidanceInstruction(progress.nextInstruction)) return;
    if (progress.distanceToNextStepMeters > 320) return;
    const text = formatTurnAnnouncement(progress.nextInstruction, progress.distanceToNextStepMeters);
    const key = `${progress.nextStepIndex}:${turnAnnouncementPhase(progress.distanceToNextStepMeters)}`;
    if (text && lastTurnAnnouncementRef.current !== key) {
      lastTurnAnnouncementRef.current = key;
      lastTurnSpokenAt.current=Date.now();
      speakCue(text, 'navigation');
    }
  }, [
    currentPoint?.latitude,
    currentPoint?.longitude,
    isActive,
    isPaused,
    selectedRoute?.id,
    turnGuidance,
    voiceCuePreferences.navigation,
  ]);

  useEffect(() => {
    if (!isActive || isPaused || environment !== 'indoor') return;
    if (typeof liveBleDistance.value === 'number' && liveBleDistance.distanceSource) {
      setEquipmentLiveDistance(liveBleDistance.value / 1609.344, liveBleDistance.distanceSource);
    }
    if (typeof liveBleSpeed.value === 'number' && liveBleSpeed.value >= 0) {
      setEquipmentLiveSpeed(liveBleSpeed.value * 2.2369362921);
    }
  }, [
    environment,
    isActive,
    isPaused,
    liveBleDistance.distanceSource,
    liveBleDistance.value,
    liveBleSpeed.value,
    setEquipmentLiveDistance,
    setEquipmentLiveSpeed,
  ]);

  const distDisplayFactor = imp ? 1 : 1.609344;
  const goalPanel = isActive && runMode !== 'quick' ? (
    <View style={[styles.goalPanel, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
      <View style={styles.goalPanelHeader}>
        <Text style={[styles.metricLabel, { color: C.textDim }]}>
          {runMode === 'time' ? 'TIME GOAL' : runMode === 'distance' ? 'DISTANCE GOAL' : runMode === 'race' ? 'RACE PLAN' : 'STRUCTURED WORKOUT'}
        </Text>
        {goalProgressPct !== null ? (
          <Text style={[styles.goalPanelPct, { color: C.primary }]}>{Math.round(goalProgressPct)}%</Text>
        ) : null}
      </View>
      {goalProgressPct !== null ? (
        <View style={[styles.goalProgressTrack, { backgroundColor: C.border }]}>
          <View style={[styles.goalProgressFill, { backgroundColor: C.primary, width: `${goalProgressPct}%` }]} />
        </View>
      ) : null}
      {runMode === 'time' && goalRemainingSec !== null ? (
        <Text style={[styles.goalPanelLine, { color: C.text }]}>
          {fmtClockDuration(goalRemainingSec)} <Text style={{ color: C.textMuted }}>remaining of {goalMinutes} min</Text>
        </Text>
      ) : null}
      {runMode === 'distance' && goalRemainingMiles !== null ? (
        <Text style={[styles.goalPanelLine, { color: C.text }]}>
          {(goalRemainingMiles * distDisplayFactor).toFixed(2)} {distUnit} to go
          <Text style={{ color: C.textMuted }}>
            {estRemainingSec !== null ? ` · ~${fmtClockDuration(estRemainingSec)} at current pace` : ' · pace settling in'}
          </Text>
        </Text>
      ) : null}
      {runMode === 'race' ? (
        <>
          <Text style={[styles.goalPanelLine, { color: C.text }]}>
            Target {targetPaceSecPerMile ? paceLabel(imp ? targetPaceSecPerMile : targetPaceSecPerMile / 1.609344) : '--:--'} {imp ? '/mi' : '/km'}
            <Text style={{
              color: racePaceDeltaSec === null ? C.textMuted : Math.abs(racePaceDeltaSec) <= 10 ? C.positive : racePaceDeltaSec > 0 ? C.warning : C.accent,
            }}>
              {racePaceDeltaSec === null
                ? ' · pace settling in'
                : Math.abs(racePaceDeltaSec) <= 10
                  ? ' · on pace'
                  : racePaceDeltaSec > 0
                    ? ` · ${Math.round(Math.abs(racePaceDeltaSec) / distDisplayFactor)}s/${distUnit} behind`
                    : ` · ${Math.round(Math.abs(racePaceDeltaSec) / distDisplayFactor)}s/${distUnit} ahead`}
            </Text>
          </Text>
          <Text style={[styles.goalPanelLine, { color: C.textMuted }]}>
            {predictedFinishSec !== null ? `Predicted finish ${fmtClockDuration(predictedFinishSec)}` : 'Predicted finish pending'}
            {goalRemainingMiles !== null ? ` · ${(goalRemainingMiles * distDisplayFactor).toFixed(2)} ${distUnit} to go` : ''}
          </Text>
        </>
      ) : null}
      {runMode === 'workout' && plannedWorkout ? (
        <>
          <Text style={[styles.goalPanelLine, { color: C.text }]}>{plannedWorkout.title}</Text>
          {currentWorkoutSegment ? (
            <Text style={[styles.goalPanelLine, { color: C.primary }]}>
              Now: {currentWorkoutSegment.label} · {currentWorkoutSegment.duration} · {currentWorkoutSegment.paceGuide} · Z{currentWorkoutSegment.hrZone}
            </Text>
          ) : null}
          <Text style={[styles.goalPanelLine, { color: C.textMuted }]} numberOfLines={2}>
            {plannedWorkout.paceTargetSource === 'effort'
              ? plannedWorkout.paceGuidance.targetPace
              : plannedWorkout.paceRange
              ? `Target ${paceLabel(plannedWorkout.paceRange.minSecPerMi)}–${paceLabel(plannedWorkout.paceRange.maxSecPerMi)} /mi · Zone ${plannedWorkout.hrZoneTarget}`
              : plannedWorkout.purpose}
          </Text>
          {plannedWorkout.intervals ? (
            <Text style={[styles.goalPanelLine, { color: C.textMuted }]}>
              {plannedWorkout.intervals.setCount}× {plannedWorkout.intervals.workLabel} · rest {plannedWorkout.intervals.restLabel}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  ) : null;

  useEffect(() => {
    if(!selectedRoute||!currentPoint||!isActive||isPaused) return;
    const progress=turnGuidanceProgress;
    if(progress?.isOffRoute||progress?.isWrongWay) return;
    const projected=closestRoutePoint(selectedRoute.points,currentPoint);
    if(!projected||metersBetween(currentPoint,projected.point)>75) return;
    const along=progress?.alongMeters??routeProgress*1609.344;
    const current=useActiveRunStore.getState();
    const state=current.routeSectionCueState??{seenIds:[],lastAt:0,maxProgressMeters:0};
    // Save accepted monotonic progress even when voice is off or a nearby turn
    // postpones this segment announcement. A remount cannot regress the range.
    if(current.workoutInstanceId!==workoutInstanceId) return;
    const advanced=advanceRouteSectionProgress(state,along,distanceMiles*1609.344);
    if(along>distanceMiles*1609.344+150) return;
    if(advanced!==state) useActiveRunStore.setState({routeSectionCueState:advanced});
    const monotonic=advanced.maxProgressMeters;
    if(!voiceCuePreferences.navigation||Date.now()-lastTurnSpokenAt.current<10000) return;
    const cue=routeSectionCue({sections:geographicSections,progressMeters:monotonic,
      lastId:null,seenIds:state.seenIds,lastAt:state.lastAt,now:Date.now(),imperial:imp,
      turnNear:!!progress?.nextInstruction&&!isSilentGuidanceInstruction(progress.nextInstruction)
        &&progress.distanceToNextStepMeters!==null&&progress.distanceToNextStepMeters<=150});
    if(current.workoutInstanceId!==workoutInstanceId) return;
    if(cue&&!state.seenIds.includes(cue.id)) {
      useActiveRunStore.setState({routeSectionCueState:{seenIds:[...state.seenIds,cue.id],lastAt:Date.now(),maxProgressMeters:monotonic}});
      speakCue(cue.cue,'navigation');
    }
  },[selectedRoute,currentPoint?.latitude,currentPoint?.longitude,isActive,isPaused,turnGuidanceProgress,routeProgress,geographicSections,distanceMiles,voiceCuePreferences.navigation,workoutInstanceId,imp]);

  useEffect(() => {
    if (!isActive || isPaused || runMode !== 'workout' || !currentWorkoutSegment) return;
    const start = workoutSegmentStartRef.current;
    if (!start || start.index !== currentIntervalIndex) {
      workoutSegmentStartRef.current = { index: currentIntervalIndex, elapsed, miles: distanceMiles };
      return;
    }
    const target = segmentTarget(currentWorkoutSegment);
    if (!target) return;
    const complete = target.kind === 'time'
      ? elapsed - start.elapsed >= target.seconds
      : distanceMiles - start.miles >= target.miles;
    if (!complete) return;

    const nextIndex = currentIntervalIndex + 1;
    const lastSegment = nextIndex >= activeWorkoutSegments.length;
    if (lastSegment && goalDoneRef.current) return;

    // How the finished segment actually went (outdoor GPS only; a treadmill
    // estimate isn't precise enough to grade pace against).
    if (environment === 'outdoor') {
      speakCue(segmentFeedbackCue({
        index: currentIntervalIndex,
        segmentSeconds: elapsed - start.elapsed,
        segmentMiles: distanceMiles - start.miles,
        targetPaceSecPerMile: currentWorkoutSegment.targetPaceSecPerMile,
        imperial: imp,
      }), 'pace');
    }

    if (lastSegment) {
      goalDoneRef.current = true;
      speakCue('Structured workout complete. Finish whenever you are ready.', 'interval');
      return;
    }

    const next = activeWorkoutSegments[nextIndex];
    workoutSegmentStartRef.current = { index: nextIndex, elapsed, miles: distanceMiles };
    // New segment: keep the 2-minute spacing, but reset the off-pace streak.
    paceCueStateRef.current = { ...paceCueStateRef.current, offPaceSince: null, direction: null };
    advanceInterval();
    speakCue(segmentStartCue(next, nextIndex, imp), 'interval');
  }, [activeWorkoutSegments, advanceInterval, currentIntervalIndex, currentWorkoutSegment, distanceMiles, elapsed, environment, imp, isActive, isPaused, runMode]);

  // Live "speed up / ease off" against the current segment's target pace.
  useEffect(() => {
    if (!isActive || isPaused || runMode !== 'workout' || environment !== 'outdoor' || !currentWorkoutSegment) return;
    const start = workoutSegmentStartRef.current;
    if (!start || start.index !== currentIntervalIndex) return;
    const result = nextPaceCue(paceCueStateRef.current, {
      targetPaceSecPerMile: currentWorkoutSegment.targetPaceSecPerMile,
      currentPaceSecPerMile,
      segmentElapsedSeconds: elapsed - start.elapsed,
      elapsedSeconds: elapsed,
      imperial: imp,
    });
    paceCueStateRef.current = result.state;
    if (result.cue) speakCue(result.cue, 'pace');
  }, [currentIntervalIndex, currentPaceSecPerMile, currentWorkoutSegment, elapsed, environment, imp, isActive, isPaused, runMode]);

  useEffect(() => {
    if (!isActive || isPaused || runWalkIntervals.length === 0) return;
    const cue = evaluateRunWalkCue({
      intervals: runWalkIntervals,
      elapsedSeconds: elapsed,
      previousElapsedSeconds: runWalkCueRef.current,
    });
    runWalkCueRef.current = elapsed;
    if (cue) speakCue(cue.text, 'runWalk');
  }, [elapsed, isActive, isPaused, runWalkIntervals]);

  useEffect(() => {
    if (!isActive || isPaused || elapsed < 240 || (!voiceCuePreferences.technique && !voiceCuePreferences.motivation)) return;
    const moments = coachingMoments(coachingTotalSeconds);
    const nextMoment = moments[coachMomentRef.current];
    const splitIntervalMiles = voiceDistanceUpdateInterval === 'half' ? 0.5 : 1;
    if (!nextMoment || elapsed < nextMoment || nearDistanceSplit(distanceMiles, splitIntervalMiles)) return;
    const useTechnique = voiceCuePreferences.technique
      && (!voiceCuePreferences.motivation || coachMomentRef.current % 2 === 0);
    const category: VoiceCueCategory = useTechnique ? 'technique' : 'motivation';
    speakCue(
      useTechnique
        ? 'Quick form check: relax your shoulders, keep your cadence smooth, and run tall.'
        : 'Good work. Stay controlled and keep stacking steady minutes.',
      category,
    );
    coachMomentRef.current += 1;
  }, [coachingTotalSeconds, distanceMiles, elapsed, isActive, isPaused, voiceCuePreferences.motivation, voiceCuePreferences.technique, voiceDistanceUpdateInterval]);

  useEffect(() => {
    if (!isActive || isPaused || !targetZone || !heartRateBpm || zoneStatus.tone === 'unknown') return;
    const result = evaluateSustainedEffortCue({
      state: effortCueRef.current,
      elapsedSeconds: elapsed,
      isAboveTarget: zoneStatus.guidance === 'high' && zoneStatus.tone === 'out',
      isBelowTarget: zoneStatus.guidance === 'low' && zoneStatus.tone === 'out',
      backInTarget: zoneStatus.tone === 'in',
      samplesRequired: 3,
      cooldownSeconds: 180,
    });
    effortCueRef.current = result.state;
    if (!result.text) return;
    speakCue(result.text, 'heartRate');
    sendRunAlertNotification(result.text).catch(() => undefined);
  }, [elapsed, heartRateBpm, isActive, isPaused, targetZone, zoneStatus.guidance, zoneStatus.tone]);

  const activeReminderPlan = useMemo(() => calculateHydrationPlan({
    distanceMiles: plannerReminder.distanceMi,
    durationMin: plannerReminder.durationMin ?? 60,
    bodyWeightKg: plannerWeightKg,
    effort: plannerReminder.effort,
    weatherBand: weatherBandForTemp(plannerReminder.tempF),
    temperatureF: plannerReminder.tempF,
    humidityBand: plannerReminder.humidityPct >= 80 ? 'very_high' : plannerReminder.humidityPct >= 65 ? 'high' : plannerReminder.humidityPct < 35 ? 'low' : 'moderate',
    sweatiness: plannerReminder.sweatiness,
    sweatRateTestLh: plannerReminder.sweatRateMode === 'known' ? plannerReminder.sweatRateLh : undefined,
    saltiness: plannerReminder.saltiness,
    sweatSodiumMgL: plannerReminder.sweatSodiumMgL ?? undefined,
    cramping: plannerReminder.cramping,
    carbToleranceGh: plannerReminder.carbToleranceMode === 'known'
      ? plannerReminder.knownCarbToleranceGh ?? undefined
      : undefined,
    fluidComfort: plannerReminder.fluidComfort,
    goal: plannerReminder.goal,
  }), [plannerReminder, plannerWeightKg]);

  // Hydration and fuel are independent schedules. Simultaneous cues are merged.
  useEffect(() => {
    const cue = evaluateRunReminders({
      ...reminderCueRef.current,
      elapsedSeconds: elapsed,
      isActive,
      isPaused,
      hydrationEnabled: plannerReminder.hydrationReminderEnabled,
      hydrationIntervalMin: plannerReminder.hydrationReminderIntervalMin,
      fuelEnabled: plannerReminder.fuelReminderEnabled,
      fuelIntervalMin: plannerReminder.fuelReminderIntervalMin,
      fluidOzPerHour: activeReminderPlan.hourly.fluidOz,
      carbsGPerHour: activeReminderPlan.hourly.carbsG,
    });
    if (cue) {
      reminderCueRef.current = cue.nextState;
      enqueueRunReminderVoice(cue.hydrationAmountOz, cue.fuelAmountG);
      sendRunAlertNotification(cue.visualText).catch(() => undefined);
    }
  }, [activeReminderPlan.hourly.carbsG, activeReminderPlan.hourly.fluidOz, elapsed, isActive, isPaused, plannerReminder]);

  // Goal completion announcements (once per run)
  useEffect(() => {
    if (!isActive || isPaused || goalDoneRef.current) return;
    if (runMode === 'time' && goalMinutes && elapsed >= goalMinutes * 60) {
      goalDoneRef.current = true;
      speakCue(`Time goal complete: ${goalMinutes} minutes. Finish whenever you're ready.`, 'interval');
    } else if ((runMode === 'distance' || runMode === 'race') && goalMiles && distanceMiles >= goalMiles) {
      goalDoneRef.current = true;
      const goalDisplay = imp ? goalMiles : goalMiles * 1.609344;
      speakCue(runMode === 'race'
        ? 'Race distance complete. Strong execution.'
        : `Distance goal reached: ${Math.round(goalDisplay * 10) / 10} ${imp ? 'miles' : 'kilometers'}. Nice work.`, 'interval');
    }
  }, [elapsed, distanceMiles, isActive, isPaused, runMode, goalMinutes, goalMiles, imp]);

  useEffect(() => {
    if (!isActive) return;
    updateRunLiveActivity(liveActivitySnapshot).catch(() => undefined);
  }, [
    isActive,
    isPaused,
    elapsed,
    distanceMiles,
    avgPace,
    heartRateBpm,
    cadenceSpm,
    liveTelemetry?.heartRateSample?.timestamp,
    liveTelemetry?.cadenceSample?.timestamp,
    liveTelemetry?.powerSample?.timestamp,
    liveTelemetry?.powerSample?.watts,
    liveTelemetry?.powerSample?.kind,
    units,
    zoneStatus.label,
    zoneStatus.tone,
  ]);

  const mapNode = (followsUser: boolean) => (
    <MapView
      ref={activeMapRef}
      style={styles.activeRunMapFill}
      initialRegion={region}
      region={liveCoords.length > 0 ? region : undefined}
      customMapStyle={mapStyle}
      mapType={mapType}
      showsUserLocation
      followsUserLocation={followsUser}
    >
      {routeCoords.length > 1 ? (
        <Polyline coordinates={routeCoords} strokeColor={plannedRouteColor} strokeWidth={3} />
      ) : null}
      {selectedRoute?.segments.map(segment => (
        <Marker
          key={segment.label}
          coordinate={segment.point}
          title={`Segment ${segment.label}`}
          description={`${segment.distanceMiles.toFixed(2)} mi from start`}
          pinColor={C.warning}
        />
      ))}
      {liveCoords.length > 1 ? (
        <Polyline coordinates={liveCoords} strokeColor={mapLineColor} strokeWidth={5} />
      ) : null}
      {liveCoords.length > 0 ? (
        <Marker coordinate={liveCoords[liveCoords.length - 1]} title="Current position" />
      ) : null}
    </MapView>
  );

  // Indoor/treadmill: no map, no GPS stats — a dedicated live panel replaces
  // them entirely while a run is active or paused.
  if (environment === 'indoor' && runState !== 'idle') {
    return (
      <View style={[styles.activeRunRoot, { paddingTop: fullScreen ? insets.top : insets.top, backgroundColor: panelBg }]}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
          <TreadmillPanel
            elapsedLabel={fmt(elapsed)}
            imperial={imp}
            plannedWorkout={plannedWorkout}
            currentStepIndex={currentIntervalIndex}
            onAdvanceStep={advanceInterval}
            segments={treadmillSegments}
            currentSpeedMph={currentSpeedMph}
            manualDistanceMiles={manualDistanceMiles}
            distanceSource={distanceSource}
            onConfirmSpeed={confirmTreadmillSpeed}
            onSetManualDistance={setManualLiveDistance}
            heartRateBpm={heartRateBpm}
            zoneLabel={zoneStatus.label}
            zoneDetail={zoneStatus.detail}
            zoneTone={zoneStatus.tone}
            isPaused={isPaused}
          />
          <View style={[styles.watchStatusPanel, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
            {watchConnection}
            {__DEV__ && showWatchSyncDetails ? <WatchStatusDiagnostics status={{ ...watchStatus, lastError: null }} mutedColor={C.textMuted} warningColor={C.warning} detailed /> : null}
          </View>
        </ScrollView>
        <View style={[styles.runControlPanel, { backgroundColor: panelBg, borderTopColor: C.border, paddingBottom: (fullScreen ? insets.bottom : 0) + spacing.md }]}>
          <Button size="live" label={isPaused ? 'Resume run' : 'Pause run'}
            icon={isPaused ? 'play' : 'pause'} variant={isPaused ? 'primary' : 'secondary'}
            disabled={savingRun} onPress={isPaused ? resume : pause} />
          <Button size="live" label={raceLink ? 'End race' : 'Finish run'} icon="stop-circle-outline"
            variant={isPaused || savingRun ? 'primary' : 'secondary'}
            busyLabel={savingRun ? 'Saving workout…' : undefined} onPress={requestStop} />
        </View>
        <TreadmillCompletionSheet
          visible={showTreadmillCompletion}
          estimateMiles={treadmillCompletionRef.current?.estimateMiles ?? estimateDistanceMiles(treadmillSegments)}
          estimateSource={treadmillCompletionRef.current?.estimateSource}
          imperial={imp}
          onCancel={cancelTreadmillCompletion}
          onResolve={completeIndoorRun}
        />
      </View>
    );
  }

  if (runState === 'paused') {
    return (
      <View style={[styles.activeRunRoot, { paddingTop: insets.top, backgroundColor: panelBg }]}>
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <View style={styles.activeMapShellIdle}>
          {mapNode(false)}
        </View>
        <View style={[styles.runControlPanel, { backgroundColor: panelBg, borderTopColor: C.border, paddingBottom: insets.bottom + spacing.md }]}>
          <Text style={[styles.pausedStateLabel, { color: C.accent }]}>PAUSED</Text>
          <RunPrimaryMetrics time={fmt(elapsed)} distance={distStr} unit={distUnit} />
          <View style={[styles.runDivider, { backgroundColor: C.border }]} />
          <View style={styles.runSecondaryRow}>
            {secondaryMetrics.map(metric => (
              <RunStat key={metric.label} {...metric} color={C.text} muted={C.textMuted} />
            ))}
          </View>
          {goalPanel}
        {standaloneRunWalk && liveRunWalkInterval && (
          <View style={[styles.workoutDetailCard, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
            <Text style={[styles.goalConfigValue, { color: C.text }]}>
              {runWalkIntervals[liveRunWalkInterval.index]?.kind === 'run' ? 'Run' : 'Walk'} · {fmtClockDuration(liveRunWalkInterval.intervalRemaining)}
            </Text>
          </View>
        )}
          <View style={styles.runStatusChipRow}>
            <View style={[styles.runStatusChip, { backgroundColor: zoneToneColor + '22', borderColor: zoneToneColor }]}>
              <Text style={[styles.runStatusChipText, { color: zoneToneColor }]}>{zoneStatus.label} · {zoneStatus.detail}</Text>
            </View>
            <View style={[styles.runStatusChip, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
              <Text style={[styles.runStatusChipText, { color: permission.background === 'granted' ? C.positive : C.warning }]}>
                GPS {permission.background === 'granted' ? 'Ready' : 'Setup'}
              </Text>
            </View>
          </View>
        </View>
        </ScrollView>
        <View style={[styles.runControlPanel, styles.runControlPanelFlow, { backgroundColor: panelBg, borderTopColor: C.border, paddingBottom: insets.bottom + spacing.md }]}>
          <TouchableOpacity
            style={[styles.resumePill, { backgroundColor: C.positive }]}
            onPress={resume}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Resume run"
          >
            <Ionicons name="play" size={18} color={C.onPrimary} />
            <Text style={[styles.resumePillText, { color: C.onPrimary }]}>RESUME RUN</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.stopRunPill, { backgroundColor: C.critical }]}
            onPress={requestStop}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel={raceLink ? 'End race, choose outcome' : 'Stop run'}
          >
            <Ionicons name="stop-circle" size={18} color="#FFFFFF" />
            <Text style={styles.stopRunPillText}>{raceLink ? 'END RACE' : 'STOP RUN'}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const idleSetup = runState === 'idle';
  const setupIsOutdoor = pendingEnvironment === 'outdoor';
  const showMap = !idleSetup || setupIsOutdoor;
  const setupTitle = pendingMode === 'workout' ? workoutForStart?.title ?? todayPlannedSession?.title ?? 'Workout'
    : RUN_MODE_OPTIONS.find(option => option.key === pendingMode)?.label;
  const startLabel = pendingMode === 'race' ? 'Start race'
    : pendingMode === 'quick' && activityRunMode !== 'run_walk' ? 'Quick start' : 'Start run';

  const voiceControls = (
    <>
      <TouchableOpacity
        style={[styles.voiceDisclosure, { backgroundColor: C.cardAlt, borderColor: C.border }]}
        onPress={() => setVoicePanelOpen(open => !open)}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityState={{ expanded: voicePanelOpen }}
        accessibilityLabel="Voice coaching controls"
      >
        <View>
          <Text style={[styles.metricLabel, { color: C.textDim }]}>VOICE COACHING</Text>
          <Text style={[styles.voiceDisclosureText, { color: C.text }]}>
            {RUN_VOICE_OPTIONS.filter(option => shouldSpeakVoiceCue(voiceCueMode, voiceCuePreferences, option.key)).length} cues on{(runState === 'idle' ? pendingEnvironment : environment) === 'outdoor' && shouldSpeakVoiceCue(voiceCueMode, voiceCuePreferences, 'pace') ? ` · splits every ${voiceDistanceUpdateInterval === 'half' ? '0.5' : '1'} ${imp ? 'mi' : 'km'}` : ''}
          </Text>
        </View>
        <Ionicons name={voicePanelOpen ? 'chevron-up' : 'chevron-down'} size={18} color={C.primary} />
      </TouchableOpacity>
      <DisclosureBody open={voicePanelOpen}>
        <View style={[styles.voicePanel, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
          {RUN_VOICE_OPTIONS.map(option => (
            <View key={option.key} style={[styles.voiceRow, { borderBottomColor: C.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.voiceLabel, { color: C.text }]}>{option.label}</Text>
                <Text style={[styles.voiceDetail, { color: C.textMuted }]}>{option.detail}</Text>
              </View>
              <Switch
                value={shouldSpeakVoiceCue(voiceCueMode, voiceCuePreferences, option.key)}
                disabled={!voiceCueModeAllows(voiceCueMode, option.key)}
                onValueChange={enabled => setVoiceCuePreference(option.key, enabled)}
                trackColor={{ false: C.border, true: C.primaryDim }}
                thumbColor={shouldSpeakVoiceCue(voiceCueMode, voiceCuePreferences, option.key) ? C.primary : C.textMuted}
              />
            </View>
          ))}
          <View style={[styles.voiceRow, { borderBottomColor: C.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.voiceLabel, { color: C.text }]}>Announce auto-pause</Text>
              <Text style={[styles.voiceDetail, { color: C.textMuted }]}>Say “pausing workout” when movement stops.</Text>
            </View>
            <Switch
              value={announceAutoPause}
              onValueChange={setAnnounceAutoPause}
              trackColor={{ false: C.border, true: C.primaryDim }}
              thumbColor={announceAutoPause ? C.primary : C.textMuted}
            />
          </View>
          <View style={styles.voiceRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.voiceLabel, { color: C.text }]}>Announce auto-resume</Text>
              <Text style={[styles.voiceDetail, { color: C.textMuted }]}>Say “resuming workout” when movement resumes.</Text>
            </View>
            <Switch
              value={announceAutoResume}
              onValueChange={setAnnounceAutoResume}
              trackColor={{ false: C.border, true: C.primaryDim }}
              thumbColor={announceAutoResume ? C.primary : C.textMuted}
            />
          </View>
          <TouchableOpacity
            style={[styles.inlineDetailButton, { backgroundColor: C.card, borderColor: C.border }]}
            onPress={() => router.push({ pathname: '/(tabs)/training/hydration', params: { view: 'reminders' } })}
            accessibilityRole="button"
            accessibilityLabel="Open hydration reminder settings"
          >
            <Text style={[styles.inlineDetailText, { color: C.text }]}>Hydration + Fuel Timing</Text>
            <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
          </TouchableOpacity>
        </View>
      </DisclosureBody>
    </>
  );
  const watchControls = (
        <View style={[styles.watchStatusPanel, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
          {watchConnection}
          {__DEV__ && showWatchSyncDetails ? <WatchStatusDiagnostics status={{ ...watchStatus, lastError: null }} mutedColor={C.textMuted} warningColor={C.warning} detailed /> : null}
        </View>
  );

  return (
    <View style={[styles.activeRunRoot, { backgroundColor: panelBg }]}>
      <FeatureTourScrollView
        key={`setup:${pendingEnvironment}:${runState === 'idle' ? 'idle' : 'session'}`}
        style={{ flex: 1 }}
        contentContainerStyle={[styles.activeIdleContent, { paddingTop: fullScreen ? insets.top : 0, paddingBottom: (fullScreen ? insets.bottom : 0) + LAYOUT.screenPadBottom }]}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!runOptionsOpen}
        accessibilityElementsHidden={runOptionsOpen}
        importantForAccessibility={runOptionsOpen ? 'no-hide-descendants' : 'auto'}
      >
        {showMap ? (
          <FeatureTourTarget targetId="running.live" style={[
            styles.activeMapShellIdle,
            idleSetup ? styles.setupMap : {},
            { backgroundColor: softPanelBg, borderColor: C.border },
          ]}>
            {mapNode(isActive)}
            <View style={styles.mapToolStack}>
              <TouchableOpacity
                style={[styles.mapToolButton, { backgroundColor: softPanelBg, borderColor: C.border }]}
                onPress={centerOnMyLocation}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Center map on my location"
              >
                <Ionicons name="navigate-outline" size={19} color={C.text} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.mapToolButton, { backgroundColor: mapType === 'hybrid' ? C.primaryDim : softPanelBg, borderColor: mapType === 'hybrid' ? C.primary : C.border }]}
                onPress={() => setMapType(t => (t === 'standard' ? 'hybrid' : 'standard'))}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Toggle satellite map"
              >
                <Ionicons name="layers-outline" size={19} color={mapType === 'hybrid' ? C.primary : C.text} />
              </TouchableOpacity>
            </View>
          </FeatureTourTarget>
        ) : null}
        {idleSetup ? (
          <View style={styles.setupControls}>
            {/* Outdoor / Indoor (Treadmill) toggle — applies to every run mode. */}
            <View style={[styles.setupSegment, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
              {(['outdoor', 'indoor'] as const).map(env => {
                const active = pendingEnvironment === env;
                return (
                  <TouchableOpacity
                    key={env}
                    style={[
                      styles.setupSegmentButton,
                      { backgroundColor: active ? C.primaryDim : 'transparent' },
                    ]}
                    onPress={() => setPendingEnvironment(env)}
                    activeOpacity={0.8}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={env === 'outdoor' ? 'Outdoor GPS run' : 'Indoor treadmill run'}
                  >
                    <Ionicons name={env === 'outdoor' ? 'earth-outline' : 'walk-outline'} size={16} color={active ? C.primary : C.textMuted} />
                    <Text style={[styles.modeChipText, { color: active ? C.primary : C.textMuted }]}>
                      {env === 'outdoor' ? 'Outdoor' : 'Treadmill'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {setupIsOutdoor && permission.background !== 'granted' ? (
              <Button label="Enable GPS for locked-screen tracking" icon="location-outline"
                variant="tertiary" size="sm"
                onPress={() => { void requestTrackingPermissionState().then(setPermission); }} />
            ) : null}
            {setupIsOutdoor && selectedRoute ? (
              <Button label={selectedRoute.name} icon="map-outline" trailingIcon="chevron-forward"
                variant="secondary" size="sm" onPress={() => setShowRouteActions(true)} />
            ) : null}
            {pendingMode !== 'quick' ? (
              <Text style={[styles.setupCurrentMode, { color: C.textMuted }]}>{setupTitle}</Text>
            ) : null}
            <FeatureTourTarget targetId="running.start">
              <Button label={startLabel} icon="play" onPress={() => { void start(); }} disabled={requestedWorkoutUnavailable} />
            </FeatureTourTarget>
            <FeatureTourTarget targetId="running.options" onActivate={openRunOptions}>
              <Button label="Run type & options" variant="secondary" trailingIcon="chevron-forward"
                onPress={openRunOptions} expanded={runOptionsOpen} />
            </FeatureTourTarget>
          </View>
        ) : (
          <FeatureTourTarget targetId="running.voice" style={[styles.runControlPanel, styles.runControlPanelFlow,
            { backgroundColor: panelBg, borderTopColor: C.border, paddingBottom: spacing.md }]}>
            <RunPrimaryMetrics time={fmt(elapsed)} distance={distStr} unit={distUnit} />
            <View style={[styles.runDivider, { backgroundColor: C.border }]} />
            <View style={styles.runSecondaryRow}>
              {secondaryMetrics.map(metric => <RunStat key={metric.label} {...metric} color={C.text} muted={C.textMuted} />)}
            </View>
            {voiceControls}
            {watchControls}
            {environment === 'outdoor' ? (
              <GpsSignalChip active={isActive} paused={isPaused} lastGoodFixAt={lastGoodFixAt} startedAt={startTime} />
            ) : null}
            {goalPanel}
            {runState === 'active' && heartRateBpm ? (
              <View style={styles.runStatusChipRow}>
                <View style={[styles.runStatusChip, { backgroundColor: zoneToneColor + '22', borderColor: zoneToneColor }]}>
                  <Text style={[styles.runStatusChipText, { color: zoneToneColor }]}>{zoneStatus.label} · {zoneStatus.detail} · {heartRateSourceLabel}</Text>
                </View>
              </View>
            ) : null}
            <TouchableOpacity
              style={[styles.pauseCircle, { backgroundColor: C.primary }]}
              onPress={pause}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="Pause run"
                >
              <Ionicons name="pause" size={28} color={C.onPrimary} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.stopRunPill, { backgroundColor: C.critical }]}
              onPress={requestStop}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={raceLink ? 'End race, choose outcome' : 'Stop run'}
                >
              <Ionicons name="stop-circle" size={18} color="#FFFFFF" />
              <Text style={styles.stopRunPillText}>{raceLink ? 'END RACE' : 'STOP RUN'}</Text>
            </TouchableOpacity>
            {selectedRoute&&geographicSections.find(section=>routeProgress*1609.344>=section.startMeters&&routeProgress*1609.344<section.endMeters)?(()=>{
              const section=geographicSections.find(section=>routeProgress*1609.344>=section.startMeters&&routeProgress*1609.344<section.endMeters)!;
              return <View style={[styles.relocatedRoutePanel,{backgroundColor:C.cardAlt,borderColor:C.border}]}><Text style={[styles.metricLabel,{color:C.textDim}]}>ROUTE SEGMENT</Text><Text style={[styles.routeProgressTitle,{color:C.text}]}>{section.name}</Text><Text style={[styles.metricUnit,{color:C.textMuted}]}>{((section.endMeters-section.startMeters)/(imp?1609.344:1000)).toFixed(2)} {imp?'mi':'km'} · {routeSectionTarget(section,imp)||'By feel'}</Text></View>;
            })():null}
            {selectedRoute && turnInstructionText ? (
              <TouchableOpacity
                style={[styles.relocatedRoutePanel, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                onPress={() => setShowRouteActions(true)}
                accessibilityRole="button"
                accessibilityLabel={`Route guidance for ${selectedRoute.name}`}
              >
                <Text style={[styles.metricLabel, { color: C.textDim }]}>NEXT TURN</Text>
                <Text style={[styles.routeProgressTitle, { color: C.text }]}>{turnInstructionText}</Text>
                <Text style={[styles.metricUnit, { color: C.textMuted }]}>
                  {routeProgress.toFixed(2)} / {selectedRoute.distanceMiles.toFixed(1)} mi route progress
                </Text>
                <Ionicons name="ellipsis-horizontal-circle-outline" size={20} color={C.primary} style={{ position: 'absolute', right: 12, top: 12 }} />
              </TouchableOpacity>
            ) : selectedRoute && nextSegment ? (
              <TouchableOpacity
                style={[styles.relocatedRoutePanel, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                onPress={() => setShowRouteActions(true)}
                accessibilityRole="button"
                accessibilityLabel={`Route actions for ${selectedRoute.name}`}
              >
                <Text style={[styles.metricLabel, { color: C.textDim }]}>NEXT SEGMENT</Text>
                <Text style={[styles.routeProgressTitle, { color: C.text }]}>
                  Segment {nextSegment.label} · {Math.max(0, nextSegment.distanceMiles - routeProgress).toFixed(2)} mi away
                </Text>
                <Text style={[styles.metricUnit, { color: C.textMuted }]}>
                  {routeProgress.toFixed(2)} / {selectedRoute.distanceMiles.toFixed(1)} mi route progress
                </Text>
                <Ionicons name="ellipsis-horizontal-circle-outline" size={20} color={C.primary} style={{ position: 'absolute', right: 12, top: 12 }} />
              </TouchableOpacity>
            ) : selectedRoute ? (
              <TouchableOpacity
                style={[styles.relocatedRoutePanel, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                onPress={() => setShowRouteActions(true)}
                accessibilityRole="button"
                accessibilityLabel={`Route actions for ${selectedRoute.name}`}
              >
                <Text style={[styles.metricLabel, { color: C.textDim }]}>SELECTED ROUTE</Text>
                <Text style={[styles.routeProgressTitle, { color: C.text }]}>{selectedRoute.name}</Text>
                <Text style={[styles.metricUnit, { color: C.textMuted }]}>
                  {selectedRoute.distanceMiles.toFixed(1)} mi · +{selectedRoute.elevationGainFt} ft · {selectedRoute.estimatedMinutes} min
                </Text>
                <Ionicons name="ellipsis-horizontal-circle-outline" size={20} color={C.primary} style={{ position: 'absolute', right: 12, top: 12 }} />
              </TouchableOpacity>
            ) : null}
          </FeatureTourTarget>
        )}
      </FeatureTourScrollView>
      {runOptionsOpen && idleSetup ? (
        <Animated.View entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}
          style={styles.runOptionsOverlay} accessibilityViewIsModal onAccessibilityEscape={closeRunOptions}>
          <Pressable accessibilityElementsHidden importantForAccessibility="no"
            style={StyleSheet.absoluteFill} onPress={closeRunOptions} />
          <Animated.View entering={FadeInDown.duration(210).reduceMotion(ReduceMotion.System)}
            style={[styles.runOptionsSheet, { backgroundColor: C.bg, borderColor: C.border }]}>
            <View style={[styles.runOptionsHeader, { borderBottomColor: C.border }]}>
              <Text accessibilityRole="header" style={[styles.subTitle, { color: C.text, flex: 1 }]}>Run type &amp; options</Text>
              <Button label="Done" onPress={closeRunOptions} variant="tertiary" size="sm" />
            </View>
            <ScrollView contentContainerStyle={styles.runOptionsContent} keyboardShouldPersistTaps="handled">
              <Text style={[styles.metricLabel, { color: C.textMuted }]}>RUN TYPE</Text>
              {/* Run mode selector */}
              <View style={styles.modeRow}>
                {RUN_MODE_OPTIONS.map(option => {
                  const active = pendingMode === option.key;
                  return (
                    <TouchableOpacity
                      key={option.key}
                      style={[
                        styles.modeChip,
                        {
                          backgroundColor: active ? C.primaryDim : C.cardAlt,
                          borderColor: active ? C.primary : C.border,
                        },
                      ]}
                      onPress={() => setPendingMode(option.key)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`${option.label} run mode`}
                      accessibilityState={{ selected: active }}
                    >
                      <Ionicons name={option.icon} size={16} color={active ? C.primary : C.textMuted} />
                      <Text style={[styles.modeChipText, { color: active ? C.primary : C.textMuted }]}>{activityRunMode === 'run_walk' && option.key === 'quick' ? 'Run / Walk' : option.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[styles.modeDesc, { color: C.textDim }]}>
                {RUN_MODE_OPTIONS.find(o => o.key === pendingMode)?.desc}
              </Text>
              {/* Mode configuration */}
              {pendingMode === 'time' ? (
                <TouchableOpacity
                  style={[styles.goalConfigRow, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                  onPress={() => setGoalPickerFor('time')}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.goalConfigLabel, { color: C.textMuted }]}>Duration</Text>
                  <Text style={[styles.goalConfigValue, { color: C.text }]}>{goalMinutesInput} min ›</Text>
                </TouchableOpacity>
              ) : null}
              {pendingMode === 'distance' ? (
                <TouchableOpacity
                  style={[styles.goalConfigRow, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                  onPress={() => setGoalPickerFor('distance')}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.goalConfigLabel, { color: C.textMuted }]}>Distance</Text>
                  <Text style={[styles.goalConfigValue, { color: C.text }]}>{goalMilesInput} {distUnit} ›</Text>
                </TouchableOpacity>
              ) : null}
              {pendingMode === 'race' ? (
                <>
                  {activeAthleteId === 'athlete_default' ? <RaceEventPicker
                    events={raceEvents} value={pendingRaceEvent?.id ?? null} onChange={setPendingRaceEvent} label="Race event · optional" /> : null}
                  {pendingRaceEvent ? <Text style={[styles.modeDesc, { color: C.textDim }]}>
                    Start at the race start line. Finish race records your elapsed result; Stop race early keeps the run without a finish time.
                  </Text> : null}
                  <TouchableOpacity
                    style={[styles.goalConfigRow, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                    onPress={() => { if (!pendingRaceEvent) setGoalPickerFor('raceDist'); }}
                    disabled={Boolean(pendingRaceEvent)}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.goalConfigLabel, { color: C.textMuted }]}>Race distance</Text>
                    <Text style={[styles.goalConfigValue, { color: C.text }]}>{pendingRaceEvent ? (pendingRaceEvent.distanceMeters / (imp ? 1609.344 : 1000)).toFixed(2) : raceMilesInput} {distUnit}{pendingRaceEvent ? '' : ' ›'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.goalConfigRow, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                    onPress={() => setGoalPickerFor('racePace')}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.goalConfigLabel, { color: C.textMuted }]}>Target pace</Text>
                    <Text style={[styles.goalConfigValue, { color: C.text }]}>{paceLabel(racePaceSecInput)} {imp ? '/mi' : '/km'} ›</Text>
                  </TouchableOpacity>
                  <Text style={[styles.modeDesc, { color: C.textDim }]}>
                    Goal finish ~{fmtClockDuration((pendingRaceEvent ? pendingRaceEvent.distanceMeters / (imp ? 1609.344 : 1000) : raceMilesInput) * racePaceSecInput)} · hydration every {plannerReminder.hydrationReminderIntervalMin} min · fuel every {plannerReminder.fuelReminderIntervalMin} min
                  </Text>
                </>
              ) : null}
              {pendingMode === 'workout' ? (
                workoutForStart || runWalkForStart ? (
                  <View style={[styles.workoutDetailCard, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={[styles.goalConfigValue, { color: C.text }]}>{workoutForStart?.title ?? todayPlannedSession?.title}</Text>
                      <Text style={[styles.goalConfigLabel, { color: C.textMuted }]}>
                        {workoutForStart?.purpose ?? todayPlannedSession?.purpose}
                      </Text>
                      {runWalkForStart ? (
                        <Text style={[styles.workoutDetailText, { color: C.textMuted }]}>
                          {runWalkForStart.totalMinutes} min · {runWalkForStart.rounds} rounds · RPE {runWalkForStart.rpe}
                        </Text>
                      ) : workoutForStart ? (
                        <Text style={[styles.workoutDetailText, { color: C.textMuted }]}>
                          {workoutForStart.durationMinutes} min · Zone {workoutForStart.hrZoneTarget} · RPE {workoutForStart.rpeRange[0]}-{workoutForStart.rpeRange[1]}
                        </Text>
                      ) : null}
                      <Text style={[styles.workoutDetailText, { color: C.textMuted }]} numberOfLines={2}>
                        {(usingCustomWorkout ? undefined : todayPlannedSession?.mainSet) ?? workoutForStart?.mainSet.map(segment => segment.instructions).join(' ')}
                      </Text>
                      {!usingCustomWorkout && todayPlannedSession ? (
                        <>
                          <TouchableOpacity
                            style={[styles.inlineDetailButton, { backgroundColor: C.card, borderColor: C.border }]}
                            onPress={() => router.push({ pathname: '/(tabs)/training/workout-detail', params: { scheduledSessionId: todayPlannedSession?.scheduledSessionId } } as never)}
                            accessibilityRole="button"
                            accessibilityLabel="View workout details"
                          >
                            <Text style={[styles.inlineDetailText, { color: C.text }]}>View Workout Details</Text>
                            <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.inlineCompletionButton, { backgroundColor: C.primary }]}
                            onPress={() => {
                              if (todayPlannedSession?.completedActivityId) {
                                router.push({ pathname: '/(tabs)/activity/[activityId]', params: { activityId: todayPlannedSession.completedActivityId } } as never);
                                return;
                              }
                              router.push({ pathname: '/(tabs)/activity/manual', params: { scheduledSessionId: todayPlannedSession?.scheduledSessionId, activityType: todayPlannedSession?.activityType, mode: 'complete' } } as never);
                            }}
                            accessibilityLabel={todayPlannedSession?.completedActivityId ? 'View completed running activity' : 'Log completion for scheduled running workout'}
                            accessibilityRole="button"
                          >
                            <Text style={[styles.inlineCompletionText, { color: C.onPrimary }]}>
                              {todayPlannedSession?.completedActivityId ? 'View Completed Activity' : 'Log Completion'}
                            </Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        <TouchableOpacity
                          style={[styles.inlineDetailButton, { backgroundColor: C.card, borderColor: C.border }]}
                          onPress={() => router.push({ pathname: '/(tabs)/training/run-creator', params: { editId: selectedCustomRun?.id } } as never)}
                          accessibilityRole="button"
                          accessibilityLabel="Edit custom workout"
                        >
                          <Text style={[styles.inlineDetailText, { color: C.text }]}>Edit Custom Workout</Text>
                          <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ) : (
                  <View style={[styles.workoutDetailCard, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
                    <Text style={[styles.goalConfigValue, { color: C.text }]}>
                      {requestedSessionId || requestedCustomRunId ? 'Workout unavailable' : 'No workout selected'}
                    </Text>
                    <Text style={[styles.workoutDetailText, { color: C.textMuted }]}>
                      {requestedCustomRunId ? 'This run is unavailable in your saved workouts.'
                        : requestedSessionId ? 'Check Calendar for the latest schedule, or choose another run mode.'
                        : 'Build a time, distance, pace, and HR-zone workout for outdoor runs or treadmill sessions.'}
                    </Text>
                    <TouchableOpacity
                      style={[styles.inlineCompletionButton, { backgroundColor: C.primary }]}
                      onPress={() => {
                        if (requestedCustomRunId) { closeRunOptions(); onFinished?.(); }
                        else router.push(requestedSessionId ? '/(tabs)/calendar' : '/(tabs)/training/run-creator');
                      }}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.inlineCompletionText, { color: C.onPrimary }]}>{requestedCustomRunId ? 'Open Running Plan' : requestedSessionId ? 'Open Calendar' : 'Build Workout'}</Text>
                    </TouchableOpacity>
                  </View>
                )
              ) : null}
              {pendingEnvironment === 'indoor' ? (
                <>
                  <Text style={[styles.modeDesc, { color: C.textDim }]}>
                    No GPS, no map. Distance is labeled by source and can be corrected against the treadmill display when you finish.
                  </Text>
                  <Text style={[styles.modeDesc, { color: C.textMuted, marginTop: spacing.sm }]}>
                    Where will your phone be during this workout?
                  </Text>
                  <View style={styles.modeRow}>
                    {TREADMILL_PLACEMENT_OPTIONS.map(option => {
                      const active = pendingTreadmillPlacement === option.key;
                      return (
                        <TouchableOpacity
                          key={option.key}
                          style={[
                            styles.modeChip,
                            { backgroundColor: active ? C.primaryDim : C.cardAlt, borderColor: active ? C.primary : C.border },
                          ]}
                          onPress={() => setPendingTreadmillPlacement(option.key)}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityLabel={option.label}
                        >
                          <Ionicons name={option.icon} size={16} color={active ? C.primary : C.textMuted} />
                          <Text style={[styles.modeChipText, { color: active ? C.primary : C.textMuted }]}>{option.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={[styles.modeDesc, { color: C.textDim }]}>
                    {TREADMILL_PLACEMENT_OPTIONS.find(option => option.key === pendingTreadmillPlacement)?.desc}
                    {' '}
                    Distance: {labelForMetricSource(pendingTreadmillAvailability.distance)}. Cadence: {labelForMetricSource(pendingTreadmillAvailability.cadence)}.
                  </Text>
                </>
              ) : null}
              {setupIsOutdoor ? (
                <>
                  <Text style={[styles.metricLabel, { color: C.textMuted }]}>ROUTE</Text>
                  {selectedRoute ? <Button label={selectedRoute.name} icon="map-outline" variant="secondary" size="sm"
                    onPress={() => setShowRouteActions(true)} trailingIcon="chevron-forward" /> : null}
                  {onOpenRoutes ? <Button label={selectedRoute ? 'Choose another route' : 'Choose a route'} variant="secondary"
                    onPress={() => { closeRunOptions(); onOpenRoutes(); }} trailingIcon="chevron-forward" size="sm" /> : null}
                </>
              ) : null}
              {watchControls}
              <FeatureTourTarget targetId="running.voice">{voiceControls}</FeatureTourTarget>
              {setupIsOutdoor ? <RunningAutoPauseControl compact /> : null}
            </ScrollView>
          </Animated.View>
        </Animated.View>
      ) : null}
      <Modal visible={showRouteActions} transparent animationType="slide" onRequestClose={() => setShowRouteActions(false)}>
        <TouchableOpacity style={styles.pointMenuOverlay} activeOpacity={1} onPress={() => setShowRouteActions(false)}>
          <View style={[styles.pointMenuSheet, { backgroundColor: C.card, borderColor: C.border, paddingBottom: insets.bottom + 18 }]}>
            <Text style={[styles.subTitle, { color: C.text }]}>{selectedRoute?.name}</Text>
            <Text style={[styles.metricUnit, { color: C.textMuted, marginBottom: 8 }]}>
              {selectedRoute?.distanceMiles.toFixed(1)} mi · {routeAttachment.direction === 'reverse' ? 'Reversed' : 'Forward'}
            </Text>
            <TouchableOpacity
              style={[styles.pointMenuRow, { borderBottomColor: C.border }]}
              onPress={() => {
                setShowRouteActions(false);
                if (selectedRoute) router.push({ pathname: '/(tabs)/training/route-detail', params: { routeId: selectedRoute.id } } as never);
              }}
            >
              <Text style={{ color: C.text, fontWeight: '700' }}>View Route Details</Text>
              <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pointMenuRow, { borderBottomColor: C.border }]}
              disabled={isActive}
              onPress={confirmReverseRoute}
            >
              <Text style={{ color: C.text, fontWeight: '700' }}>{isActive?'Route direction is fixed during this run':'Reverse Route'}</Text>
              <Ionicons name="swap-horizontal-outline" size={19} color={C.primary} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.pointMenuRow, { borderBottomColor: C.border }]} onPress={removeRouteFromToday}>
              <Text style={{ color: C.critical, fontWeight: '700' }}>Remove From Today&apos;s Run</Text>
              <Ionicons name="remove-circle-outline" size={19} color={C.critical} />
            </TouchableOpacity>
            <TouchableOpacity style={{ paddingVertical: 14, alignItems: 'center' }} onPress={() => setShowRouteActions(false)}>
              <Text style={{ color: C.textMuted, fontWeight: '700' }}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Goal pickers */}
      <PickerWheel
        visible={goalPickerFor === 'time'}
        title="Run duration (minutes)"
        values={TIME_GOAL_VALUES}
        selectedValue={goalMinutesInput}
        formatValue={v => `${v} min`}
        onConfirm={v => { setGoalMinutesInput(v); setGoalPickerFor(null); }}
        onClose={() => setGoalPickerFor(null)}
      />
      <DistanceHundredthsPickerWheel
        visible={goalPickerFor === 'distance'}
        title="Run distance"
        unitLabel={distUnit}
        selectedValue={goalMilesInput}
        confirmLabel="Set Distance"
        onConfirm={v => { setGoalMilesInput(v); setGoalPickerFor(null); }}
        onClose={() => setGoalPickerFor(null)}
      />
      <DistanceHundredthsPickerWheel
        visible={goalPickerFor === 'raceDist'}
        title="Race distance"
        unitLabel={distUnit}
        selectedValue={raceMilesInput}
        confirmLabel="Set Distance"
        onConfirm={v => { setRaceMilesInput(v); setGoalPickerFor(null); }}
        onClose={() => setGoalPickerFor(null)}
      />
      <PickerWheel
        visible={goalPickerFor === 'racePace'}
        title={`Target pace (${imp ? 'per mile' : 'per km'})`}
        values={RACE_PACE_VALUES}
        selectedValue={racePaceSecInput}
        formatValue={v => `${paceLabel(v)} ${imp ? '/mi' : '/km'}`}
        onConfirm={v => { setRacePaceSecInput(v); setGoalPickerFor(null); }}
        onClose={() => setGoalPickerFor(null)}
      />
    </View>
  );
}

// ─── Hydration Tab ────────────────────────────────────────────────────────────
function HydrationTabLegacy() {
  const C = useColors();
  const router = useRouter();
  const { units } = useSettingsStore();
  const weightKg = useOnboardingStore(s => s.data.weightKg || 70);
  const imp = units === 'imperial';
  const wtUnit = imp ? 'lbs' : 'kg';
  const distUnit = imp ? 'mi' : 'km';
  const [runType, setRunType] = useState<'Easy' | 'Long' | 'Workout' | 'Race'>('Long');
  const [goal, setGoal] = useState<HydrationGoal>('strong');
  const [distanceInput, setDistanceInput] = useState('8');
  const [durationInput, setDurationInput] = useState('90');
  const [tempInput, setTempInput] = useState('65');
  const [humidity, setHumidity] = useState<number | null>(null);
  const [weatherBusy, setWeatherBusy] = useState(false);
  const [weatherNote, setWeatherNote] = useState('Manual temp');
  const [effort, setEffort] = useState(5);
  const [sweatiness, setSweatiness] = useState<Sweatiness>('average');
  const [saltiness, setSaltiness] = useState<Saltiness>('moderate');
  const [cramping, setCramping] = useState<CrampingFrequency>('rarely');
  const [fluidComfort, setFluidComfort] = useState<FluidComfort>('moderate');
  const [carbTolerance, setCarbTolerance] = useState('60');
  const [sweatRate, setSweatRate] = useState('');
  const [sweatSodium, setSweatSodium] = useState('');
  const [preWt, setPreWt] = useState('');
  const [postWt, setPostWt] = useState('');
  const [waterOz, setWaterOz] = useState('');
  const [result, setResult] = useState<string | null>(null);

  const distance = Math.max(0, Number(distanceInput) || 0);
  const distanceMiles = imp ? distance : distance / 1.609344;
  const durationMin = Math.max(10, Math.round(Number(durationInput) || 90));
  const tempF = Math.max(20, Math.min(115, Math.round(Number(tempInput) || 65)));
  const hydrationInput = useMemo(() => ({
    distanceMiles,
    durationMin,
    bodyWeightKg: weightKg,
    effort,
    weatherBand: weatherBandForTemp(tempF),
    temperatureF: tempF,
    humidityBand: (humidity === null ? 'moderate' : humidity >= 80 ? 'very_high' : humidity >= 60 ? 'high' : humidity <= 35 ? 'low' : 'moderate') as 'moderate' | 'very_high' | 'high' | 'low',
    sunExposure: 'mixed' as const,
    sweatiness,
    saltiness,
    cramping,
    fluidComfort,
    carbToleranceGh: Number(carbTolerance) || undefined,
    sweatRateTestLh: Number(sweatRate) || undefined,
    sweatSodiumMgL: Number(sweatSodium) || undefined,
    goal,
  }), [
    carbTolerance, cramping, distanceMiles, durationMin, effort, fluidComfort,
    goal, humidity, saltiness, sweatRate, sweatiness, sweatSodium, tempF, weightKg,
  ]);
  const fuelPlan = useMemo(() => calculateHydrationPlan(hydrationInput), [hydrationInput]);
  const planWhy = useMemo(() => explainPlan(hydrationInput, fuelPlan), [hydrationInput, fuelPlan]);

  function fluidRangeLabel(lowL: number, highL: number) {
    return imp
      ? `${Math.round(lowL * 33.814)}-${Math.round(highL * 33.814)} oz/hr`
      : `${Math.round(lowL * 1000)}-${Math.round(highL * 1000)} mL/hr`;
  }

  function fluidTotalLabel(liters: number) {
    return imp ? `${Math.round(liters * 33.814)} oz` : `${liters.toFixed(1)} L`;
  }

  function SelectPills<T extends string>({
    value, options, onChange,
  }: {
    value: T;
    options: { label: string; value: T }[];
    onChange: (value: T) => void;
  }) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 }}>
        {options.map(option => {
          const active = option.value === value;
          return (
            <TouchableOpacity
              key={option.value}
              onPress={() => onChange(option.value)}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 7,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: active ? C.primary : C.border,
                backgroundColor: active ? C.primaryDim : C.cardAlt,
              }}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 11, fontWeight: '800', color: active ? C.primary : C.textMuted }}>
                {option.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  }

  async function useCurrentWeather() {
    setWeatherBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Location needed', 'Allow location to use current weather for your fuel plan.');
        return;
      }

      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = location.coords;
      const response = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude.toFixed(4)}&longitude=${longitude.toFixed(4)}&current=temperature_2m,relative_humidity_2m&temperature_unit=fahrenheit`,
      );
      if (!response.ok) throw new Error('Weather lookup failed.');
      const json = await response.json() as {
        current?: { temperature_2m?: number; relative_humidity_2m?: number };
      };
      const nextTemp = json.current?.temperature_2m;
      const nextHumidity = json.current?.relative_humidity_2m;
      if (typeof nextTemp !== 'number') throw new Error('No current temperature found.');

      setTempInput(String(Math.round(nextTemp)));
      setHumidity(typeof nextHumidity === 'number' ? Math.round(nextHumidity) : null);
      setWeatherNote('Using current location');
    } catch (error) {
      Alert.alert('Weather unavailable', error instanceof Error ? error.message : 'Could not load current weather.');
    } finally {
      setWeatherBusy(false);
    }
  }

  function calcSweat() {
    const pre = parseFloat(preWt || '0');
    const post = parseFloat(postWt || '0');
    const water = parseFloat(waterOz || '0');
    if (!pre || !post) return;
    const lostLbs = (pre - post) * (imp ? 1 : 2.205);
    const netLost = Math.max(0, lostLbs * 16 - water);
    const sweatLh = Math.max(0, (netLost / 33.814) / Math.max(0.25, durationMin / 60));
    setSweatRate(sweatLh.toFixed(2));
    setResult(`Estimated sweat rate: ${sweatLh.toFixed(2)} L/hr. The plan above now uses this value as a stronger personalization input.`);
  }

  return (
    <ScrollView contentContainerStyle={styles.runScrollContent} showsVerticalScrollIndicator={false}>
      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <View style={styles.cardHeaderRow}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>RUN HYDRATION PLANNER</Text>
          <TouchableOpacity onPress={useCurrentWeather} disabled={weatherBusy} activeOpacity={0.8}>
            <Text style={[{ fontSize: 11, fontWeight: '800', color: C.primary }]}>
              {weatherBusy ? 'Loading...' : 'Use location'}
            </Text>
          </TouchableOpacity>
        </View>
        <View style={{ gap: 8 }}>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Run type</Text>
            <SelectPills
              value={runType}
              onChange={setRunType}
              options={[
                { label: 'Easy', value: 'Easy' },
                { label: 'Long', value: 'Long' },
                { label: 'Workout', value: 'Workout' },
                { label: 'Race', value: 'Race' },
              ]}
            />
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Distance</Text>
            <TextInput
              value={distanceInput}
              onChangeText={setDistanceInput}
              keyboardType="numeric"
              placeholder="8"
              placeholderTextColor={C.textDim}
              style={[styles.input, { backgroundColor: C.cardAlt, borderColor: C.border, color: C.text }]}
            />
            <Text style={[{ fontSize: 12, color: C.textDim }]}>{distUnit}</Text>
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Run duration</Text>
            <TextInput
              value={durationInput}
              onChangeText={setDurationInput}
              keyboardType="number-pad"
              placeholder="90"
              placeholderTextColor={C.textDim}
              style={[styles.input, { backgroundColor: C.cardAlt, borderColor: C.border, color: C.text }]}
            />
            <Text style={[{ fontSize: 12, color: C.textDim }]}>min</Text>
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Temperature</Text>
            <TextInput
              value={tempInput}
              onChangeText={(value) => { setTempInput(value); setWeatherNote('Manual temp'); setHumidity(null); }}
              keyboardType="number-pad"
              placeholder="65"
              placeholderTextColor={C.textDim}
              style={[styles.input, { backgroundColor: C.cardAlt, borderColor: C.border, color: C.text }]}
            />
            <Text style={[{ fontSize: 12, color: C.textDim }]}>°F</Text>
          </View>
        </View>
        <Text style={[{ fontSize: 11, color: C.textDim, lineHeight: 17, marginTop: 8 }]}>
          {weatherNote}{humidity !== null ? ` · Humidity ${humidity}%` : ''} · {fuelPlan.confidence.label}
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.cardLabel, { color: C.textDim }]}>EFFORT + CONDITIONS</Text>
        <View style={{ gap: 10, marginTop: 8 }}>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Effort</Text>
            <TouchableOpacity style={[styles.stepBtn, { backgroundColor: C.cardAlt }]} onPress={() => setEffort(v => Math.max(1, v - 1))}>
              <Ionicons name="remove" size={16} color={C.text} />
            </TouchableOpacity>
            <Text style={[{ minWidth: 44, textAlign: 'center', fontSize: 16, fontWeight: '900', color: C.text }]}>{effort}/10</Text>
            <TouchableOpacity style={[styles.stepBtn, { backgroundColor: C.cardAlt }]} onPress={() => setEffort(v => Math.min(10, v + 1))}>
              <Ionicons name="add" size={16} color={C.text} />
            </TouchableOpacity>
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Goal</Text>
            <SelectPills
              value={goal}
              onChange={setGoal}
              options={[
                { label: 'Finish', value: 'finish' },
                { label: 'Strong', value: 'strong' },
                { label: 'Race', value: 'race_limit' },
              ]}
            />
          </View>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.cardLabel, { color: C.textDim }]}>YOUR SWEAT PROFILE</Text>
        <View style={{ gap: 10, marginTop: 8 }}>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Sweatiness</Text>
            <SelectPills
              value={sweatiness}
              onChange={setSweatiness}
              options={[
                { label: 'Low', value: 'low' },
                { label: 'Average', value: 'average' },
                { label: 'High', value: 'high' },
                { label: 'Very high', value: 'very_high' },
              ]}
            />
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Saltiness</Text>
            <SelectPills
              value={saltiness}
              onChange={setSaltiness}
              options={[
                { label: 'Low', value: 'low' },
                { label: 'Moderate', value: 'moderate' },
                { label: 'Salty', value: 'salty' },
                { label: 'Very salty', value: 'very_salty' },
              ]}
            />
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Cramping</Text>
            <SelectPills
              value={cramping}
              onChange={setCramping}
              options={[
                { label: 'Never', value: 'never' },
                { label: 'Rarely', value: 'rarely' },
                { label: 'Sometimes', value: 'sometimes' },
                { label: 'Often', value: 'often' },
              ]}
            />
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Sweat rate</Text>
            <TextInput
              value={sweatRate}
              onChangeText={setSweatRate}
              keyboardType="numeric"
              placeholder="optional"
              placeholderTextColor={C.textDim}
              style={[styles.input, { backgroundColor: C.cardAlt, borderColor: C.border, color: C.text }]}
            />
            <Text style={[{ fontSize: 12, color: C.textDim }]}>L/hr</Text>
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Sweat sodium</Text>
            <TextInput
              value={sweatSodium}
              onChangeText={setSweatSodium}
              keyboardType="numeric"
              placeholder="optional"
              placeholderTextColor={C.textDim}
              style={[styles.input, { backgroundColor: C.cardAlt, borderColor: C.border, color: C.text }]}
            />
            <Text style={[{ fontSize: 12, color: C.textDim }]}>mg/L</Text>
          </View>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.cardLabel, { color: C.textDim }]}>GUT + CARRY PLAN</Text>
        <View style={{ gap: 10, marginTop: 8 }}>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Carb tolerance</Text>
            <TextInput
              value={carbTolerance}
              onChangeText={setCarbTolerance}
              keyboardType="number-pad"
              placeholder="60"
              placeholderTextColor={C.textDim}
              style={[styles.input, { backgroundColor: C.cardAlt, borderColor: C.border, color: C.text }]}
            />
            <Text style={[{ fontSize: 12, color: C.textDim }]}>g/hr</Text>
          </View>
          <View style={styles.inputRow}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>Fluid comfort</Text>
            <SelectPills
              value={fluidComfort}
              onChange={setFluidComfort}
              options={[
                { label: 'Small sips', value: 'low' },
                { label: 'Moderate', value: 'moderate' },
                { label: 'Drink well', value: 'high' },
              ]}
            />
          </View>
          <Text style={[{ fontSize: 11, color: C.textDim, lineHeight: 17 }]}>
            Use bottles, gels, drink mix, or aid stations. Count carbs and sodium separately even when one product contains both.
          </Text>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.cardLabel, { color: C.textDim }]}>TARGET RANGES FOR THIS RUN</Text>
        <View style={styles.fuelGrid}>
          <View style={[styles.fuelCell, { backgroundColor: C.cardAlt }]}>
            <Text style={[styles.metricLabel, { color: C.textDim }]}>CARBS</Text>
            <Text style={[styles.fuelValue, { color: C.text }]}>{fuelPlan.range.carbsLowG}-{fuelPlan.range.carbsHighG} g/hr</Text>
            <Text style={[styles.metricUnit, { color: C.textMuted }]}>{fuelPlan.totals.carbsG} g total</Text>
          </View>
          <View style={[styles.fuelCell, { backgroundColor: C.cardAlt }]}>
            <Text style={[styles.metricLabel, { color: C.textDim }]}>FLUID</Text>
            <Text style={[styles.fuelValue, { color: C.text }]}>{fluidRangeLabel(fuelPlan.range.fluidLowL, fuelPlan.range.fluidHighL)}</Text>
            <Text style={[styles.metricUnit, { color: C.textMuted }]}>{fluidTotalLabel(fuelPlan.totals.fluidL)} total</Text>
          </View>
          <View style={[styles.fuelCell, { backgroundColor: C.primaryDim, borderWidth: 1, borderColor: C.primary }]}>
            <Text style={[styles.metricLabel, { color: C.textDim }]}>SODIUM</Text>
            <Text style={[styles.fuelValue, { color: C.primary }]}>{fuelPlan.range.sodiumLowMg}-{fuelPlan.range.sodiumHighMg} mg/hr</Text>
            <Text style={[styles.metricUnit, { color: C.textMuted }]}>{fuelPlan.totals.sodiumMg} mg total</Text>
          </View>
        </View>
        <View style={[styles.paceBox, { backgroundColor: C.cardAlt, marginTop: 10 }]}>
          <Text style={[{ fontSize: 12, color: C.textMuted, lineHeight: 18 }]}>
            Start target: {fuelPlan.hourly.carbsG} g carbs/hr · {fuelPlan.hourly.fluidOz} oz fluid/hr · {fuelPlan.hourly.sodiumMg} mg sodium/hr.
            Drink sodium concentration: {fuelPlan.hourly.sodiumMgPerL} mg/L.
          </Text>
        </View>
        <View style={[styles.paceBox, { backgroundColor: C.primaryDim, borderWidth: 1, borderColor: C.primary, marginTop: 10 }]}>
          <Text style={[{ fontSize: 10, fontWeight: '700', color: C.primary, letterSpacing: 0.7, marginBottom: 4 }]}>WHY THESE TARGETS</Text>
          <Text style={[{ fontSize: 12, color: C.textMuted, lineHeight: 18 }]}>{planWhy}</Text>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.subTitle, { color: C.text, marginBottom: 10 }]}>Before, During, After</Text>
        <Text style={[{ fontSize: 12, color: C.textMuted, lineHeight: 19 }]}>
          Before: {fuelPlan.preRun ? `${fuelPlan.preRun.fluidMl[0]}-${fuelPlan.preRun.fluidMl[1]} mL with sodium ${fuelPlan.preRun.timing}` : 'Start normally hydrated. No special preload needed.'}
        </Text>
        <Text style={[{ fontSize: 12, color: C.textMuted, lineHeight: 19, marginTop: 6 }]}>
          During: {fuelPlan.execution.join(' ')}
        </Text>
        <Text style={[{ fontSize: 12, color: C.textMuted, lineHeight: 19, marginTop: 6 }]}>
          After: Rehydrate about {fuelPlan.postRun.estimatedFluidL[0]}-{fuelPlan.postRun.estimatedFluidL[1]} L over the next few hours. Include sodium or salty food.
        </Text>
      </View>

      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.subTitle, { color: C.text, marginBottom: 6 }]}>Calculate Your Sweat Rate</Text>
        <Text style={[{ fontSize: 12, color: C.textMuted, lineHeight: 19, marginBottom: 10 }]}>
          Weigh yourself before a 60-min run. Do not drink water during. Weigh yourself after. Then calculate total sweat loss and replace 50–80% per hour.
        </Text>
        {[
          { label: 'Pre-run weight', value: preWt, set: setPreWt },
          { label: 'Post-run weight', value: postWt, set: setPostWt },
          { label: 'Water consumed', value: waterOz, set: setWaterOz },
        ].map(f => (
          <View key={f.label} style={[styles.inputRow, { marginBottom: 8 }]}>
            <Text style={[{ fontSize: 12, color: C.textMuted, width: 110 }]}>{f.label}</Text>
            <TextInput
              value={f.value}
              onChangeText={f.set}
              keyboardType="numeric"
              placeholder="0"
              placeholderTextColor={C.textDim}
              style={[styles.input, { backgroundColor: C.cardAlt, borderColor: C.border, color: C.text }]}
            />
            <Text style={[{ fontSize: 12, color: C.textDim }]}>{wtUnit}</Text>
          </View>
        ))}
        <TouchableOpacity style={[styles.bigBtn, { backgroundColor: C.primary }]} onPress={calcSweat} activeOpacity={0.8}>
          <Text style={[styles.bigBtnText, { color: C.onPrimary }]}>Calculate</Text>
        </TouchableOpacity>
        {result && (
          <View style={[styles.paceBox, { backgroundColor: C.primaryDim, borderWidth: 1, borderColor: C.primary, marginTop: 10 }]}>
            <Text style={[{ fontSize: 12, color: C.text, lineHeight: 18 }]}>{result}</Text>
          </View>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.subTitle, { color: C.text, marginBottom: 6 }]}>Warnings + Confidence</Text>
        <Text style={[{ fontSize: 12, color: C.textMuted, lineHeight: 19 }]}>
          Sweat rate: {fuelPlan.physiology.sweatRateLh} L/hr · Sweat sodium: {fuelPlan.physiology.sweatSodiumMgL} mg/L · Confidence: {fuelPlan.confidence.score}/100
        </Text>
        {[...fuelPlan.warnings, ...fuelPlan.notes].slice(0, 5).map(item => (
          <Text key={item} style={[{ fontSize: 12, color: C.textMuted, lineHeight: 19, marginTop: 6 }]}>• {item}</Text>
        ))}
        <Text style={[{ fontSize: 11, color: C.textDim, lineHeight: 17, marginTop: 8 }]}>
          This is a performance-planning estimate, not medical advice. Test it in training and do not force fluid beyond thirst or gut comfort.
        </Text>
      </View>
    </ScrollView>
  );
}

function HydrationTab() {
  return <HydrationPlannerScreen embedded />;
}

// ─── Routes Tab ───────────────────────────────────────────────────────────────
function RoutesTab({ onStartRoute }: { onStartRoute: () => void }) {
  const [routeWatchStart] = useState(createWatchStartCoordinator);
  const C = useColors();
  const router = useRouter();
  const { units } = useSettingsStore();
  const imp = units === 'imperial';
  const isActive = useActiveRunStore(s => s.isActive);
  const startRun = useActiveRunStore(s => s.startRun);
  const cancelRun = useActiveRunStore(s => s.cancelRun);
  const routes = useRouteStore(s => s.routes);
  const selectedRouteId = useRouteStore(s => s.selectedRouteId);
  const attachRoute = useRouteStore(s => s.attachRoute);
  const updateRoute = useRouteStore(s => s.updateRoute);
  const removeRoute = useRouteStore(s => s.removeRoute);
  const [expanded, setExpanded] = useState<string | null>(selectedRouteId);
  const [folderFilter, setFolderFilter] = useState<RunRoute['folder'] | 'all'>('all');
  const [offlineDownloadingRouteId, setOfflineDownloadingRouteId] = useState<string | null>(null);
  const [offlineDeletingRouteId, setOfflineDeletingRouteId] = useState<string | null>(null);

  const filteredRoutes = routes.filter(route => folderFilter === 'all' || route.folder === folderFilter);

  async function saveRouteOfflineMap(route: RunRoute) {
    if (offlineDownloadingRouteId || offlineDeletingRouteId) return;

    if (!isMapboxConfigured()) {
      Alert.alert(
        'Mapbox token required',
        'Add EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN to the build environment before offline route maps can download in TestFlight.',
      );
      return;
    }

    const packName = routeOfflinePackName(route.id);
    setOfflineDownloadingRouteId(route.id);
    updateRoute(route.id, {
      offlineMap: {
        provider: 'mapbox',
        status: 'downloading',
        packName,
        progress: 0,
        updatedAt: Date.now(),
      },
    });

    try {
      const options = await downloadRouteOfflinePack(route, progress => {
        updateRoute(route.id, {
          offlineMap: {
            provider: 'mapbox',
            status: 'downloading',
            packName,
            progress: progress.percentage,
            updatedAt: Date.now(),
          },
        });
      });
      updateRoute(route.id, {
        offlineMap: {
          provider: 'mapbox',
          status: 'ready',
          packName: options.name,
          progress: 100,
          updatedAt: Date.now(),
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Offline map download failed.';
      updateRoute(route.id, {
        offlineMap: {
          provider: 'mapbox',
          status: 'failed',
          packName,
          updatedAt: Date.now(),
          error: message,
        },
      });
      Alert.alert('Offline map unavailable', message);
    } finally {
      setOfflineDownloadingRouteId(null);
    }
  }

  async function removeRouteOfflineMap(route: RunRoute) {
    if (offlineDeletingRouteId || offlineDownloadingRouteId) return;

    Alert.alert(
      'Delete offline map?',
      `Remove the downloaded offline map for "${route.name}"? The saved route will stay in your Routes tab.`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Delete Map',
          style: 'destructive',
          onPress: () => {
            setOfflineDeletingRouteId(route.id);
            deleteRouteOfflinePack(route)
              .catch(() => undefined)
              .finally(() => {
                updateRoute(route.id, {
                  offlineMap: {
                    provider: 'mapbox',
                    status: 'not_downloaded',
                    updatedAt: Date.now(),
                  },
                });
                setOfflineDeletingRouteId(null);
              });
          },
        },
      ],
    );
  }

  function confirmDeleteRoute(route: RunRoute) {
    Alert.alert('Delete route?', `Remove "${route.name}" from your saved routes?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete Route',
        style: 'destructive',
        onPress: () => {
          if (route.offlineMap?.status === 'ready') {
            deleteRouteOfflinePack(route).catch(() => undefined);
          }
          removeRoute(route.id);
          setExpanded(current => current === route.id ? null : current);
        },
      },
    ]);
  }

  async function startRoute(route: RunRoute) {
    if (!activeSessionStoresHydrated()) {
      Alert.alert('Restoring session', 'StrideOS is restoring your active-session state. Try again in a moment.');
      return;
    }
    const conflict = getConflictingActiveSession('running');
    if (conflict) {
      Alert.alert(
        'Another session is active',
        `${conflict.name} is still in progress. Continue it or end it before starting this route.`,
        [
          {
            text: 'Continue Current Session',
            onPress: () => router.push(conflict.route as never),
          },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
      return;
    }
    attachRoute(route.id);
    if (isActive) {
      onStartRoute();
      return;
    }

    try {
      startRun(null,{mode:'quick',environment:'outdoor',routeSnapshot:route});
      const startedAt = useActiveRunStore.getState().startTime;
      const startedWorkoutInstanceId = useActiveRunStore.getState().workoutInstanceId;
      await startRunLiveActivity({
        workoutInstanceId: startedWorkoutInstanceId ?? undefined,
        sessionId: startedAt ? `run:${startedAt}` : '',
        sessionSource: 'running',
        elapsedSeconds: 0,
        distanceMiles: 0,
        averagePace: '--:--',
        heartRateBpm: null,
        zoneLabel: 'Zone --',
        zoneStatus: 'unknown',
        isPaused: false,
      }).catch(console.warn);
      await startLocationTracking();
      const lease = captureOwnerLease();
      if (startedWorkoutInstanceId) void routeWatchStart.request({
        workoutInstanceId: startedWorkoutInstanceId,
        workoutKind: 'run',
        isCurrent: () => {
          const current = useActiveRunStore.getState();
          return !!lease && ownerLeaseIsCurrent(lease) && current.isActive && !current.isPaused
            && current.completionRequestedAt == null && current.workoutInstanceId === startedWorkoutInstanceId;
        },
        getStatus: getStrideWatchStatus,
        activate: activateStrideWatchConnectivity,
        setContext: async () => undefined,
        start: () => startStrideWatchRun({ workoutInstanceId: startedWorkoutInstanceId,
          title: route.name, environment: 'outdoor', targetZone: null }),
      });
      speakCue('Starting workout.', 'interval');
      speakCue(route.segments.length > 0
        ? `Route: ${route.name}. ${route.segments.length} interval markers set.`
        : `Route: ${route.name}.`, 'navigation');
      onStartRoute();
    } catch (error) {
      endStrideWatchRun(useActiveRunStore.getState().workoutInstanceId).catch(() => undefined);
      clearVoiceCueQueue();
      cancelRun();
      Alert.alert('Location unavailable', error instanceof Error ? error.message : 'Could not start GPS tracking.');
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.runScrollContent} showsVerticalScrollIndicator={false}>
      {/* Full-screen Route Builder: the single route-creation entry point.
          (The old inline builder was removed as redundant — Build 31.) */}
      <TouchableOpacity
            style={[styles.card, { backgroundColor: C.primaryDim, borderColor: C.primary, flexDirection: 'row', alignItems: 'center', gap: 12 }]}
            onPress={() => router.push('/(tabs)/training/route-builder' as any)}
            activeOpacity={0.85}
          >
            <Ionicons name="map-outline" size={22} color={C.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.subTitle, { color: C.text }]}>Route Builder</Text>
              <Text style={[{ fontSize: 11, color: C.textMuted, marginTop: 2 }]}>
                Snap-to-path routing, draggable points, elevation, and saved route details.
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.primary} />
          </TouchableOpacity>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
            {[
              { key: 'all' as const, label: 'All' },
              { key: 'easy' as const, label: 'Easy' },
              { key: 'tempo' as const, label: 'Tempo' },
              { key: 'long' as const, label: 'Long Run' },
              { key: 'custom' as const, label: 'Custom' },
            ].map(chip => (
              <TouchableOpacity
                key={chip.key}
                style={[
                  styles.routeChip,
                  {
                    backgroundColor: folderFilter === chip.key ? C.primaryDim : C.cardAlt,
                    borderColor: folderFilter === chip.key ? C.primary : 'transparent',
                  },
                ]}
                onPress={() => setFolderFilter(chip.key)}
              >
                <Text style={[styles.routeChipText, { color: folderFilter === chip.key ? C.primary : C.textMuted }]}>{chip.label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {filteredRoutes.map(r => {
            const isExpanded = expanded === r.id;
            const dist = imp ? r.distanceMiles : r.distanceMiles * 1.609344;
            const elev = imp ? r.elevationGainFt : r.elevationGainFt * 0.3048;
            const offlineStatus = r.offlineMap?.status ?? 'not_downloaded';
            const isDownloadingOfflineMap = offlineDownloadingRouteId === r.id || offlineStatus === 'downloading';
            const isDeletingOfflineMap = offlineDeletingRouteId === r.id;
            const offlineProgress = Math.round(r.offlineMap?.progress ?? 0);
            return (
        <TouchableOpacity
          key={r.id}
          style={[styles.card, { backgroundColor: isExpanded ? C.primaryDim : C.card, borderColor: isExpanded ? C.primary : C.border, borderWidth: isExpanded ? 1.5 : 1 }]}
          onPress={() => {
            setExpanded(p => p === r.id ? null : r.id);
          }}
          activeOpacity={0.8}
        >
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.subTitle, { color: C.text }]}>{r.name}</Text>
            <View style={[styles.badge, { backgroundColor: C.cardAlt }]}>
              <Text style={[styles.badgeText, { color: C.textMuted }]}>{r.difficulty}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            <Text style={[{ fontSize: 12, color: C.textMuted }]}>{dist.toFixed(1)} {imp ? 'mi' : 'km'}</Text>
            <Text style={[{ fontSize: 12, color: C.textMuted }]}>+{Math.round(elev)} {imp ? 'ft' : 'm'} gain</Text>
            <Text style={[{ fontSize: 12, color: C.textMuted }]}>{r.estimatedMinutes} min</Text>
            <Text style={[{ fontSize: 12, color: C.textMuted }]}>{r.segments.length} segments</Text>
            <Text style={[{ fontSize: 12, color: offlineStatus === 'ready' ? C.positive : offlineStatus === 'failed' ? C.warning : C.textMuted }]}>
              {offlineStatus === 'downloading' ? `${offlineProgress}% offline` : routeOfflineStatusLabel(offlineStatus)}
            </Text>
          </View>
          {isExpanded && (
            <View style={[{ marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.border }]}>
              <RoutePreviewMap
                points={r.points}
                segments={r.segments}
                style={styles.routePreviewMap}
                lineColor={C.primary}
                segmentColor={C.warning}
                customMapStyle={DARK_MAP_STYLE}
              />
              {r.segments.length ? (
                <View style={{ gap: 6, marginBottom: 10 }}>
                  <Text style={[styles.cardLabel, { color: C.textDim }]}>INTERVALS</Text>
                  {r.segments.map(segment => (
                    <View key={segment.label} style={[styles.zoneRow, { backgroundColor: C.cardAlt }]}>
                      <Text style={[{ fontSize: 12, fontWeight: '700', color: C.text }]}>Segment {segment.label}</Text>
                      <Text style={[{ fontSize: 12, color: C.textMuted }]}>{segment.distanceMiles.toFixed(2)} mi from start</Text>
                    </View>
                  ))}
                </View>
              ) : null}
              <View style={{ marginBottom: 10 }}>
                <Text style={[styles.cardLabel, { color: C.textDim, marginBottom: 6 }]}>ELEVATION PROFILE</Text>
                {r.elevationProfileFt && r.elevationProfileFt.length >= 2 ? (
                  <ElevationProfile profile={r.elevationProfileFt} color={C.primary} />
                ) : (
                  <ElevationPlaceholder />
                )}
              </View>
              <TouchableOpacity
                style={[styles.bigBtn, { backgroundColor: C.primary }]}
                onPress={() => startRoute(r)}
                activeOpacity={0.8}
              >
                <Text style={[styles.bigBtnText, { color: C.onPrimary }]}>Start on This Route</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.bigBtn, { backgroundColor: C.cardAlt, marginTop: 8, opacity: isDownloadingOfflineMap ? 0.68 : 1 }]}
                onPress={() => saveRouteOfflineMap(r)}
                disabled={isDownloadingOfflineMap || isDeletingOfflineMap}
                activeOpacity={0.8}
              >
                <Text style={[styles.bigBtnText, { color: offlineStatus === 'ready' ? C.positive : C.text }]}>
                  {routeOfflineButtonLabel(offlineStatus)}
                </Text>
              </TouchableOpacity>
              {offlineStatus === 'ready' || offlineStatus === 'failed' ? (
                <TouchableOpacity
                  style={[styles.bigBtn, { backgroundColor: C.cardAlt, marginTop: 8, opacity: isDeletingOfflineMap ? 0.68 : 1 }]}
                  onPress={() => removeRouteOfflineMap(r)}
                  disabled={isDeletingOfflineMap || isDownloadingOfflineMap}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.bigBtnText, { color: C.warning }]}>
                    {isDeletingOfflineMap ? 'Deleting Offline Map...' : routeOfflineDeleteButtonLabel(offlineStatus)}
                  </Text>
                </TouchableOpacity>
              ) : null}
              {r.offlineMap?.error ? (
                <Text style={[{ color: C.warning, fontSize: 12, marginTop: 6, lineHeight: 16 }]} numberOfLines={2}>
                  {r.offlineMap.error}
                </Text>
              ) : null}
              <TouchableOpacity
                style={[styles.bigBtn, { backgroundColor: C.cardAlt, marginTop: 8 }]}
                onPress={() => confirmDeleteRoute(r)}
                activeOpacity={0.8}
              >
                <Text style={[styles.bigBtnText, { color: C.critical }]}>Delete Saved Route</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.bigBtn, { backgroundColor: C.cardAlt, marginTop: 8 }]}
                onPress={() => router.push({ pathname: '/(tabs)/training/route-detail', params: { routeId: r.id } } as any)}
                activeOpacity={0.8}
              >
                <Text style={[styles.bigBtnText, { color: C.text }]}>View Details</Text>
              </TouchableOpacity>
            </View>
          )}
        </TouchableOpacity>
            );
          })}
    </ScrollView>
  );
}

// ─── GPS Tab ─────────────────────────────────────────────────────────────────
function GPSTab() {
  const C = useColors();
  const { units } = useSettingsStore();
  const imp = units === 'imperial';
  const {
    isActive,
    isPaused,
    startTime,
    distanceMiles,
    currentPaceSecPerMile,
    coordinates,
  } = useActiveRunStore();
  const routeAttachment = useRouteStore(s => s.routeAttachment);
  const attachedRoute = useRouteStore(s => s.routes.find(r => r.id === s.routeAttachment.routeId) ?? null);
  const plannedRoute=useMemo(()=>effectiveAttachedRoute(attachedRoute,routeAttachment),[attachedRoute,routeAttachment]);
  const liveRouteSnapshot=useActiveRunStore(s=>s.routeSnapshot);
  const selectedRoute=isActive?liveRouteSnapshot:plannedRoute;
  const geographicSections=useMemo(()=>selectedRoute?(selectedRoute.sections??legacyRouteSections(selectedRoute.segments,routeGeometryMeters(selectedRoute.points))):[],[selectedRoute]);
  const [permission, setPermission] = useState<TrackingPermissionState>({ foreground: 'unknown', background: 'unknown' });
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    getTrackingPermissionState()
      .then(setPermission)
      .catch(() => setPermission({ foreground: 'unknown', background: 'unknown' }));
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void getTrackingPermissionState().then(setPermission).catch(() => undefined);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      setElapsed(startTime ? Math.max(0, Math.floor((Date.now() - startTime) / 1000)) : 0);
    }, 1000);
    return () => clearInterval(id);
  }, [startTime]);

  async function requestLocation() {
    const result = await requestTrackingPermissionState();
    setPermission(result);
  }

  const liveCoords = coordinates.map(c => ({ latitude: c.lat, longitude: c.lng }));
  const routeCoords = selectedRoute ? routePointsToLatLng(selectedRoute.points) : [];
  const region = liveCoords.length ? routeRegion(liveCoords) : selectedRoute ? routeRegion(selectedRoute.points) : BEND_REGION;
  const dist = imp ? distanceMiles : distanceMiles * 1.609344;
  const pace = imp ? paceLabel(currentPaceSecPerMile) : paceLabel(currentPaceSecPerMile / 1.609344);
  const foregroundReady = permission.foreground === 'granted';
  const trackingReady = foregroundReady && permission.background === 'granted';
  const gpsStatus = isActive
    ? isPaused ? 'Paused' : 'GPS active'
    : trackingReady ? 'Tracking ready' : foregroundReady ? 'Background needed' : 'Location off';
  const gpsStatusColor = isActive || trackingReady ? C.positive : foregroundReady ? C.warning : C.textMuted;

  return (
    <ScrollView contentContainerStyle={styles.runScrollContent} showsVerticalScrollIndicator={false}>
      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border, padding: 0, overflow: 'hidden' }]}>
        <View style={[{ padding: 10, paddingHorizontal: 14 }, styles.cardHeaderRow]}>
          <Text style={[styles.subTitle, { color: C.text }]}>Live Map</Text>
          <Text style={[{ fontSize: 11, color: gpsStatusColor }]}>
            {gpsStatus}
          </Text>
        </View>
        <MapView
          style={styles.map}
          initialRegion={region}
          region={liveCoords.length > 0 ? region : undefined}
          customMapStyle={DARK_MAP_STYLE}
          showsUserLocation={foregroundReady}
          followsUserLocation={isActive}
          onMapReady={() => {
            if (permission.foreground === 'unknown') {
              getTrackingPermissionState()
                .then(setPermission)
                .catch(() => undefined);
            }
          }}
        >
          {routeCoords.length > 1 ? (
            <Polyline coordinates={routeCoords} strokeColor={C.textMuted} strokeWidth={3} />
          ) : null}
          {selectedRoute?.segments.map(segment => (
            <Marker
              key={segment.label}
              coordinate={segment.point}
              title={`Segment ${segment.label}`}
              description={`${segment.distanceMiles.toFixed(2)} mi from start`}
              pinColor={C.warning}
            />
          ))}
          {liveCoords.length > 1 ? (
            <Polyline coordinates={liveCoords} strokeColor={C.primary} strokeWidth={5} />
          ) : null}
          {routeCoords[0] ? <Marker coordinate={routeCoords[0]} title={selectedRoute?.name ?? 'Route start'} /> : null}
          {liveCoords.length > 0 ? <Marker coordinate={liveCoords[liveCoords.length - 1]} title="Current position" /> : null}
        </MapView>
        {!trackingReady ? (
          <View style={[styles.mapOverlay, { backgroundColor: C.card + 'E6' }]}>
            <Ionicons name="location-outline" size={32} color={C.primary} />
            <Text style={[{ fontSize: 13, fontWeight: '700', color: C.text, marginTop: 10 }]}>
              {foregroundReady ? 'Allow background location to keep recording' : 'Turn on location to track your run'}
            </Text>
            <Text style={[{ fontSize: 11, color: C.textMuted, textAlign: 'center', marginTop: 4, lineHeight: 16 }]}>
              StrideOS needs Always/background access so GPS continues when the screen locks.
            </Text>
            <TouchableOpacity style={[styles.mapOverlayBtn, { backgroundColor: C.primary }]} onPress={requestLocation} activeOpacity={0.8}>
              <Text style={[{ fontSize: 12, fontWeight: '800', color: C.onPrimary }]}>
                {foregroundReady ? 'Enable Background' : 'Enable Location'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
      <View style={styles.metricRow}>
        {[
          { label: 'DISTANCE', value: dist.toFixed(2), unit: imp ? 'mi' : 'km' },
          { label: 'PACE', value: pace, unit: imp ? '/mi' : '/km' },
          { label: 'TIME', value: fmt(elapsed), unit: '' },
        ].map(m => (
          <View key={m.label} style={[styles.metricCellWide, { backgroundColor: C.card, borderColor: C.border }]}>
            <Text style={[styles.metricLabel, { color: C.textDim }]}>{m.label}</Text>
            <Text style={[{ fontSize: 22, fontWeight: '800', color: C.text }]}>{m.value}</Text>
            {m.unit ? <Text style={[styles.metricUnit, { color: C.textMuted }]}>{m.unit}</Text> : null}
          </View>
        ))}
      </View>
      {selectedRoute ? (
        <View style={[styles.card, { backgroundColor: C.primaryDim, borderColor: C.primary }]}>
          <Text style={[styles.cardLabel, { color: C.primary }]}>SELECTED ROUTE</Text>
          <Text style={[styles.subTitle, { color: C.text, marginTop: 6 }]}>{selectedRoute.name}</Text>
          <Text style={[{ fontSize: 12, color: C.textMuted, marginTop: 4 }]}>
            {selectedRoute.distanceMiles.toFixed(1)} mi · +{selectedRoute.elevationGainFt} ft · {selectedRoute.estimatedMinutes} min
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────
export default function RunningScreen() {
  const C = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ tab?: string; scheduledSessionId?: string; raceId?: string; activityRunMode?: string; customRunId?: string }>();
  const [tab, setTab] = useState<RunTab>('plan');
  useFeatureTour('running', targetId => {
    if (targetId !== 'running.tabs' && targetId !== 'running.tab.active') setTab('active');
  });
  const isActive = useActiveRunStore(s => s.isActive);
  const isPaused = useActiveRunStore(s => s.isPaused);
  const isRunning = isActive || isPaused;

  const TABS: { key: RunTab; label: string }[] = [
    { key: 'plan',      label: 'Plan' },
    { key: 'active',    label: 'Active' },
    { key: 'hydration', label: 'Hydration' },
    { key: 'routes',    label: 'Routes' },
  ];

  // While a run is active/paused, hand the whole screen over to the tracking
  // UI: hide this screen's own header/sub-tab chrome and the app's bottom
  // tab bar so it behaves like a native full-screen run tracker.
  useFocusEffect(useCallback(() => {
    const parent = navigation.getParent();
    if (!parent) return;
    const tabBarStyle = {
      backgroundColor: C.bg,
      borderTopColor: C.border,
      borderTopWidth: 1,
      height: LAYOUT.tabBarHeight,
      paddingBottom: LAYOUT.tabBarPadBottom,
      paddingTop: LAYOUT.tabBarPadTop,
      paddingHorizontal: LAYOUT.tabBarPadHorizontal,
    };
    parent.setOptions({ tabBarStyle: isRunning ? { display: 'none' } : tabBarStyle });
    return () => parent.setOptions({ tabBarStyle });
  }, [C.bg, C.border, isRunning, navigation]));

  useEffect(() => {
    if (params.tab === 'active') setTab('active');
    if (params.tab === 'routes') setTab('routes');
    if (params.tab === 'hydration') setTab('hydration');
    if (params.tab === 'plan') setTab('plan');
  }, [params.tab, params.scheduledSessionId, params.activityRunMode, params.customRunId]);

  function returnToPlan(activityId?: string) {
    setTab('plan');
    if (activityId) router.push({ pathname: '/(tabs)/activity/[activityId]', params: { activityId, justSaved: 'new' } });
    if (params.scheduledSessionId || params.activityRunMode || params.customRunId) {
      router.setParams({ tab: 'plan', scheduledSessionId: undefined, activityRunMode: undefined, customRunId: undefined });
    }
  }

  if (isRunning) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ActiveTab onFinished={returnToPlan} fullScreen />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* Header */}
      <View style={[styles.screenHeader, { paddingTop: insets.top + 6, backgroundColor: C.bg }]}>
        <LegacyBackControl onBack={() => router.back()} />
        <View style={{ marginLeft: 10 }}>
          <Text style={[styles.headerLabel, { color: C.textDim }]}>RUNNING</Text>
          <Text style={[styles.headerTitle, { color: C.text }]}>Training Run</Text>
        </View>
      </View>

      {/* Sub-tab bar */}
      <FeatureTourTarget targetId="running.tabs" style={[styles.subTabBar, { backgroundColor: C.card, borderColor: C.border }]}>
        {TABS.map(t => (
          <FeatureTourTarget key={t.key} targetId={`running.tab.${t.key}`} onActivate={() => setTab(t.key)} style={{ flex: 1, minWidth: 0, minHeight: 44 }}>
          <TouchableOpacity
            style={[styles.subTab, tab === t.key && { backgroundColor: C.primaryDim }]}
            onPress={() => setTab(t.key)}
            activeOpacity={0.7}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.key }}
            accessibilityLabel={t.label}
          >
            <Text style={[styles.subTabText, { color: tab === t.key ? C.primary : C.textDim }]}>{t.label}</Text>
          </TouchableOpacity>
          </FeatureTourTarget>
        ))}
      </FeatureTourTarget>

      {/* Content */}
      <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: LAYOUT.tabBarPadBottom }}>
        {tab === 'plan'      && <PlanTab />}
        {tab === 'active'    && <ActiveTab onFinished={returnToPlan} onOpenRoutes={() => setTab('routes')} requestedSessionId={params.scheduledSessionId} requestedCustomRunId={params.customRunId} activityRunMode={params.activityRunMode} />}
        {tab === 'hydration' && <HydrationTab />}
        {tab === 'routes'    && <RoutesTab onStartRoute={() => setTab('active')} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '600',
    fontFamily: 'CormorantGaramond_700Bold',
  },
  subTabBar: {
    flexShrink: 0,
    minHeight: 54,
    flexDirection: 'row',
    marginHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    marginBottom: 16,
  },
  subTab: {
    minHeight: 44,
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTabText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  runScrollContent: {
    paddingBottom: LAYOUT.screenPadBottom,
  },
  activeRunRoot: {
    flex: 1,
    overflow: 'hidden',
  },
  savedRunAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  setupMap: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  setupControls: { paddingTop: 12, gap: 10 },
  setupSegment: { flexDirection: 'row', borderWidth: 1, borderRadius: 13, padding: 4, gap: 4 },
  setupSegmentButton: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 6, borderRadius: 10 },
  setupCurrentMode: { fontSize: 14, textAlign: 'center', paddingVertical: 4, fontWeight: '600' },
  runOptionsOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', backgroundColor: '#00000088' },
  runOptionsSheet: { borderWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '96%', overflow: 'hidden' },
  runOptionsHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth },
  runOptionsContent: { padding: 16, paddingBottom: 24, gap: 10 },
  activeIdleContent: {
    minHeight: '100%',
  },
  activeMapShellFill: {
    flex: 1,
  },
  activeMapShellIdle: {
    height: 260,
    minHeight: 220,
  },
  activeRunMapFill: {
    flex: 1,
    width: '100%',
  },
  mapToolStack: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
    gap: spacing.sm,
  },
  mapToolButton: {
    width: MAP_TOOL_SIZE,
    height: MAP_TOOL_SIZE,
    borderRadius: MAP_TOOL_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  runControlPanel: {
    marginTop: -radiusTokens.lg,
    borderTopLeftRadius: radiusTokens.xl,
    borderTopRightRadius: radiusTokens.xl,
    borderTopWidth: 1,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
  },
  runControlPanelFlow: {
    marginTop: 0,
  },
  runPrimaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: spacing.xl,
  },
  runPrimaryCell: { flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: '100%', alignItems: 'center' },
  runMetricLabel: {
    fontSize: 13,
    fontWeight: typographyTokens.weights.bold,
    marginTop: spacing.xs / 2,
  },
  runDivider: {
    height: 1,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  runSecondaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  voiceDisclosure: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: radiusTokens.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  voiceDisclosureText: {
    fontSize: 13,
    fontWeight: typographyTokens.weights.bold,
    marginTop: 3,
  },
  voicePanel: {
    borderWidth: 1,
    borderRadius: radiusTokens.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginTop: spacing.sm,
  },
  voiceRow: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  voiceLabel: {
    fontSize: 13,
    fontWeight: typographyTokens.weights.black,
  },
  voiceDetail: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  watchStatusPanel: {
    borderWidth: 1,
    borderRadius: radiusTokens.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  watchStatusLead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  watchStatusTitle: {
    fontSize: 12,
    fontWeight: typographyTokens.weights.black,
  },
  watchStatusText: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  watchStatusError: {
    fontSize: 11,
    lineHeight: 15,
    marginLeft: 25,
  },
  watchSyncButton: {
    minHeight: 32,
    borderWidth: 1,
    borderRadius: radiusTokens.sm,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  watchSyncText: {
    fontSize: 11,
    fontWeight: typographyTokens.weights.black,
  },
  runStatCell: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
  },
  runSecondaryValue: {
    fontSize: 20,
    fontWeight: typographyTokens.weights.black,
    fontVariant: typographyTokens.variants.tabular,
  },
  runSecondaryUnit: {
    fontSize: 13,
    fontWeight: typographyTokens.weights.bold,
  },
  runStatusChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  runStatusChip: {
    borderWidth: 1,
    borderRadius: radiusTokens.pill,
    paddingHorizontal: spacing.sm + spacing.xs / 2,
    paddingVertical: spacing.xs + 1,
  },
  runStatusChipText: {
    fontSize: typographyTokens.sizes.metricLabel,
    fontWeight: typographyTokens.weights.black,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs + 2,
    marginTop: spacing.md,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: radiusTokens.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 2,
  },
  modeChipText: {
    fontSize: typographyTokens.sizes.metricLabel,
    fontWeight: typographyTokens.weights.black,
  },
  modeDesc: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.xs + 2,
  },
  goalConfigRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radiusTokens.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginTop: spacing.sm,
  },
  goalConfigLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  goalConfigValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  workoutDetailCard: {
    borderWidth: 1,
    borderRadius: radiusTokens.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  workoutDetailText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  inlineCompletionButton: {
    alignSelf: 'stretch',
    minHeight: 42,
    borderRadius: radiusTokens.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
  },
  inlineCompletionText: {
    fontSize: 13,
    fontWeight: '900',
  },
  inlineDetailButton: {
    alignSelf: 'stretch',
    minHeight: 44,
    borderRadius: radiusTokens.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    flexDirection: 'row',
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  inlineDetailText: {
    fontSize: 13,
    fontWeight: '900',
  },
  goalPanel: {
    borderWidth: 1,
    borderRadius: radiusTokens.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginTop: spacing.md,
    gap: 6,
  },
  goalPanelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  goalPanelPct: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  goalProgressTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  goalProgressFill: {
    height: '100%',
    borderRadius: 3,
  },
  goalPanelLine: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 19,
  },
  pauseCircle: {
    width: RUN_PRIMARY_CONTROL_SIZE,
    height: RUN_PRIMARY_CONTROL_SIZE,
    borderRadius: RUN_PRIMARY_CONTROL_SIZE / 2,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  startRunPill: {
    height: 48,
    borderRadius: radiusTokens.md,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  activeMetaRow: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  activeMetaText: {
    fontSize: typographyTokens.sizes.metricLabel,
    lineHeight: Math.round(typographyTokens.sizes.metricLabel * typographyTokens.lineHeights.body),
  },
  relocatedRoutePanel: {
    borderWidth: 1,
    borderRadius: radiusTokens.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  pausedStateLabel: {
    fontSize: typographyTokens.sizes.metricLabel,
    fontWeight: typographyTokens.weights.black,
    letterSpacing: 0.8,
    marginBottom: spacing.xs,
  },
  resumePill: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radiusTokens.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  resumePillText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: typographyTokens.sizes.rowLabel,
    fontWeight: typographyTokens.weights.black,
  },
  stopRunPill: {
    minHeight: 48,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: radiusTokens.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  stopRunPillText: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: typographyTokens.sizes.rowLabel,
    fontWeight: typographyTokens.weights.black,
    color: '#FFFFFF',
  },
  mapOverlayTitle: {
    fontSize: typographyTokens.sizes.helper,
    fontWeight: typographyTokens.weights.bold,
    marginTop: spacing.sm,
  },
  mapOverlayCopy: {
    fontSize: typographyTokens.sizes.metricLabel,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: Math.round(typographyTokens.sizes.metricLabel * typographyTokens.lineHeights.body),
  },
  mapOverlayButtonText: {
    fontSize: typographyTokens.sizes.caption,
    fontWeight: typographyTokens.weights.black,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  subTitle: {
    fontSize: 18,
    fontWeight: '600',
  },
  paceBox: {
    borderRadius: 10,
    padding: 12,
  },
  dayRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  dayCol: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 8,
  },
  dayLabel: {
    fontSize: 9,
    fontWeight: '700',
    marginBottom: 3,
  },
  dayName: {
    fontWeight: '600',
    marginBottom: 3,
  },
  dayZoneBadge: {
    paddingHorizontal: 3,
    paddingVertical: 1,
    borderRadius: 4,
    marginBottom: 3,
  },
  zoneRow: {
    borderRadius: 10,
    padding: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timerDisplay: {
    fontSize: 64,
    fontWeight: '800',
    lineHeight: 72,
    marginBottom: 14,
    fontVariant: ['tabular-nums'],
  },
  metricRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
    width: '100%',
  },
  metricCell: {
    flex: 1,
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
  },
  metricCellWide: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    padding: 14,
    alignItems: 'center',
  },
  hrCell: {
    flex: 2,
    borderRadius: 10,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metricLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  metricVal: {
    fontSize: 18,
    fontWeight: '800',
  },
  metricUnit: {
    fontSize: 9,
  },
  fuelGrid: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  fuelCell: {
    flex: 1,
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
    minHeight: 82,
    justifyContent: 'center',
  },
  fuelValue: {
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 3,
  },
  routeProgressCard: {
    width: '100%',
    borderRadius: 12,
    padding: 10,
    marginBottom: 12,
  },
  routeProgressTitle: {
    fontSize: 13,
    fontWeight: '800',
    marginTop: 2,
  },
  bigBtn: {
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  bigBtnText: {
    fontSize: 16,
    fontWeight: '700',
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  halfBtn: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockWidget: {
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  lockLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: 'rgba(255,255,255,0.45)',
    textAlign: 'center',
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  lockRow: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 10,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  lockStat: {
    alignItems: 'center',
  },
  lockStatLabel: {
    fontSize: 9,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.6)',
    letterSpacing: 0.5,
  },
  lockStatVal: {
    fontSize: 24,
    fontWeight: '800',
    color: '#fff',
    lineHeight: 28,
  },
  lockStatUnit: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.5)',
  },
  lockDivider: {
    width: 1,
    height: 38,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  lockCaption: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.35)',
    textAlign: 'center',
    marginTop: 8,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    paddingHorizontal: 10,
    fontSize: 13,
    fontFamily: 'System',
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  elevationProfile: {
    height: 60,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    overflow: 'hidden',
  },
  elevationBar: {
    flex: 1,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  elevationPlaceholder: {
    height: 60,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
  travelModePill: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 7,
    alignItems: 'center',
  },
  futureActionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    marginTop: 10,
    paddingTop: 10,
  },
  pointMenuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  pointMenuSheet: {
    borderWidth: 1,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 18,
  },
  pointMenuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: 12,
  },
  map: {
    height: 240,
    width: '100%',
  },
  routePreviewMap: {
    height: 170,
    borderRadius: 12,
    marginBottom: 10,
    overflow: 'hidden',
  },
  builderMap: {
    height: 260,
    width: '100%',
  },
  builderToolbar: {
    flexDirection: 'row',
    gap: 5,
    padding: 6,
  },
  builderModeBtn: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  builderIconBtn: {
    width: 36,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  builderModeTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
  intervalPanel: {
    borderRadius: 10,
    padding: 10,
    gap: 6,
    marginBottom: 10,
  },
  intervalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  mapOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: 68,
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  mapOverlayBtn: {
    marginTop: 12,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  routeChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  routeChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
});
