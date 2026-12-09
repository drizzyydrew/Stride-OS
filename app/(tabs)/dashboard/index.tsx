import DisclosureBody from '../../../src/components/ui/DisclosureBody';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useProAccess } from '../../../src/hooks/useProAccess';
import ProAccessNotice from '../../../src/components/subscription/ProAccessNotice';
import FeatureTourScrollView from '../../../src/components/featureTour/FeatureTourScrollView';
import Modal from '../../../src/components/ui/RecoverableModal';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, ActivityIndicator, Image, Linking, StyleSheet, Text, TouchableOpacity, View, type DimensionValue, type ScrollView } from 'react-native';
import { usePageSafeAreaInsets as useSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { useColors } from '../../../src/theme/useColors';
import { useWeather } from '../../../src/hooks/useWeather';
import { formatTemp } from '../../../src/lib/weather';
import { useOnboardingStore } from '../../../src/store/onboardingStore';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { useReadinessStore } from '../../../src/store/readinessStore';
import { useActivityStore } from '../../../src/store/activityStore';
import { useAchievementEvidence } from '../../../src/hooks/useAchievementEvidence';
import TrainingProgressCard from '../../../src/components/today/TrainingProgressCard';
import { calendarOffset, trainingDay, trainingPointsSummary } from '../../../src/utils/trainingRewards';
import { formatReadinessAnswer } from '../../../src/utils/readinessCheckInAnswers';
import { scheduledWeekProgress } from '../../../src/utils/calendarPresentation';
import { useTrainingPlanStore } from '../../../src/store/trainingPlanStore';
import TodayWeekProgress from '../../../src/components/today/TodayWeekProgress';
import TodayCheckInRow from '../../../src/components/today/TodayCheckInRow';
import ReadinessCheckInCard from '../../../src/components/today/ReadinessCheckInCard';
import { useLiveWorkoutShortcut, useTodayScrollToTop } from '../../../src/components/layout/NavigationEscape';
import GoalLifecycleCard from '../../../src/components/goals/GoalLifecycleCard';
import { StreakBadge, StreakProgress, buildCurrentStreakSummary } from '../../../src/achievements/streaks';
import FeatureTourTarget from '../../../src/components/featureTour/FeatureTourTarget';
import { useFeatureTour } from '../../../src/components/featureTour/FeatureTourProvider';
import ForecastOverview from '../../../src/components/performance/ForecastOverview';
import { LAYOUT } from '../../../src/constants/layout';
import { usePlanTimeline } from '../../../src/hooks/usePlanTimeline';
import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { experienceModeAllows, useExperienceMode } from '../../../src/hooks/useExperienceMode';
import type { ScheduledSession } from '../../../src/utils/scheduledSessions';
import { displayLabel } from '../../../src/utils/displayLabels';
import { getTodayTraining, scheduledWorkoutSetup, scheduledWorkoutSummary } from '../../../src/utils/todayTraining';
import { TodaySessionRow, TrainingBrief, TrainingBriefAction, TrainingBriefLink, trainingIcon } from '../../../src/components/today/training-brief';
import { useScheduledSessionSelectionStore } from '../../../src/store/scheduledSessionSelectionStore';
import { parseYMD } from '../../../src/utils/calendarEngine';
import { spacingTokens, typographyTokens } from '../../../src/theme/tokens';
import { US_AQI_BANDS, aqiVoiceOverLabel, getAqiScalePosition } from '../../../src/utils/aqi';
import { useForecastOverview } from '../../../src/hooks/useForecastOverview';

function lastUpdatedLabel(fetchedAt: number | null): string | null {
  if (fetchedAt === null) return null;
  const mins = Math.max(0, Math.round((Date.now() - fetchedAt) / 60000));
  if (mins < 1) return 'Updated just now';
  if (mins < 60) return `Updated ${mins}m ago`;
  return `Updated ${Math.round(mins / 60)}h ago`;
}

const SLEEP_QUALITY_LABELS: Record<number, string> = {
  1: 'Very poor',
  2: 'Poor',
  3: 'Fair',
  4: 'Good',
  5: 'Excellent',
};

const BODY_LABELS: Record<number, string> = {
  1: 'Very fatigued',
  2: 'Heavy or sore',
  3: 'A little stiff',
  4: 'Good',
  5: 'Fresh',
};

const ENERGY_LABELS: Record<number, string> = {
  1: 'Very low',
  2: 'Low',
  3: 'Normal',
  4: 'Good',
  5: 'High',
};

const STRESS_LABELS: Record<number, string> = {
  1: 'Very high',
  2: 'High',
  3: 'Moderate',
  4: 'Low',
  5: 'Very low',
};

function readinessChoiceLabel(labels: Record<number, string>, value: unknown): string {
  return typeof value === 'number' && labels[Math.round(value)] ? labels[Math.round(value)] : 'Not recorded';
}

function recentTrainingLabel(value: number): string {
  if (value >= 80) return 'Light';
  if (value >= 60) return 'Manageable';
  if (value >= 40) return 'Demanding';
  return 'High';
}

// Live local weather card. Every displayed value is real fetched weather —
// on failure it shows the honest failure state (plus the last real reading
// flagged with its age) rather than substituting placeholder numbers.
function WeatherCard() {
  const C = useColors();
  const units = useSettingsStore(s => s.units);
  const { weather, status, loading, refreshing, isStale, fetchedAt, refresh } = useWeather();
  const [infoOpen, setInfoOpen] = useState(false);
  const aqiPositionPct: DimensionValue = weather?.aqi ? `${Math.round(getAqiScalePosition(weather.aqi.value) * 100)}%` : '0%';

  const statusLine =
    status === 'permission_denied'   ? 'Location access is off — StrideOS can’t read your local weather.'
    : status === 'location_unavailable' ? 'Couldn’t determine your location.'
    : status === 'service_unavailable'  ? 'Weather service unreachable.'
    : null;

  return (
    <View
      style={[styles.weatherCard, { backgroundColor: C.card, borderColor: C.border }]}
      accessibilityLabel="Weather and air quality summary"
    >
      <View style={styles.weatherTopRow}>
        <View style={styles.weatherMain}>
          <Ionicons
            name={(weather?.icon ?? 'cloud-outline') as keyof typeof Ionicons.glyphMap}
            size={22}
            color={C.primary}
          />
          <View style={styles.weatherCopy}>
            {loading ? (
              <>
                <Text style={[styles.weatherTemp, { color: C.text }]}>Fetching local weather…</Text>
                <Text style={[styles.weatherSub, { color: C.textMuted }]}>Using your current location</Text>
              </>
            ) : weather ? (
              <>
                <Text style={[styles.weatherTemp, { color: C.text }]}>
                  {formatTemp(weather.tempF, units)} · {weather.conditionLabel}
                </Text>
                <Text style={[styles.weatherSub, { color: C.textMuted }]}>
                  Humidity {weather.humidity}% · {weather.runAdvice}
                </Text>
                <Text
                  style={[styles.weatherSub, { color: weather.aqi ? C.textMuted : C.warning }]}
                  accessibilityLabel={weather.aqi ? aqiVoiceOverLabel(weather.aqi.value) : 'AQI unavailable'}
                >
                  {weather.aqi ? `AQI ${weather.aqi.value} · ${weather.aqi.category}` : 'AQI unavailable'}
                </Text>
                <Text style={[styles.weatherSub, { color: isStale ? C.warning : C.textDim }]}>
                  {[weather.placeName, lastUpdatedLabel(fetchedAt), isStale ? 'Pull latest' : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {statusLine ? (
                  <Text style={[styles.weatherSub, { color: C.warning }]}>{statusLine}</Text>
                ) : null}
              </>
            ) : (
              <>
                <Text style={[styles.weatherTemp, { color: C.text }]}>Local weather unavailable</Text>
                <Text style={[styles.weatherSub, { color: C.textMuted }]}>{statusLine ?? 'Try again shortly.'}</Text>
              </>
            )}
          </View>
        </View>
        <TouchableOpacity
          onPress={(event) => {
            event.stopPropagation();
            refresh();
          }}
          disabled={refreshing}
          style={[styles.weatherAction, { backgroundColor: C.cardAlt, borderColor: C.border }]}
          accessibilityLabel="Refresh weather"
          accessibilityRole="button"
        >
          {refreshing && !loading ? (
            <ActivityIndicator size="small" color={C.textMuted} />
          ) : (
            <Ionicons name="refresh-outline" size={19} color={C.textMuted} />
          )}
        </TouchableOpacity>
      </View>
      <TouchableOpacity
        onPress={(event) => {
          event.stopPropagation();
          setInfoOpen(true);
        }}
        style={styles.weatherInfoRow}
        accessibilityLabel="Weather and AQI information"
        accessibilityRole="button"
      >
        <Ionicons name="information-circle-outline" size={17} color={C.textMuted} />
        <Text style={[styles.weatherInfoText, { color: C.textMuted }]}>Weather and AQI details</Text>
      </TouchableOpacity>
      {status === 'permission_denied' ? (
        <TouchableOpacity
          onPress={() => { void Linking.openSettings(); }}
          style={{ marginTop: 8, alignSelf: 'flex-start' }}
          hitSlop={8}
        >
          <Text style={[styles.localLabel, { color: C.primary }]}>OPEN SETTINGS</Text>
        </TouchableOpacity>
      ) : null}
      <Modal visible={infoOpen} transparent animationType="slide" onRequestClose={() => setInfoOpen(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setInfoOpen(false)} accessible={false}>
          <Pressable style={[styles.infoSheet, { backgroundColor: C.card, borderColor: C.border }]} onPress={event => event.stopPropagation()} accessible={false}>
            <Text style={[styles.infoTitle, { color: C.text }]}>Weather and AQI</Text>
            <Text style={[styles.infoCopy, { color: C.textMuted }]}>
              AQI is the U.S. Air Quality Index. It summarizes outdoor air pollution on a 0–500 scale; higher values generally mean more reason to reduce exposure or intensity.
            </Text>
            {weather?.aqi ? (
              <View style={styles.aqiScaleBlock} accessibilityLabel={aqiVoiceOverLabel(weather.aqi.value)}>
                <View style={styles.aqiScaleTrack}>
                  {US_AQI_BANDS.map(band => (
                    <View
                      key={band.category}
                      style={[styles.aqiScaleSegment, { backgroundColor: band.color }]}
                      accessibilityLabel={`${band.category}, AQI ${band.min} to ${band.max}`}
                    />
                  ))}
                  <View style={[styles.aqiMarker, { left: aqiPositionPct, backgroundColor: C.text }]} />
                </View>
                <Text style={[styles.infoCopy, { color: C.text }]}>
                  Current AQI {weather.aqi.value}: {weather.aqi.category}
                </Text>
                <Text style={[styles.infoCopy, { color: C.textMuted }]}>{weather.aqi.guidance}</Text>
                <View style={styles.aqiBandList}>
                  {US_AQI_BANDS.map(band => (
                    <View key={band.category} style={styles.aqiBandRow}>
                      <View style={[styles.aqiDot, { backgroundColor: band.color }]} />
                      <Text style={[styles.aqiBandText, { color: C.textMuted }]}>
                        {band.min}–{band.max}: {band.category}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : (
              <Text style={[styles.infoCopy, { color: C.warning }]}>AQI unavailable</Text>
            )}
            <Text style={[styles.infoCopy, { color: C.textMuted }]}>
              Temperature affects heat and cold stress. In warmer conditions, easy efforts may feel harder and hydration needs may increase. In cold conditions, warm up gradually and dress in layers.
            </Text>
            <Text style={[styles.infoCopy, { color: C.textMuted }]}>
              Humidity can reduce cooling and raise perceived effort. Adjust intensity when easy training no longer feels conversational.
            </Text>
            <Text style={[styles.infoCopy, { color: C.textMuted }]}>
              Sensitive individuals may need to modify exposure earlier than others. Consider local alerts, symptoms, medication or clinician guidance, and whether indoor training is the more conservative option.
            </Text>
            <View style={[styles.attributionBox, { borderTopColor: C.border }]}>
              <Text style={[styles.attributionText, { color: C.textDim }]}>
                Weather data provided by {weather?.weatherProvider?.name ?? 'the configured weather provider'}.
              </Text>
              <Text style={[styles.attributionText, { color: C.textDim }]}>
                Air-quality data provided by {weather?.aqiProvider?.name ?? 'the configured AQI provider when available'}.
              </Text>
              <Text style={[styles.attributionText, { color: C.textDim }]}>
                {fetchedAt ? `Updated at ${new Date(fetchedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'Updated time unavailable.'}
              </Text>
            </View>
            <TouchableOpacity style={[styles.infoClose, { backgroundColor: C.primary }]} onPress={() => setInfoOpen(false)}>
              <Text style={[styles.infoCloseText, { color: C.onPrimary }]}>Done</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function getDayLabel(): string {
  const now = new Date();
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const monthDay = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });

  return `${weekday} · ${monthDay}`;
}

export default function TodayScreen() {
  const forecastAccess = useProAccess('forecasts');
  const photoUri = useOnboardingStore(state => state.data.profilePhotoUri);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  useTodayScrollToTop(scrollRef);
  const C = useColors();
  const liveWorkout = useLiveWorkoutShortcut('/dashboard');
  const { activeTargetId: tourTarget } = useFeatureTour('today');
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const todayReadiness = useReadinessStore(s => s.todayReadiness);
  const restDays = useReadinessStore(s => s.restDays);
  const pointCheckIns = useReadinessStore(s => s.pointCheckIns);
  const acknowledgeRestDay = useReadinessStore(s => s.acknowledgeRestDay);
  const goalBlockId = useTrainingPlanStore(s => s.goalBlockId);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  const goalEndDate = useTrainingPlanStore(s => s.goalEndDate ?? s.goalIntent?.eventDate ??
    s.races.find(race => race.id === s.goalRaceId)?.date);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const { checkIn } = useLocalSearchParams<{ checkIn?: string }>();
  useEffect(() => {
    if (checkIn !== '1') return;
    setCheckInOpen(true);
    router.setParams({ checkIn: undefined });
  }, [checkIn, router]);
  const [whyOpen, setWhyOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [outlookOpen, setOutlookOpen] = useState(false);
  const [outlookRationaleOpen, setOutlookRationaleOpen] = useState(false);
  const [outlookHistoryOpen, setOutlookHistoryOpen] = useState(false);
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const [openOptionSection, setOpenOptionSection] = useState<'today' | 'plan' | 'help' | null>(null);
  const experienceMode = useExperienceMode();
  const weekPlan = useWeekPlan();
  const timeline = usePlanTimeline();
  const scheduled = useScheduledSessions(weekPlan);
  const activities = useActivityStore(s => s.activities);
  const { awarded, activities: achievementHistory } = useAchievementEvidence();
  const beforeStart = weekPlan.metadata.currentWeek === 0;
  const openTraining = weekPlan.metadata.trainingMode === 'open';
  const startsOn = weekPlan.metadata.startsOn;
  const planStartLabel = startsOn
    ? parseYMD(startsOn).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })
    : null;
  const removedFromToday = useScheduledSessionSelectionStore(state => state.removedFromToday);
  const selectedTodaySessionId = useScheduledSessionSelectionStore(state => state.selectedByDate[scheduled.todayYMD]);
  const todayTraining = getTodayTraining(scheduled.activeTodaySessions, removedFromToday, scheduled.todayYMD, selectedTodaySessionId);
  const primarySession = todayTraining.next;
  const primarySetup = primarySession ? scheduledWorkoutSetup(primarySession) : null;
  const dayEntries = todayTraining.sessions.filter(session =>
    liveWorkout || session.scheduledSessionId !== primarySession?.scheduledSessionId,
  );

  const localDate = trainingDay(now).date;
  const restEligible = (openTraining || !beforeStart) && !liveWorkout && (openTraining
    ? !activities.some(item => item.trainingReward?.date === localDate && item.trainingReward.reason !== 'too_short')
    : scheduled.todaySessions.length === 0);
  const restCompleted = restDays.some(day => day.date === localDate);
  const points = useMemo(() => trainingPointsSummary(achievementHistory, restDays, awarded.map(item => item.id),
    now, pointCheckIns), [achievementHistory, restDays, awarded, now, pointCheckIns]);
  const planProgress = scheduledWeekProgress(scheduled.weekSessions, localDate);
  const weekComplete = planProgress.planned > 0 && planProgress.completed >= planProgress.planned;
  const weekStartDate = weekPlan.weekStartDate.getTime();
  const completedThisWeek = useMemo(() => activities.filter(item => item.status === 'completed'
    && item.startTime >= weekStartDate && trainingDay(item.startTime).date <= localDate),
  [activities, weekStartDate, localDate]);
  const weeklyRecap = {
    runs: completedThisWeek.filter(item => item.activityType === 'running').length,
    lifts: completedThisWeek.filter(item => item.activityType === 'strength').length,
    rest: restDays.filter(day => day.date >= trainingDay(weekStartDate).date && day.date <= localDate).length,
  };
  const remainingDays = goalEndDate ? (Date.parse(goalEndDate) - Date.parse(localDate)) / 86_400_000 : -1;
  const daysToGoal = remainingDays >= 0 ? remainingDays : null;
  const goalWeeks = useMemo(() => {
    const weeks = timeline.macroPlan?.weeks.filter(week => goalEndDate && week.startDate <= goalEndDate) ?? [];
    if (openTraining || weeks.length < 2 || !goalEndDate || !goalBlockId) return null;
    const loggedDates = activities.filter(item => item.associatedTrainingBlockId === goalBlockId && item.scheduledSessionId
      && item.status === 'completed')
      .map(item => trainingDay(item.startTime).date)
      .filter(date => date <= localDate && date <= goalEndDate);
    const logged = weeks.filter(week => {
      const nextWeek = calendarOffset(week.startDate, 7);
      return loggedDates.some(date => date >= week.startDate && date < nextWeek);
    }).length;
    return { logged, planned: weeks.length };
  }, [activities, timeline.macroPlan, goalEndDate, localDate, goalBlockId, openTraining]);
  const currentStreak = useMemo(() => buildCurrentStreakSummary(points.streak), [points.streak]);
  const hasCheckedInToday = todayReadiness?.date === localDate;
  const readiness = hasCheckedInToday ? todayReadiness!.score : null;
  const recommendation = hasCheckedInToday ? todayReadiness!.details : null;
  const showBalancedDetails = experienceModeAllows(experienceMode, 'balanced') || tourTarget === 'today.forecast';
  const showDataRichDetails = experienceModeAllows(experienceMode, 'data_rich');
  const { outlook: trainingOutlook, reports } = useForecastOverview(weekPlan.metadata, timeline, now);

  function openTrainingEntry(session: ScheduledSession) {
    if (session.completedActivityId) {
      router.push({ pathname: '/(tabs)/activity/[activityId]', params: { activityId: session.completedActivityId } });
    } else {
      router.push({ pathname: '/(tabs)/training/workout-detail', params: { scheduledSessionId: session.scheduledSessionId } });
    }
  }

  const optionSections = [
    {
      key: 'today' as const,
      title: 'Adjust Today',
      subtitle: "Change only today's workout or schedule.",
      icon: 'options-outline' as const,
      items: [
        { label: "Shorten today's session", action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', preferredAction: 'reduced', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Reduce intensity', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'health', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: "Move today's workout", action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', preferredAction: 'moved', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Replace with an equivalent session', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', preferredAction: 'reduced', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Switch outdoor to treadmill', action: () => router.push('/(tabs)/training' as never) },
        { label: 'Skip today', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'missed', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Report limited time', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', reason: 'limited_time', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Report fatigue', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'health', reason: 'fatigue', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Report soreness', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'health', reason: 'soreness', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Report pain or symptoms', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'health', reason: 'pain_or_symptoms', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Report illness', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'health', reason: 'illness', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
        { label: 'Report travel or schedule conflict', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', reason: 'schedule_or_travel', scheduledSessionId: primarySession?.scheduledSessionId } } as never) },
      ],
    },
    {
      key: 'plan' as const,
      title: 'Adjust the Plan',
      subtitle: 'Update future training days, goals, or program structure.',
      icon: 'calendar-outline' as const,
      items: [
        { label: 'Change training days', action: () => router.push('/(tabs)/profile/availability' as never) },
        { label: 'Change long-run day', action: () => router.push('/(tabs)/profile/availability' as never) },
        { label: 'Add or remove strength days', action: () => router.push('/(tabs)/settings' as never) },
        { label: 'Update race or goal date', action: () => router.push('/(tabs)/settings' as never) },
        { label: 'Change goal', action: () => router.push('/(tabs)/activity/plans' as never) },
        { label: 'Pause plan', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', reason: 'pause_plan' } } as never) },
        { label: 'Return after time off', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', reason: 'return_after_time_off' } } as never) },
        { label: 'Rebuild the upcoming week', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', preferredAction: 'rebuilt' } } as never) },
        { label: 'Rebuild the current block', action: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week', preferredAction: 'rebuilt_block' } } as never) },
      ],
    },
    {
      key: 'help' as const,
      title: 'Get Help',
      subtitle: 'Ask why something changed or get guidance.',
      icon: 'help-circle-outline' as const,
      items: [
        { label: 'Ask AI Coach', action: () => router.push({ pathname: '/(tabs)/coach', params: { ask: "Help me adapt today's workout." } } as never) },
        { label: 'Why is this workout scheduled?', action: () => router.push({ pathname: '/(tabs)/coach', params: { ask: 'Why is this workout scheduled today?' } } as never) },
        { label: 'Why did my plan change?', action: () => router.push({ pathname: '/(tabs)/coach', params: { ask: 'Why did my plan change?' } } as never) },
        { label: 'What should I do after a missed workout?', action: () => router.push({ pathname: '/(tabs)/coach', params: { ask: 'What should I do after a missed workout?' } } as never) },
        { label: 'Explain readiness', action: () => router.push({ pathname: '/(tabs)/coach', params: { ask: 'Explain my readiness.' } } as never) },
        { label: 'Explain Training Outlook', action: () => router.push({ pathname: '/(tabs)/coach', params: { ask: 'Explain my Training Outlook.' } } as never) },
        { label: 'Explain Performance Forecast', action: () => router.push({ pathname: '/(tabs)/coach', params: { ask: 'Explain my Performance Forecast.' } } as never) },
        { label: 'Technical help', action: () => router.push('/(tabs)/settings' as never) },
      ],
    },
  ];

  return (
    <View style={[styles.screen, { backgroundColor: C.bg }]}>
      <View style={[styles.headerRow, styles.fixedHeader, { paddingTop: insets.top + spacingTokens.space3 }]}>
        <View style={styles.headerCopy}>
          <Text accessibilityRole="header" style={[styles.headerTitle, { color: C.text }]}>Today</Text>
          <Text style={[styles.headerDate, { color: C.textMuted }]}>{getDayLabel()}</Text>
        </View>
        <TouchableOpacity
          style={[styles.avatarBtn, { backgroundColor: C.card, borderColor: C.border }]}
          onPress={() => router.push('/(tabs)/profile')}
          accessibilityRole="button"
          accessibilityLabel={forecastAccess.status === 'active' ? 'Open profile, Pro member' : 'Open profile'}
        >
          {photoUri ? <Image source={{ uri: photoUri }} style={{ width: '100%', height: '100%', borderRadius: 12 }} accessible={false} />
            : <Ionicons name="person-outline" size={19} color={C.textSecondary} accessible={false} />}
          {forecastAccess.status === 'active' ? <View style={{ position: 'absolute', right: -5, bottom: -5, borderRadius: 10, padding: 3, backgroundColor: C.bg }}>
            <Ionicons name="star" size={12} color={C.primary} accessible={false} />
          </View> : null}
        </TouchableOpacity>
      </View>

      <FeatureTourScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
      <TodayWeekProgress completed={planProgress.completed} planned={planProgress.planned} />
      <FeatureTourTarget targetId="today.workout" style={styles.trainingSection}>
        {liveWorkout ? (
          <TrainingBrief label="In progress" title={liveWorkout.name} icon="time-outline">
            <TrainingBriefAction label="Resume workout" onPress={liveWorkout.open} icon="return-up-back-outline" />
          </TrainingBrief>
        ) : openTraining ? (
          <TrainingBrief label="Workout tracking" title="Open training" icon="fitness-outline"
            meta="Start or log a workout on your own schedule.">
            <TrainingBriefAction label="Start an activity" onPress={() => router.push('/(tabs)/activity/start')} />
            <View style={[styles.briefLinks, { borderTopColor: C.separator }]}>
              <TrainingBriefLink label="Open strength training" onPress={() => router.push('/(tabs)/strength')} />
              <TrainingBriefLink label="Log a completed workout" onPress={() => router.push('/(tabs)/activity/manual')} />
            </View>
          </TrainingBrief>
        ) : beforeStart ? (
          <TrainingBrief label="Training plan" title={planStartLabel ? 'Your plan starts soon' : 'Your plan needs a start date'}
            meta={planStartLabel ?? undefined} icon="calendar-outline">
            {planStartLabel ? (
              <TrainingBriefAction label="Open calendar" onPress={() => router.push('/(tabs)/calendar')} />
            ) : (
              <TrainingBriefAction label="Open training settings" onPress={() => router.push('/(tabs)/settings')} />
            )}
          </TrainingBrief>
        ) : primarySession ? (
          <TrainingBrief
            label={[todayTraining.remaining > 1 ? 'Next workout' : "Today's workout", displayLabel(primarySession.activityType)].join(' · ')}
            title={primarySession.title}
            meta={scheduledWorkoutSummary(primarySession)}
            note={primarySession.adaptationReason}
            icon={trainingIcon(primarySession.activityType)}
          >
            <TrainingBriefAction label={primarySetup ? 'Open workout setup' : 'Review workout'}
              onPress={() => primarySetup ? router.push(primarySetup) : openTrainingEntry(primarySession)} />
          </TrainingBrief>
        ) : (
          <TrainingBrief label="Training plan"
            title={restEligible ? 'Rest day' : weekComplete ? 'Weekly goal reached' : dayEntries.length ? 'No workouts remaining' : 'No workout scheduled'}
            meta={weekComplete && !restEligible ? 'All scheduled workouts for this week are complete.' : undefined}
            icon={dayEntries.length ? 'list-outline' : 'calendar-outline'}>
            {restEligible && !restCompleted ? (
              <TrainingBriefAction label="Mark rest day complete" icon="checkmark-circle-outline" onPress={() => {
                if (trainingDay().date === localDate) acknowledgeRestDay();
              }} />
            ) : restEligible ? (
              <Animated.View entering={FadeInDown.duration(175).reduceMotion(ReduceMotion.System)}>
                <Text accessibilityLiveRegion="polite" style={{ color: C.positive }}>Rest day completed</Text>
              </Animated.View>
            ) : (
              <TrainingBriefAction label="Open calendar" onPress={() => router.push('/(tabs)/calendar')} />
            )}

          </TrainingBrief>
        )}
      </FeatureTourTarget>

      <FeatureTourTarget targetId="today.readiness">
        <TodayCheckInRow saved={hasCheckedInToday} onOpen={() => setCheckInOpen(true)} />
      </FeatureTourTarget>

      {checkInOpen && <ReadinessCheckInCard
        initialValues={hasCheckedInToday ? todayReadiness! : undefined}
        onSaved={() => {
          if (restEligible && trainingDay().date === localDate) acknowledgeRestDay();
        }}
        onClose={() => setCheckInOpen(false)}
      />}

      {dayEntries.length > 0 ? (
        <View style={styles.daySchedule}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: C.text }]}>
            {primarySession && !liveWorkout ? 'Also today' : "Today's schedule"}
          </Text>
          {dayEntries.map(session => (
            <TodaySessionRow key={session.scheduledSessionId} session={session} onPress={() => openTrainingEntry(session)} />
          ))}
        </View>
      ) : null}

      {!liveWorkout && <TrainingProgressCard
        workoutsThisWeek={completedThisWeek.length} showLoggedCount={planProgress.planned === 0} recap={weeklyRecap}
        daysToGoal={daysToGoal} goalWeeks={goalWeeks} guidance={recommendation?.label}
        buildingBaseline={trainingOutlook.confidence === 'limited'} higherLoad={points.recoveryAdjustment < 0}
        restAction={openTraining && restEligible && !restCompleted ? () => {
          if (trainingDay().date === localDate) acknowledgeRestDay();
        } : undefined}
        restCompleted={openTraining && restCompleted}
      />}

      {!beforeStart && !liveWorkout ? (
        <View style={styles.trainingOptions}>
        <TouchableOpacity
          onPress={() => setMoreOptionsOpen(open => !open)}
          style={[styles.moreOptionsButton, { borderColor: C.border, backgroundColor: C.cardAlt }]}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={moreOptionsOpen ? 'Hide more workout options' : 'Show more workout options'}
          accessibilityHint="Opens workout adjustment and help choices"
          accessibilityState={{ expanded: moreOptionsOpen }}
        >
          <Ionicons name="ellipsis-horizontal-circle-outline" size={18} color={C.primary} />
          <Text style={[styles.moreOptionsText, { color: C.text }]}>More Options</Text>
          <Ionicons name={moreOptionsOpen ? 'chevron-up' : 'chevron-down'} size={16} color={C.textMuted} />
        </TouchableOpacity>
        {moreOptionsOpen ? (
          <DisclosureBody open><View style={styles.optionGroups}>
            {optionSections.filter(section => primarySession || section.key !== 'today').map(section => {
              const expanded = openOptionSection === section.key;
              return (
                <View key={section.key} style={styles.optionGroup}>
                  <TouchableOpacity
                    onPress={() => setOpenOptionSection(current => current === section.key ? null : section.key)}
                    style={[styles.optionDisclosureButton, { backgroundColor: C.cardAlt, borderColor: expanded ? C.primary : C.border }]}
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityLabel={section.title}
                    accessibilityHint={section.subtitle}
                    accessibilityState={{ expanded }}
                  >
                    <Ionicons name={section.icon} size={18} color={expanded ? C.primary : C.textMuted} />
                    <View style={styles.optionDisclosureCopy}>
                      <Text style={[styles.optionDisclosureTitle, { color: C.text }]}>{section.title}</Text>
                      <Text style={[styles.optionDisclosureSubtitle, { color: C.textMuted }]}>{section.subtitle}</Text>
                    </View>
                    <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={C.textMuted} />
                  </TouchableOpacity>
                  {expanded ? (
                    <DisclosureBody open><View style={styles.optionActionList}>
                      {section.items.map(item => (
                        <TouchableOpacity
                          key={item.label}
                          onPress={item.action}
                          style={[styles.optionActionButton, { backgroundColor: C.card, borderColor: C.border }]}
                          activeOpacity={0.82}
                          accessibilityRole="button"
                          accessibilityLabel={item.label}
                        >
                          <Text style={[styles.optionActionText, { color: C.text }]}>{item.label}</Text>
                          <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
                        </TouchableOpacity>
                      ))}
                    </View></DisclosureBody>
                  ) : null}
                </View>
              );
            })}
          </View></DisclosureBody>
        ) : null}
        </View>
      ) : null}

      <GoalLifecycleCard />

      {recommendation && (
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.cardLabel, { color: C.textDim }]}>TODAY'S READINESS</Text>
          <Text style={[styles.readinessLabel, { color: C.text }]}>{recommendation.label}</Text>
          <Text style={[styles.readinessInterpretation, { color: C.textMuted }]}>{recommendation.message}</Text>
          {showBalancedDetails ? (
            <TouchableOpacity onPress={() => setWhyOpen(open => !open)} style={styles.disclosureButton}>
              <Text style={[styles.updateCheckInText, { color: C.primary }]}>Why this recommendation {whyOpen ? '−' : '+'}</Text>
            </TouchableOpacity>
          ) : null}
          {showBalancedDetails && whyOpen ? (
            <DisclosureBody open><View style={styles.readinessDetails}>
              <Text style={[styles.reasonText, { color: C.textMuted }]}>Sleep: {formatReadinessAnswer('sleep', todayReadiness!.sleepMinutesTotal / 60)}</Text>
              <Text style={[styles.reasonText, { color: C.textMuted }]}>Sleep quality: {todayReadiness!.ratings ? todayReadiness!.ratings.sleepQuality + ' / 10' : readinessChoiceLabel(SLEEP_QUALITY_LABELS, todayReadiness!.sleepQuality)}</Text>
              <Text style={[styles.reasonText, { color: C.textMuted }]}>Body: {todayReadiness!.ratings ? todayReadiness!.ratings.body + ' / 10' : readinessChoiceLabel(BODY_LABELS, todayReadiness!.bodyStatus)}</Text>
              <Text style={[styles.reasonText, { color: C.textMuted }]}>Energy: {todayReadiness!.ratings ? todayReadiness!.ratings.energy + ' / 10' : readinessChoiceLabel(ENERGY_LABELS, todayReadiness!.energy)}</Text>
              <Text style={[styles.reasonText, { color: C.textMuted }]}>Stress: {todayReadiness!.ratings ? todayReadiness!.ratings.stress + ' / 10' : readinessChoiceLabel(STRESS_LABELS, todayReadiness!.stress)}</Text>
              <Text style={[styles.reasonText, { color: C.textMuted }]}>Recent training: {recentTrainingLabel(recommendation.trainingRecoveryContribution)}</Text>
              <Text style={[styles.reasonText, { color: C.textMuted }]}>Recommendation: {recommendation.message}</Text>
              {recommendation.reasons.map(reason => <Text key={reason} style={[styles.reasonText, { color: C.textMuted }]}>• {reason}</Text>)}
            </View></DisclosureBody>
          ) : null}
          {showDataRichDetails ? (
            <TouchableOpacity onPress={() => setAdvancedOpen(open => !open)} style={styles.disclosureButton}>
              <Text style={[styles.advancedLink, { color: C.textDim }]}>Advanced details {advancedOpen ? '−' : '+'}</Text>
            </TouchableOpacity>
          ) : null}
          {showDataRichDetails && advancedOpen ? <DisclosureBody open><Text style={[styles.advancedText, { color: C.textDim }]}>Readiness score {readiness}/100 · sleep {todayReadiness!.sleepMinutesTotal} min · sleep contribution {recommendation.sleepContribution}/100 · {recommendation.baselineSource === 'personal_28_day' ? 'your 28-day sleep baseline' : 'starter sleep baseline'} {recommendation.baselineSleepMinutes} min.</Text></DisclosureBody> : null}
        </View>
      )}

      <Pressable accessibilityRole="button" accessibilityState={{ expanded: weatherOpen }}
        onPress={() => setWeatherOpen(open => !open)} style={[styles.disclosureButton, { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
        <Ionicons name="cloud-outline" size={17} color={C.textMuted} />
        <Text style={[styles.advancedLink, { color: C.textMuted }]}>Weather</Text>
        <Ionicons name={weatherOpen ? 'chevron-up' : 'chevron-down'} size={16} color={C.textMuted} />
      </Pressable>
      {weatherOpen ? <DisclosureBody open><WeatherCard /></DisclosureBody> : null}

      <TouchableOpacity
        style={[styles.currentStreakCard, { backgroundColor: C.card, borderColor: C.border }]}
        onPress={() => router.push('/(tabs)/more/achievements' as never)}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel={currentStreak.accessibilityLabel}
      >
        <StreakBadge days={Math.max(1, currentStreak.days)} size={64} compact />
        <View style={styles.currentStreakCopy}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardLabel, { color: C.textDim }]}>CURRENT STREAK</Text>
            <Text style={[styles.streakHeatLabel, { color: C.primary }]}>{currentStreak.heatTier.label.toUpperCase()}</Text>
          </View>
          <Text style={[styles.currentStreakTitle, { color: C.text }]}>{currentStreak.days} days</Text>
          <StreakProgress days={currentStreak.days} />
        </View>
      </TouchableOpacity>

      {/* Training Outlook */}
      <FeatureTourTarget targetId="today.outlook" style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.cardLabel, { color: C.textDim }]}>TRAINING OUTLOOK</Text>
        <Text style={[styles.outlookTitle, { color: C.text }]}>{trainingOutlook.statusLabel}</Text>
        <Text style={[styles.outlookCopy, { color: C.textMuted }]}>{trainingOutlook.recommendation}</Text>
        {showBalancedDetails || showDataRichDetails ? <TouchableOpacity
          onPress={() => setOutlookOpen(open => !open)}
          style={styles.disclosureButton}
          accessibilityRole="button"
          accessibilityState={{ expanded: outlookOpen }}
        >
          <Text style={[styles.updateCheckInText, { color: C.primary }]}>Training Details {outlookOpen ? '−' : '+'}</Text>
        </TouchableOpacity> : null}
        {showBalancedDetails && outlookOpen ? (
          <DisclosureBody open><View style={styles.outlookDecisionStack}>
            <View style={[styles.outlookDecisionRow, { borderColor: C.border, backgroundColor: C.cardAlt }]}>
              <Text style={[styles.forecastCellLabel, { color: C.textDim }]}>Training Focus</Text>
              <Text style={[styles.outlookValue, { color: C.text }]}>{trainingOutlook.focus ?? 'Aerobic Foundation'}</Text>
            </View>
            <View style={[styles.outlookDecisionRow, { borderColor: C.border, backgroundColor: C.cardAlt }]}>
              <Text style={[styles.forecastCellLabel, { color: C.textDim }]}>Recommended Action</Text>
              <Text style={[styles.outlookValue, { color: C.text }]}>{trainingOutlook.recommendation}</Text>
            </View>
          </View></DisclosureBody>
        ) : null}
        {showBalancedDetails && outlookOpen ? (
          <DisclosureBody open><TouchableOpacity
            onPress={() => setOutlookRationaleOpen(open => !open)}
            style={styles.disclosureButton}
            accessibilityRole="button"
            accessibilityState={{ expanded: outlookRationaleOpen }}
          >
            <Text style={[styles.updateCheckInText, { color: C.primary }]}>Why? {outlookRationaleOpen ? '−' : '+'}</Text>
          </TouchableOpacity></DisclosureBody>
        ) : null}
        {showBalancedDetails && outlookOpen && outlookRationaleOpen ? (
          <DisclosureBody open><Text style={[styles.outlookCopy, { color: C.textMuted }]}>
            {trainingOutlook.focus ? `Why this is the focus: ${trainingOutlook.focus}. ` : 'Why this is the focus: build consistency before adding more stress. '}
            {trainingOutlook.message}
          </Text></DisclosureBody>
        ) : null}
        {showDataRichDetails && outlookOpen ? (
          <DisclosureBody open><TouchableOpacity
            onPress={() => setOutlookHistoryOpen(open => !open)}
            style={styles.disclosureButton}
            accessibilityRole="button"
            accessibilityState={{ expanded: outlookHistoryOpen }}
          >
            <Text style={[styles.advancedLink, { color: C.textDim }]}>History and Confidence {outlookHistoryOpen ? '−' : '+'}</Text>
          </TouchableOpacity></DisclosureBody>
        ) : null}
        {showDataRichDetails && outlookOpen && outlookHistoryOpen ? (
          <DisclosureBody open><View style={[styles.outlookDataBox, { borderTopColor: C.border }]}>
            <Text style={[styles.advancedText, { color: C.textDim }]}>
              History {trainingOutlook.historyWeeks} week{trainingOutlook.historyWeeks === 1 ? '' : 's'} · completed {trainingOutlook.completedActivities} · adherence and workload analysis update after completed, skipped, edited, deleted, backdated, deload, interruption, readiness, and plan-change events · confidence {trainingOutlook.confidence}
            </Text>
          </View></DisclosureBody>
        ) : null}
      </FeatureTourTarget>

      {/* Performance Forecast */}
      {showBalancedDetails && !forecastAccess.allowed ? <FeatureTourTarget targetId="today.forecast">
        <ProAccessNotice access={forecastAccess} title="Performance forecasts · Pro" />
      </FeatureTourTarget> : null}
      {showBalancedDetails && forecastAccess.allowed ? (
        <FeatureTourTarget targetId="today.forecast">
          <ForecastOverview
            takeaway={trainingOutlook.recommendation}
            reports={reports}
            onMetricPress={metric => router.push({ pathname: '/(tabs)/performance/forecast-report', params: { metric, from: 'today' } })}
            onOpenForecast={() => router.push({ pathname: '/(tabs)/performance', params: { view: 'forecast' } })}
          />
        </FeatureTourTarget>
      ) : null}
      </FeatureTourScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  infoCloseText: { fontSize: typographyTokens.sizes.button, fontWeight: typographyTokens.weights.bold },
  screen: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: LAYOUT.screenPadH,
    paddingTop: spacingTokens.space3,
    paddingBottom: LAYOUT.screenPadBottom,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacingTokens.space3,
  },
  fixedHeader: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: LAYOUT.screenPadH },
  headerCopy: { flex: 1, gap: spacingTokens.space1 },
  headerTitle: {
    fontSize: typographyTokens.sizes.screenTitle,
    fontWeight: typographyTokens.weights.black,
  },
  headerDate: { fontSize: typographyTokens.sizes.helper },
  avatarBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trainingSection: { marginBottom: spacingTokens.space4 },
  trainingOptions: { marginBottom: spacingTokens.space4 },
  briefLinks: { borderTopWidth: StyleSheet.hairlineWidth },
  daySchedule: { marginBottom: spacingTokens.space4 },
  sectionTitle: { fontSize: typographyTokens.sizes.sectionTitle, fontWeight: typographyTokens.weights.bold },
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  currentStreakCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  currentStreakCopy: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  currentStreakTitle: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  streakHeatLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  weatherCard: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  bigNum: {
    fontSize: 52,
    fontWeight: '800',
    lineHeight: 56,
  },
  bigNumSub: {
    fontSize: 13,
  },
  progressBar: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  readinessInterpretation: {
    fontSize: 13,
    fontWeight: '600',
  },
  updateCheckInText: {
    fontSize: 12,
    fontWeight: '700',
  },
  reminderSub: {
    fontSize: 12,
    marginTop: 2,
  },
  weatherTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  weatherMain: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  weatherCopy: {
    flex: 1,
    minWidth: 0,
  },
  weatherAction: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weatherInfoRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingRight: 12,
  },
  weatherInfoText: {
    fontSize: 11,
    fontWeight: '700',
  },
  weatherTemp: {
    fontSize: 15,
    fontWeight: '600',
    fontFamily: 'DMSans_400Regular',
  },
  weatherSub: {
    fontSize: 11,
    marginTop: 2,
    fontFamily: 'DMSans_400Regular',
  },
  localLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  infoSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    padding: 18,
    paddingBottom: 38,
  },
  infoTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 10,
  },
  infoCopy: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 10,
  },
  aqiScaleBlock: {
    marginBottom: 12,
  },
  aqiScaleTrack: {
    height: 12,
    borderRadius: 999,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 12,
  },
  aqiScaleSegment: {
    flex: 1,
  },
  aqiMarker: {
    position: 'absolute',
    top: -4,
    width: 4,
    height: 20,
    borderRadius: 2,
  },
  aqiBandList: {
    gap: 6,
    marginBottom: 2,
  },
  aqiBandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aqiDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
  },
  aqiBandText: {
    fontSize: 12,
    lineHeight: 16,
  },
  attributionBox: {
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 2,
    marginBottom: 12,
    gap: 3,
  },
  attributionText: {
    fontSize: 11,
    lineHeight: 16,
  },
  infoClose: {
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  workoutTitle: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: 'DMSans_400Regular',
  },
  moreOptionsButton: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  moreOptionsText: {
    fontSize: 13,
    fontWeight: '800',
    flex: 1,
  },
  optionGroups: {
    marginTop: 12,
    gap: 10,
  },
  optionGroup: {
    gap: 8,
  },
  optionDisclosureButton: {
    minHeight: 58,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionDisclosureCopy: {
    flex: 1,
    minWidth: 0,
  },
  optionDisclosureTitle: {
    fontSize: 13,
    fontWeight: '900',
  },
  optionDisclosureSubtitle: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  optionActionList: {
    gap: 7,
  },
  optionActionButton: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  optionActionText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
  },
  readinessLabel: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 5,
    marginBottom: 6,
  },
  disclosureButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
  },
  readinessDetails: {
    marginTop: 6,
  },
  reasonText: {
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
  },
  advancedLink: {
    fontSize: 11,
    fontWeight: '700',
  },
  advancedText: {
    fontSize: 11,
    lineHeight: 17,
    marginTop: 6,
  },
  outlookTitle: {
    fontSize: 21,
    fontWeight: '900',
    marginTop: 8,
    marginBottom: 6,
  },
  outlookCopy: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 4,
  },
  outlookDataBox: {
    borderTopWidth: 1,
    marginTop: 12,
    paddingTop: 10,
  },
  outlookDecisionStack: {
    gap: 8,
    marginTop: 12,
  },
  outlookDecisionRow: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  outlookValue: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '900',
  },
  forecastCellLabel: {
    fontSize: 10,
    marginBottom: 6,
  },
});
