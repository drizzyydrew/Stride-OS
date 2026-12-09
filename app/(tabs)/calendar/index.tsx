import FeatureTourScrollView from '../../../src/components/featureTour/FeatureTourScrollView';
import { LegacyBackControl } from '../../../src/components/layout/NavigationEscape';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePageSafeAreaInsets as useSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { GoalAction } from '../../../src/components/goals/GoalLifecycleCard';
import Button from '../../../src/components/ui/Button';
import DisclosureBody from '../../../src/components/ui/DisclosureBody';
import { LAYOUT } from '../../../src/constants/layout';
import { useColors } from '../../../src/theme/useColors';
import FeatureTourTarget from '../../../src/components/featureTour/FeatureTourTarget';
import { useFeatureTour } from '../../../src/components/featureTour/FeatureTourProvider';

import { useWeekPlan }      from '../../../src/hooks/useWeekPlan';
import { usePlanTimeline }  from '../../../src/hooks/usePlanTimeline';
import { useAthleteStore }  from '../../../src/store/athleteStore';
import { useReadinessStore } from '../../../src/store/readinessStore';
import { trainingDay } from '../../../src/utils/trainingRewards';
import { useActivityStore } from '../../../src/store/activityStore';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { calendarEntriesFromScheduledSessions, sessionsFromBeginnerPlanForDate } from '../../../src/utils/scheduledSessions';
import { visibleGoalArchives } from '../../../src/lib/goalArchiveOperations';
import { useGoalArchiveStore } from '../../../src/store/goalArchiveStore';
import { mergeCalendarHistory } from '../../../src/utils/calendarHistoryProjection';
import { activityStatusForClassification, classificationForActivity } from '../../../src/utils/activityCompletion';

import { addDays, parseYMD, toYMD } from '../../../src/utils/calendarEngine';
import type { CalendarEntry as BaseCalendarEntry }       from '../../../src/utils/calendarEngine';
import { getPhaseTypesForWeek }     from '../../../src/utils/workoutEngine';
import { getPhaseSessionPreview } from '../../../src/utils/strengthEngine';
import { RICH_TYPE_LABEL }          from '../../../src/utils/trainingEngine';
import type { MacroWeek, Race }     from '../../../src/types/plan';
import type { ActivityType } from '../../../src/types/activity';
import { useAuthStore } from '../../../src/store/authStore';
import { useProfileStore } from '../../../src/store/profileStore';
import { goalArchiveLink } from '../../../src/utils/goal-archive-link';
import { raceEventSnapshot, resolveArchiveActivityResult, resolveRaceActivityResult } from '../../../src/utils/raceLink';
import { displayLabel } from '../../../src/utils/displayLabels';
import { canMoveScheduledWorkout } from '../../../src/utils/adaptationWorkflow';
import { calendarDayStatus, calendarActivityIcon, CALENDAR_STATUS_LABEL, scheduledWeekProgress } from '../../../src/utils/calendarPresentation';

type CalendarEntry = BaseCalendarEntry & { raceId?: string; raceOutcome?: string; raceArchiveKey?: string };

type CalendarView = 'month' | 'week' | 'day';
type CalendarAction = { text: string; onPress: () => void };
type AgendaDay = { entries: CalendarEntry[]; macroWeek: MacroWeek | null; beforeStart: boolean };

type CalendarCell = {
  date: Date | null;
  key:  string;
};

const DAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function startOfDay(date: Date): Date {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function startOfWeek(date: Date): Date {
  return addDays(startOfDay(date), -date.getDay());
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function buildMonthCells(monthDate: Date): CalendarCell[] {
  const year  = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay     = new Date(year, month, 1);
  const daysInMonth  = new Date(year, month + 1, 0).getDate();
  const cells: CalendarCell[] = [];

  for (let i = 0; i < firstDay.getDay(); i += 1) {
    cells.push({ date: null, key: `blank-${i}` });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    cells.push({ date, key: date.toISOString() });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ date: null, key: `blank-end-${cells.length}` });
  }
  return cells;
}

function formatMonth(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function formatDayTitle(date: Date): string {
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function formatWeekRange(start: Date, end: Date): string {
  const sharedYear = start.getFullYear() === end.getFullYear();
  const startLabel = start.toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', ...(!sharedYear ? { year: 'numeric' } : {}),
  });
  const endLabel = sharedYear && start.getMonth() === end.getMonth()
    ? `${end.getDate()}, ${end.getFullYear()}`
    : end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return sharedYear ? `${startLabel}–${endLabel}` : `${startLabel} – ${endLabel}`;
}

// Mon-first template index (0=Mon…6=Sun) for a JS Date (0=Sun…6=Sat).
function templateIndexFor(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function weekBadge(mw: MacroWeek | null): string | undefined {
  if (mw?.isRaceWeek) return 'Race week';
  if (mw?.isTaper) return 'Taper';
  if (mw?.isDeload) return 'Deload';
  return undefined;
}

function entrySummary(entry: CalendarEntry): string | undefined {
  if (entry.session) {
    const count = entry.session.exercises.length;
    return `${entry.session.targetDuration} min · ${count} ${count === 1 ? 'exercise' : 'exercises'}`;
  }
  if (entry.workout?.durationMinutes) return `${entry.workout.durationMinutes} min`;
  return entry.target?.match(/^\d+ min\b/)?.[0];
}

function entryStatus(entry: CalendarEntry, isFuture: boolean): string {
  if (entry.type === 'race') {
    switch (entry.raceOutcome) {
      case 'finished': return 'Finished';
      case 'did_not_finish': return 'Did not finish';
      case 'did_not_start': return 'Did not start';
      case 'unavailable': return 'Result unavailable';
      case undefined: return 'Checking result…';
      default: return isFuture ? 'Upcoming' : 'No result yet';
    }
  }
  if (entry.status === 'skipped') return 'Skipped';
  if (entry.completionState === 'stopped_early') return 'Stopped early';
  if (entry.status === 'partial') return 'Partly completed';
  if (entry.completed) return 'Completed';
  if (entry.missed) return 'Missed';
  if (entry.status === 'in_progress') return 'In progress';
  if (entry.status === 'optional' || entry.designation === 'optional') return 'Optional';
  return 'Planned';
}

function routeForEntry(entry: CalendarEntry): string | { pathname: string; params?: Record<string, string> } {
  if (entry.type === 'strength') return '/(tabs)/strength';
  if (['run', 'run_walk', 'walk'].includes(entry.type)) return '/(tabs)/training';
  // Cross-training rides route to the indoor-ride live screen (no GPS) with
  // the canonical scheduledSessionId so completion links back to this
  // scheduled session instead of creating an orphaned activity.
  if (entry.type === 'cycling') {
    return entry.scheduledSessionId
      ? { pathname: '/(tabs)/activity/indoor-ride', params: { scheduledSessionId: entry.scheduledSessionId } }
      : '/(tabs)/activity/indoor-ride';
  }
  if (['swimming', 'hiking', 'skiing', 'hiit', 'mixed'].includes(entry.type)) return '/(tabs)/activity';
  return '/(tabs)/activity';
}

function detailRouteForEntry(
  entry: CalendarEntry,
  entryDateYMD: string,
): string | { pathname: string; params?: Record<string, string> } {
  if (['run', 'run_walk', 'walk'].includes(entry.type)) {
    // A projected calendar entry has a date and intent, but no executable
    // prescription. Looking up its weekday in the current week opens a different run.
    return {
      pathname: '/(tabs)/training/workout-detail',
      params: { projectedDate: entryDateYMD, projectedTitle: entry.label },
    };
  }
  return routeForEntry(entry);
}

export default function CalendarScreen() {
  const C = useColors();
  const restDays = useReadinessStore(state => state.restDays);
  const acknowledgeRestDay = useReadinessStore(state => state.acknowledgeRestDay);
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const weekPlan  = useWeekPlan();
  const timeline  = usePlanTimeline();
  const owner = useAuthStore(state => state.user?.id ?? state.offlineOwnerId);
  const access = useAuthStore(state => state.canAccessLocalData);
  const athleteId = useProfileStore(state => state.activeAthleteId);
  const archiveState = useGoalArchiveStore();
  const goalArchives = access && athleteId === 'athlete_default' && archiveState.ownerUserId === owner && archiveState.status === 'ready'
    ? visibleGoalArchives(archiveState.archives).filter(archive => archive.ownerUserId === owner && archive.athleteId === 'athlete_default') : [];
  const progressionLevel = useAthleteStore(s => s.progressionLevel);
  const activities = useActivityStore(s => s.activities);
  const activityStatus = useActivityStore(s => s.hydrationStatus);
  const scheduled = useScheduledSessions(weekPlan);

  const today    = useMemo(() => startOfDay(new Date()), []);
  const todayYMD = useMemo(() => toYMD(today), [today]);

  const [view, setView] = useState<CalendarView>('week');
  const [openActions, setOpenActions] = useState<string | null>(null);
  const [showWeekDetails, setShowWeekDetails] = useState(false);
  const [showMonthKey, setShowMonthKey] = useState(false);
  const [showEarlierDays, setShowEarlierDays] = useState(false);
  const [showUpcomingDays, setShowUpcomingDays] = useState(false);
  const [weekAtGlance, setWeekAtGlance] = useState(false);
  useFeatureTour('calendar', targetId => {
    if (targetId === 'calendar.week') {
      setView('week');
      setWeekAtGlance(false);
    }
    if (targetId === 'calendar.day') setView('day');
  });
  const [selectedDate, setSelectedDate] = useState(today);
  const [displayedMonth, setDisplayedMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));

  const monthCells = useMemo(() => buildMonthCells(displayedMonth), [displayedMonth]);
  const weekStart  = startOfWeek(selectedDate);
  const weekDays   = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart.getTime()],
  );

  // ── Real entries for any date ──────────────────────────────────────────────

  function completedEntriesForDate(dateYMD: string): CalendarEntry[] {
    const typeFor = (type: ActivityType): CalendarEntry['type'] => {
      if (type === 'running') return 'run';
      if (type === 'walking') return 'walk';
      if (type === 'cycling' || type === 'indoor_cycling') return 'cycling';
      if (type === 'swimming') return 'swimming';
      if (type === 'hiking') return 'hiking';
      if (type.includes('skiing') || type === 'snowboarding') return 'skiing';
      if (type === 'hiit') return 'hiit';
      if (type === 'mixed_modal') return 'mixed';
      if (type === 'strength') return 'strength';
      if (type === 'mobility') return 'mobility';
      return 'custom';
    };
    return activities
      .filter(activity => toYMD(new Date(activity.startTime)) === dateYMD)
      .map(activity => ({
        date: dateYMD,
        type: activity.subtype === 'run_walk' ? 'run_walk' : typeFor(activity.activityType),
        label: activity.subtype === 'run_walk'
          ? 'Run / Walk'
          : displayLabel(activity.activityType),
        color: activity.activityType === 'strength' ? C.accent : C.primary,
        completed: activity.status !== 'skipped',
        missed: activity.status === 'skipped',
        status: activityStatusForClassification(classificationForActivity(activity)),
        completionState: classificationForActivity(activity),
        completedActivityId: activity.id,
        scheduledSessionId: activity.scheduledSessionId,
      }));
  }

  function raceEntry(race: Race): CalendarEntry {
    const archive = goalArchives.find(item => item.race?.id === race.id);
    const canLink = access && owner && athleteId === 'athlete_default';
    const ready = canLink && activityStatus === 'ready'
      && archiveState.status === 'ready' && archiveState.ownerUserId === owner;
    let result;
    let valid = false;
    try {
      const event = raceEventSnapshot(race);
      valid = true;
      result = ready ? archive ? resolveArchiveActivityResult(archive, activities, owner)
        : resolveRaceActivityResult(event, activities, owner) : undefined;
    } catch { /* Invalid legacy races remain visible without an actionable link. */ }
    return { date: race.date, type: 'race', ...(valid && canLink ? { raceId: race.id } : {}),
      label: `Race Day: ${race.name}`, color: '#DCC0A7', completed: result?.status === 'finished',
      raceOutcome: !canLink || result?.availability === 'unavailable' ? 'unavailable' : result?.status,
      ...(archive ? { raceArchiveKey: goalArchiveLink(archive.id).params.archiveKey } : {}) };
  }

  function entriesForDate(date: Date): AgendaDay {
    const dateYMD = toYMD(date);

    // Recorded history is independent of the current plan's start date/mode.
    const logged = completedEntriesForDate(dateYMD);
    const archived = goalArchives.find(archive => archive.startDate <= dateYMD && archive.endDate >= dateYMD);
    const race = timeline.races.find(r => r.date === dateYMD)
      ?? (dateYMD <= todayYMD ? goalArchives.find(archive => archive.race?.date === dateYMD)?.race : undefined);
    const macroWeek = timeline.weekForDate(date);
    const withHistory = (entries: CalendarEntry[]) => mergeCalendarHistory(
      race && !entries.some(entry => entry.type === 'race') ? [...entries, raceEntry(race)] : entries, logged);
    if (archived && (timeline.trainingMode === 'open' || !timeline.programStartDate || dateYMD < timeline.programStartDate)) return {
      // Beginner prescriptions were saved, whereas a macro outline cannot
      // prove the exact workouts prescribed on an old day. Do not invent them.
      entries: withHistory(archived.beginnerPlan ? calendarEntriesFromScheduledSessions(sessionsFromBeginnerPlanForDate(archived.beginnerPlan, dateYMD)) : []),
      macroWeek, beforeStart: false,
    };
    if (timeline.trainingMode === 'open') return { entries: withHistory([]), macroWeek: null, beforeStart: false };

    if (!timeline.programStartDate || dateYMD < timeline.programStartDate) {
      const entries = withHistory([]);
      return { entries, macroWeek: null, beforeStart: entries.length === 0 };
    }

    if (!macroWeek) {
      return { entries: withHistory([]), macroWeek: null, beforeStart: false };
    }

    const isCurrentWeek = weekPlan.metadata.currentWeek > 0 && macroWeek.weekNumber === weekPlan.metadata.currentWeek;

    // Current week is fully authoritative — whatever the real calendarMap says
    // (including "nothing", i.e. a genuine rest day) is final. Never fall back
    // to a template guess here, or a rest day could show a fabricated workout.
    if (isCurrentWeek) {
      return {
        entries: withHistory(calendarEntriesFromScheduledSessions(scheduled.sessionsForDate(dateYMD))),
        macroWeek,
        beforeStart: false,
      };
    }

    if (race) return { entries: withHistory([raceEntry(race)]), macroWeek, beforeStart: false };

    const scheduledForDate = scheduled.sessionsForDate(dateYMD);
    if (scheduledForDate.length > 0) {
      return { entries: withHistory(calendarEntriesFromScheduledSessions(scheduledForDate)), macroWeek, beforeStart: false };
    }

    // Template preview — titles only, no rich generation.
    const isPast = dateYMD < todayYMD;
    const weekInBlock = ((macroWeek.weekNumber - 1) % 4) + 1;
    const templateTypes = getPhaseTypesForWeek(macroWeek.phase, progressionLevel, weekInBlock);
    const templateIdx = templateIndexFor(date);
    const runType = templateTypes[templateIdx];

    const entries: CalendarEntry[] = [];
    if (runType && runType !== 'rest') {
      entries.push({
        date: dateYMD, type: 'run',
        label: RICH_TYPE_LABEL[runType] ?? runType,
        color: C.primary, completed: false, missed: isPast,
      });
    }
    const strengthPreview = getPhaseSessionPreview(macroWeek.phase, progressionLevel);
    if (strengthPreview.sessionDays.includes(templateIdx)) {
      entries.push({
        date: dateYMD, type: 'strength',
        label: strengthPreview.title,
        color: C.accent, completed: false, missed: isPast,
      });
    }

    return { entries: withHistory(entries), macroWeek, beforeStart: false };
  }

  function rowState(date: Date, entries: CalendarEntry[], beforeStart: boolean) {
    return calendarDayStatus(entries,beforeStart,toYMD(date)<todayYMD);
  }
  function renderScheduleLegend() {
    return <View style={[styles.legendRow, { borderTopColor: C.border }]}>
      {([{ label: 'Run', color: C.primary }, { label: 'Strength', color: C.positive },
        { label: 'Run and strength', color: C.warning }, { label: 'Other activity', color: C.textMuted }]).map(({ label, color }) => (
        <View key={label} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: color }]} />
          <Text style={[styles.legendText, { color: C.textMuted }]}>{label}</Text>
        </View>
      ))}
    </View>;
  }

  function changePeriod(direction: -1 | 1) {
    setOpenActions(null);
    setShowEarlierDays(false);
    setShowUpcomingDays(false);
    if (view === 'month') {
      const next = new Date(displayedMonth);
      next.setMonth(next.getMonth() + direction);
      setDisplayedMonth(next);
      setSelectedDate(new Date(next.getFullYear(), next.getMonth(), Math.min(selectedDate.getDate(), 28)));
      return;
    }
    const offset = view === 'week' ? direction * 7 : direction;
    const next = addDays(selectedDate, offset);
    setSelectedDate(next);
    setDisplayedMonth(new Date(next.getFullYear(), next.getMonth(), 1));
  }

  function focusDate(date: Date) {
    setOpenActions(null);
    setShowEarlierDays(false);
    setShowUpcomingDays(false);
    setSelectedDate(date);
    setDisplayedMonth(new Date(date.getFullYear(), date.getMonth(), 1));
  }

  function selectDate(date: Date) {
    focusDate(date);
    setView('day');
  }

  function handleEntryPress(entry: CalendarEntry, entryDateYMD: string) {
    if (entry.type === 'race' && entry.raceId) {
      router.push({ pathname: '/(tabs)/activity/link-race', params: { raceId: entry.raceId,
        ...(entry.raceArchiveKey ? { archiveKey: entry.raceArchiveKey } : {}) } } as never);
      return;
    }
    if (entry.completedActivityId && entry.status !== 'skipped') {
      router.push({ pathname: '/(tabs)/activity/[activityId]', params: { activityId: entry.completedActivityId } });
      return;
    }
    if (entry.scheduledSessionId && scheduled.getSessionById(entry.scheduledSessionId)) {
      router.push({ pathname: '/(tabs)/training/workout-detail', params: { scheduledSessionId: entry.scheduledSessionId } });
      return;
    }
    router.push(detailRouteForEntry(entry, entryDateYMD) as never);
  }

  function actionsForEntry(entry: CalendarEntry): CalendarAction[] {
    const scheduledSessionId = entry.scheduledSessionId;
    const completedActivityId = entry.completedActivityId;
    const currentSession = scheduledSessionId ? scheduled.getSessionById(scheduledSessionId) : null;
    const edit: CalendarAction[] = completedActivityId && entry.status !== 'skipped' ? [{
      text: 'Edit activity',
      onPress: () => router.push({
        pathname: '/(tabs)/activity/manual',
        params: { activityId: completedActivityId, ...(currentSession ? { scheduledSessionId } : {}) },
      }),
    }] : [];
    if (!scheduledSessionId || !currentSession) return edit;

    const askCoach: CalendarAction = { text: 'Discuss with AI Coach', onPress: () => router.push('/(tabs)/coach') };
    if (completedActivityId || entry.completed) {
      return [...edit, {
        text: 'Compare planned and completed',
        onPress: () => router.push({ pathname: '/(tabs)/activity/compare', params: { scheduledSessionId } }),
      }, askCoach];
    }
    return [
      {
        text: 'Log completed workout',
        onPress: () => router.push({
          pathname: '/(tabs)/activity/manual', params: { scheduledSessionId, activityType: entry.type, mode: 'complete' },
        }),
      },
      ...(entry.type === 'strength' || entry.type === 'mobility' ? [{
        text: 'Do my own workout',
        onPress: () => router.push({ pathname: '/(tabs)/strength/saved-workouts', params: { scheduledSessionId } }),
      }] : []),
      {
        text: 'Adjust workout',
        onPress: () => router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'workout', scheduledSessionId } }),
      },
      askCoach,
    ];
  }

  function renderWorkoutActions(actions: CalendarAction[]) {
    return actions.map(action => (
      <TouchableOpacity key={action.text} accessibilityRole="button" activeOpacity={0.72}
        style={[styles.workoutActionRow, { borderBottomColor: C.separator }]}
        onPress={() => {
          setOpenActions(null);
          action.onPress();
        }}>
        <Text style={[styles.workoutActionText, { color: C.text }]}>{action.text}</Text>
        <Ionicons name="chevron-forward" size={14} color={C.textDim} />
      </TouchableOpacity>
    ));
  }

  function renderSegment(label: string, value: CalendarView, wrapped = false) {
    const selected = view === value;
    return (
      <TouchableOpacity
        style={[styles.segment, wrapped && { flex: 0 }, selected && { backgroundColor: C.primaryDim }]}
        accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }}
        onPress={() => { setOpenActions(null); setView(value); }}
        activeOpacity={0.75}
      >
        <Text style={[styles.segmentText, { color: selected ? C.text : C.textMuted }]}>{label}</Text>
      </TouchableOpacity>
    );
  }

  function renderDisclosure(label: string, open: boolean, onPress: () => void) {
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open }}
        activeOpacity={0.75} onPress={onPress}
        style={[styles.disclosureButton, { borderTopColor: C.separator }]}>
        <Text style={[styles.disclosureLabel, { color: C.textMuted }]}>{label}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={C.textDim} />
      </TouchableOpacity>
    );
  }

  function scheduleDot(entries: CalendarEntry[]) {
    const hasRun = entries.some(entry => ['run', 'run_walk', 'race'].includes(entry.type));
    const hasStrength = entries.some(entry => entry.type === 'strength');
    if (hasRun && hasStrength) return { color: C.warning, label: 'Run and strength' };
    if (hasRun) return { color: C.primary, label: 'Run' };
    if (hasStrength) return { color: C.positive, label: 'Strength' };
    return { color: entries.some(entry => entry.type !== 'rest') ? C.textMuted : 'transparent', label: '' };
  }

  function renderMonthView() {
    return (
      <View style={styles.monthCalendar}>
        <View style={styles.monthHeaderGrid} importantForAccessibility="no-hide-descendants">
          {DAY_LABELS.map(label => (
            <Text key={label} maxFontSizeMultiplier={1.5} style={[styles.monthDow, { color: C.textDim }]}>{label}</Text>
          ))}
        </View>
        <View style={styles.monthGrid}>
          {monthCells.map(cell => {
            if (!cell.date) return <View key={cell.key} style={styles.monthCell} />;
            const date = cell.date;
            const isToday = sameDay(date, today);
            const isSelected = sameDay(date, selectedDate);
            const info = entriesForDate(date);
            const state = rowState(date, info.entries, info.beforeStart);
            const { color: dotColor } = scheduleDot(info.entries);
            return (
              <TouchableOpacity key={cell.key} style={styles.monthCell} accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${formatDayTitle(date)}${isToday ? ', today' : ''}. ${CALENDAR_STATUS_LABEL[state]}. ${info.entries.map(entry => entry.label).join(', ')}`}
                onPress={() => selectDate(date)} activeOpacity={0.75}>
                <View style={[styles.monthDateBubble, {
                  backgroundColor: isSelected ? C.primaryDim : 'transparent',
                  borderColor: isToday ? C.primary : 'transparent',
                }]}>
                  <Text maxFontSizeMultiplier={1.5} style={[styles.monthDateText, { color: C.text }]}>{date.getDate()}</Text>
                </View>
                <View style={[styles.monthDot, { backgroundColor: dotColor }]} />
              </TouchableOpacity>
            );
          })}
        </View>
        {renderDisclosure('Workout colors', showMonthKey, () => setShowMonthKey(!showMonthKey))}
        <DisclosureBody open={showMonthKey}>{showMonthKey ? renderScheduleLegend() : null}</DisclosureBody>
      </View>
    );
  }

  function renderAgendaEntry(entry: CalendarEntry, index: number, date: Date, isSelected: boolean, compact = false) {
    const dateYMD = toYMD(date);
    const actionKey = `${dateYMD}:${entry.scheduledSessionId ?? entry.completedActivityId ?? index}`;
    const actions = isSelected && entry.type !== 'race' ? actionsForEntry(entry) : [];
    const actionsOpen = openActions === actionKey;
    const isFuture = dateYMD > todayYMD;
    const status = entryStatus(entry, isFuture);
    const summary = entrySummary(entry);
    const statusColor = status === 'Completed' || status === 'Finished' ? C.positive : C.textMuted;
    const onOpen = () => {
      setOpenActions(null);
      handleEntryPress(entry, dateYMD);
    };
    return (
      <View key={actionKey} style={[styles.agendaEntry, { borderBottomColor: C.separator }]}>
        <View style={styles.agendaEntryLine}>
          <TouchableOpacity style={styles.agendaEntryLink} activeOpacity={0.75}
            accessibilityRole="button" accessibilityLabel={[entry.label, summary, status].filter(Boolean).join('. ')}
            onPress={onOpen}>
            {!compact ? (
              <View style={[styles.activityIcon, { backgroundColor: C.primaryDim }]}>
                <Ionicons name={calendarActivityIcon(entry.type)} size={17} color={C.textMuted} />
              </View>
            ) : null}
            <View style={styles.agendaEntryText}>
              <Text style={[styles.entryTitle, { color: C.text }]}>{entry.label}</Text>
              <View style={styles.entryMeta}>
                {summary ? <Text style={[styles.entryDetail, { color: C.textDim }]}>{summary}</Text> : null}
                <Text style={[styles.entryStatus, { color: statusColor }]}>{status}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={C.textDim} />
          </TouchableOpacity>
          {actions.length ? (
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Options for ' + entry.label}
              accessibilityState={{ expanded: actionsOpen }}
              style={styles.workoutOptionsButton}
              onPress={() => setOpenActions(actionsOpen ? null : actionKey)}>
              <Ionicons name={actionsOpen ? 'close' : 'ellipsis-horizontal'} size={20} color={C.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
        {actions.length ? (
          <DisclosureBody open={actionsOpen} style={[styles.workoutActions, { borderTopColor: C.separator }]}>
            {actionsOpen ? renderWorkoutActions(actions) : null}
          </DisclosureBody>
        ) : null}
        {isSelected && entry.type === 'race' && entry.raceId ? (
          <View style={styles.raceActions}>
            <GoalAction label={entry.completed ? 'Edit race result' : 'Link a saved run'} secondary onPress={onOpen} />
            {dateYMD >= todayYMD && !entry.completed ? (
              <GoalAction label="Record this race" onPress={() => router.push({
                pathname: '/(tabs)/training', params: { tab: 'active', raceId: entry.raceId! },
              } as never)} />
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  function renderAgendaDay(date: Date, info: AgendaDay, isSelected: boolean, layout: 'day' | 'strip' | 'ledger' = 'day') {
    const compact = layout !== 'day';
    const dateYMD = toYMD(date);
    const isToday = dateYMD === todayYMD;
    const acknowledged = restDays.some(day => day.date === dateYMD);
    const noWorkout = info.beforeStart
      ? weekPlan.metadata.startsOn
        ? `Your plan begins ${formatDayTitle(parseYMD(weekPlan.metadata.startsOn))}.`
        : "Your plan hasn't started yet."
      : acknowledged ? 'Rest day completed' : compact ? 'Rest day' : 'No workout scheduled';
    return (
      <View key={dateYMD} style={styles.agendaDay}>
        <View style={styles.agendaDayHeader}>
          <Text
            accessibilityRole="header"
            accessibilityLabel={layout === 'ledger' ? formatDayTitle(date) : undefined}
            style={[layout === 'ledger' ? styles.ledgerDate : styles.agendaDate, { color: C.text }]}
          >
            {layout === 'ledger' ? date.toLocaleDateString('en-US', { weekday: 'long' }) : formatDayTitle(date)}
          </Text>
          {isToday ? <Text style={[styles.todayLabel, { color: C.textMuted }]}>Today</Text> : null}
        </View>
        {info.entries.length ? info.entries.map((entry, index) => renderAgendaEntry(entry, index, date, isSelected, compact)) : (
          <View style={[styles.emptyAgenda, { borderBottomColor: C.separator }]}>
            <Text style={[styles.entryDetail, { color: C.textDim }]}>{noWorkout}</Text>
            {isToday && isSelected && !info.beforeStart && !acknowledged ? (
              <Button label="Mark rest day complete" variant="secondary" onPress={() => {
                if (trainingDay().date === dateYMD) acknowledgeRestDay();
              }} />
            ) : null}
          </View>
        )}
      </View>
    );
  }

  function renderWeekDetails(macroWeek: MacroWeek | null, showAdaptations: boolean, dueLabel?: string) {
    const badge = weekBadge(macroWeek);
    const adaptations = showAdaptations ? weekPlan.adaptations : [];
    if (!macroWeek?.focus && !badge && !adaptations.length && !dueLabel) return null;
    return (
      <View>
        {renderDisclosure('Week details', showWeekDetails, () => setShowWeekDetails(!showWeekDetails))}
        <DisclosureBody open={showWeekDetails}>
          {showWeekDetails ? (
            <View style={styles.weekDetails}>
              {badge ? <Text style={[styles.entryStatus, { color: C.text }]}>{badge}</Text> : null}
              {macroWeek?.focus ? <Text style={[styles.entryDetail, { color: C.textMuted }]}>{macroWeek.focus}</Text> : null}
              {dueLabel ? <Text style={[styles.entryDetail, { color: C.textMuted }]}>{dueLabel}</Text> : null}
              {adaptations.length ? <Text style={[styles.entryStatus, { color: C.text }]}>Schedule changes</Text> : null}
              {adaptations.map((note, index) => (
                <Text key={index} style={[styles.entryDetail, { color: C.textMuted }]}>{note}</Text>
              ))}
            </View>
          ) : null}
        </DisclosureBody>
      </View>
    );
  }

  function renderWeekView() {
    const weekItems = weekDays.map(day => ({ day, info: entriesForDate(day) }));
    const isCurrentWeek = toYMD(weekStart) === toYMD(weekPlan.weekStartDate);
    const progress = isCurrentWeek ? scheduledWeekProgress(scheduled.weekSessions, todayYMD) : null;
    const loggedCount = new Set(weekItems.flatMap(item => item.info.entries)
      .filter(entry => entry.completedActivityId && entry.status !== 'skipped')
      .map(entry => entry.completedActivityId)).size;
    const macroWeek = weekItems.find(item => item.info.macroWeek)?.info.macroWeek ?? null;
    const selectedIndex = selectedDate.getDay();
    const earlier = weekItems.slice(0, selectedIndex);
    const selected = weekItems[selectedIndex];
    const upcoming = weekItems.slice(selectedIndex + 1);
    const canEditWeek = isCurrentWeek && activityStatus === 'ready' && scheduled.weekSessions.some(canMoveScheduledWorkout);
    const editWeek = canEditWeek ? (
      <Button label="Edit week" variant="tertiary" icon="create-outline" style={styles.editWeek} onPress={() => {
        setOpenActions(null);
        router.push({ pathname: '/(tabs)/training/adapt', params: { mode: 'week' } });
      }} />
    ) : null;
    const dueLabel = activityStatus === 'ready' && progress && progress.due > 0 && progress.due !== progress.planned
      ? `${progress.completed} of ${progress.due} sessions due through today complete` : undefined;
    const progressLabel = activityStatus === 'ready' && progress && progress.planned > 0
      ? `${progress.completed} of ${progress.planned} complete`
      : loggedCount > 0 ? `${loggedCount} workout${loggedCount === 1 ? '' : 's'} logged this week` : null;

    return (
      <View style={styles.weekView}>
        <View style={styles.weekViewHeader}>
          <View style={styles.weekProgress}>
            {progressLabel ? <Text style={[styles.weekProgressText, { color: C.textDim }]}>{progressLabel}</Text> : null}
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: weekAtGlance }}
            onPress={() => {
              setOpenActions(null);
              setWeekAtGlance(!weekAtGlance);
            }}
            style={styles.weekHeaderAction} activeOpacity={0.75}>
            <Text style={[styles.weekHeaderActionText, { color: C.primary }]}>
              {weekAtGlance ? 'Selected day' : 'Week at a glance'}
            </Text>
          </TouchableOpacity>
        </View>
        {weekAtGlance ? (
          <View style={styles.weekView}>
            {editWeek}
            {weekItems.map(({ day, info }, index) => renderAgendaDay(day, info, index === selectedIndex || sameDay(day, today), 'ledger'))}
          </View>
        ) : (
          <>
            <FeatureTourTarget targetId="calendar.week" style={[styles.weekStrip, { backgroundColor: C.card, borderColor: C.separator }]}>
              {weekItems.map(({ day, info }, index) => {
                const selected = index === selectedIndex;
                const isToday = sameDay(day, today);
                const status = rowState(day, info.entries, info.beforeStart);
                const dot = scheduleDot(info.entries);
                return (
                  <TouchableOpacity key={toYMD(day)} accessibilityRole="button" accessibilityState={{ selected }}
                    accessibilityLabel={`${formatDayTitle(day)}${isToday ? ', today' : ''}. ${CALENDAR_STATUS_LABEL[status]}. ${dot.label}`}
                    onPress={() => focusDate(day)} activeOpacity={0.72}
                    style={[styles.weekDate, selected && { backgroundColor: C.primaryDim }]}>
                    <Text maxFontSizeMultiplier={1.4} style={[styles.weekdayLabel, { color: C.textDim }]}>{DAY_LABELS[index]}</Text>
                    <Text maxFontSizeMultiplier={1.4} style={[styles.weekdayNumber, { color: C.text }]}>{day.getDate()}</Text>
                    <View style={[styles.monthDot, { backgroundColor: dot.color }]} />
                  </TouchableOpacity>
                );
              })}
            </FeatureTourTarget>
            {selected ? renderAgendaDay(selected.day, selected.info, true, 'strip') : null}
            {editWeek}
            {upcoming.length ? (
              <View>
                {renderDisclosure('Later this week', showUpcomingDays, () => setShowUpcomingDays(!showUpcomingDays))}
                <DisclosureBody open={showUpcomingDays}>
                  {showUpcomingDays ? upcoming.map(({ day, info }) => renderAgendaDay(day, info, false, 'strip')) : null}
                </DisclosureBody>
              </View>
            ) : null}
            {earlier.length ? (
              <View>
                {renderDisclosure('Earlier this week', showEarlierDays, () => setShowEarlierDays(!showEarlierDays))}
                <DisclosureBody open={showEarlierDays}>
                  {showEarlierDays ? earlier.map(({ day, info }) => renderAgendaDay(day, info, false, 'strip')) : null}
                </DisclosureBody>
              </View>
            ) : null}
          </>
        )}
        {renderWeekDetails(macroWeek, isCurrentWeek, dueLabel)}
      </View>
    );
  }

  function renderDayView() {
    const info = entriesForDate(selectedDate);
    const isCurrentWeek = !!info.macroWeek && weekPlan.metadata.currentWeek > 0
      && info.macroWeek.weekNumber === weekPlan.metadata.currentWeek;
    return (
      <FeatureTourTarget targetId="calendar.day" style={styles.weekView}>
        {renderAgendaDay(selectedDate, info, true)}
        {isCurrentWeek && weekPlan.adaptations.length > 0 ? renderWeekDetails(info.macroWeek, true) : null}
      </FeatureTourTarget>
    );
  }

  return (
    <FeatureTourScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingHorizontal: 18, paddingTop: insets.top + 6, paddingBottom: LAYOUT.screenPadBottom }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <LegacyBackControl onBack={() => router.back()} />
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={[styles.headerTitle, { color: C.text }]}>Calendar</Text>
          {view !== 'day' ? (
            <Text style={[styles.headerPeriod, { color: C.textMuted }]}>
              {view === 'month' ? formatMonth(displayedMonth) : formatWeekRange(weekStart, addDays(weekStart, 6))}
            </Text>
          ) : null}
        </View>
        <View style={styles.arrowGroup}>
          <TouchableOpacity
            style={[styles.arrowButton, { backgroundColor: C.card, borderColor: C.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Previous ${view}`}
            onPress={() => changePeriod(-1)}
            activeOpacity={0.75}
          >
            <Ionicons name="chevron-back" size={18} color={C.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.arrowButton, { backgroundColor: C.card, borderColor: C.border }]}
            accessibilityRole="button"
            accessibilityLabel={`Next ${view}`}
            onPress={() => changePeriod(1)}
            activeOpacity={0.75}
          >
            <Ionicons name="chevron-forward" size={18} color={C.text} />
          </TouchableOpacity>
        </View>
      </View>

      <FeatureTourTarget targetId="calendar.view" style={[styles.segmentWrap, { backgroundColor: C.card, borderColor: C.border }]}>
        {renderSegment('Month', 'month')}
        <FeatureTourTarget targetId="calendar.view.week" onActivate={() => setView('week')} style={{ flex: 1, minHeight: 44 }}>{renderSegment('Week', 'week', true)}</FeatureTourTarget>
        <FeatureTourTarget targetId="calendar.view.day" onActivate={() => setView('day')} style={{ flex: 1, minHeight: 44 }}>{renderSegment('Day', 'day', true)}</FeatureTourTarget>
      </FeatureTourTarget>

      {view === 'month' ? renderMonthView() : null}
      {view === 'week' ? renderWeekView() : null}
      {view === 'day' ? renderDayView() : null}
    </FeatureTourScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  headerText: { flex: 1 },
  headerTitle: { fontSize: 38, fontFamily: 'CormorantGaramond_700Bold' },
  headerPeriod: { fontSize: 14, fontWeight: '500' },
  arrowGroup: { flexDirection: 'row', gap: 6 },
  arrowButton: {
    width: 44, height: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center', justifyContent: 'center',
  },
  segmentWrap: {
    flexShrink: 0, minHeight: 54, flexDirection: 'row', gap: 4, borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth, padding: 4, marginBottom: 14,
  },
  segment: {
    flex: 1, minHeight: 44, paddingVertical: 8, borderRadius: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  segmentText: { fontSize: 13, fontWeight: '700' },
  monthCalendar: { paddingTop: 10 },
  monthHeaderGrid: { flexDirection: 'row', marginBottom: 8 },
  monthDow: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600' },
  monthGrid: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 16 },
  monthCell: { width: `${100 / 7}%`, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  monthDateBubble: {
    minWidth: 31, minHeight: 31, paddingHorizontal: 3, borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center',
  },
  monthDateText: { fontSize: 15, fontWeight: '600' },
  monthDot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
  legendRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingBottom: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 7, height: 7, borderRadius: 4 },
  legendText: { fontSize: 12 },
  weekView: { gap: 10 },
  weekStrip: {
    flexDirection: 'row', padding: 4, borderRadius: 13, borderWidth: StyleSheet.hairlineWidth,
  },
  weekDate: {
    flex: 1, minHeight: 52, minWidth: 0, justifyContent: 'center', alignItems: 'center',
    paddingVertical: 6, borderRadius: 9,
  },
  weekdayLabel: { fontSize: 11, fontWeight: '600' },
  weekdayNumber: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  weekViewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  weekProgress: { flex: 1 },
  weekProgressText: { fontSize: 14, fontWeight: '600' },
  weekHeaderAction: { minHeight: 44, justifyContent: 'center', flexShrink: 1 },
  editWeek: { alignSelf: 'flex-start' },
  weekHeaderActionText: { fontSize: 14, fontWeight: '700', textAlign: 'right' },
  agendaDay: { paddingTop: 8 },
  agendaDayHeader: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, paddingBottom: 5 },
  agendaDate: { fontSize: 25, fontFamily: 'CormorantGaramond_700Bold' },
  ledgerDate: { fontSize: 16, fontWeight: '700' },
  todayLabel: { fontSize: 12, fontWeight: '600' },
  agendaEntry: { borderBottomWidth: StyleSheet.hairlineWidth },
  agendaEntryLine: { flexDirection: 'row', alignItems: 'center' },
  agendaEntryLink: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10,
    minHeight: 60, paddingVertical: 9,
  },
  activityIcon: { width: 32, height: 32, borderRadius: 9, justifyContent: 'center', alignItems: 'center' },
  agendaEntryText: { flex: 1, minWidth: 0, gap: 3 },
  entryTitle: { fontSize: 16, fontWeight: '700' },
  entryMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 9, rowGap: 3 },
  entryDetail: { fontSize: 14 },
  entryStatus: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  emptyAgenda: { gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  raceActions: { gap: 8, paddingBottom: 12 },
  workoutOptionsButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  workoutActions: { borderTopWidth: StyleSheet.hairlineWidth },
  workoutActionRow: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 6,
  },
  workoutActionText: { flex: 1, fontSize: 15, fontWeight: '600' },
  disclosureButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 44, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth, gap: 8,
  },
  disclosureLabel: { flex: 1, fontSize: 14, fontWeight: '600' },
  weekDetails: { gap: 8, paddingBottom: 12 },
});
