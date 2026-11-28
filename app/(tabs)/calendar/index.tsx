import FeatureTourScrollView from '../../../src/components/featureTour/FeatureTourScrollView';
import { LegacyBackControl } from '../../../src/components/layout/NavigationEscape';
import { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePageSafeAreaInsets as useSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { GoalAction } from '../../../src/components/goals/GoalLifecycleCard';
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
import { calendarDayStatus, calendarActivityIcon, CALENDAR_STATUS_LABEL, scheduledWeekProgress } from '../../../src/utils/calendarPresentation';

type CalendarEntry = BaseCalendarEntry & { raceId?: string; raceOutcome?: string; raceArchiveKey?: string };

type CalendarView = 'month' | 'week' | 'day';
type CalendarAction = { text: string; onPress: () => void };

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
  return date.toLocaleDateString('en-US', { weekday: 'long' });
}

function formatFriendlyDate(dateYMD: string): string {
  const [y, m, d] = dateYMD.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1)
    .toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

// Mon-first template index (0=Mon…6=Sun) for a JS Date (0=Sun…6=Sat).
function templateIndexFor(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function weekBadge(mw: MacroWeek | null): { label: string; kind: 'race' | 'taper' | 'deload' } | null {
  if (!mw) return null;
  if (mw.isRaceWeek) return { label: 'RACE WEEK', kind: 'race' };
  if (mw.isTaper)    return { label: 'TAPER',     kind: 'taper' };
  if (mw.isDeload)   return { label: 'DELOAD',    kind: 'deload' };
  return null;
}

function entrySummary(entry: CalendarEntry): string {
  if (entry.target) return entry.target;
  if (entry.workout) {
    const workout = entry.workout as any;
    const ratio = workout.intervals
      ? `${workout.intervals.workLabel} run / ${workout.intervals.restLabel}`
      : `Zone ${workout.hrZoneTarget}`;
    return `${workout.durationMinutes} min · ${ratio} · RPE ${workout.rpeRange?.[0] ?? 3}-${workout.rpeRange?.[1] ?? 4}`;
  }
  if (entry.session) {
    return `${entry.session.targetDuration} min · ${displayLabel(entry.session.sessionType)} · ${entry.session.exercises.length} exercises`;
  }
  return entry.summary ?? displayLabel(entry.type);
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
    // richWeek.workouts and the detail route are Monday-indexed, while the
    // canonical calendar window begins on Sunday.
    const dayIndex = (parseYMD(entryDateYMD).getDay() + 6) % 7;
    return {
      pathname: '/(tabs)/training/[dayIndex]',
      params: { dayIndex: String(dayIndex) },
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
  useFeatureTour('calendar', targetId => {
    if (targetId === 'calendar.week') setView('week');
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

  function entriesForDate(date: Date): { entries: CalendarEntry[]; macroWeek: MacroWeek | null; beforeStart: boolean } {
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
  const STATE_COLOR: Record<string,string> = {
    empty:C.textMuted, rest:C.textMuted, planned:C.primary,
    completed:C.positive, missed:C.critical, partial:C.warning,
  };
  function renderStatusLegend() {
    return <View style={[styles.legendRow,{borderTopColor:C.border}]}>
      {(['planned','completed','missed','partial'] as const).map(status=><View key={status} style={styles.legendItem}>
        <View style={[styles.legendDot,{backgroundColor:STATE_COLOR[status]}]}/>
        <Text style={[styles.legendText,{color:C.textMuted}]}>{CALENDAR_STATUS_LABEL[status]}</Text>
      </View>)}
    </View>;
  }

  function changePeriod(direction: -1 | 1) {
    setOpenActions(null);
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

  function selectDate(date: Date) {
    setOpenActions(null);
    setSelectedDate(date);
    setDisplayedMonth(new Date(date.getFullYear(), date.getMonth(), 1));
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

  function renderWorkoutActions(entry: CalendarEntry) {
    const scheduledSessionId = entry.scheduledSessionId;
    if (!scheduledSessionId) return null;
    const askCoach: CalendarAction = { text: 'Discuss with AI Coach', onPress: () => router.push('/(tabs)/coach') };
    const completedActivityId = entry.completedActivityId;
    const actions: CalendarAction[] = completedActivityId || entry.completed ? [
      ...(completedActivityId && entry.status !== 'skipped' ? [{
        text: 'Edit activity',
        onPress: () => router.push({ pathname: '/(tabs)/activity/manual', params: { activityId: completedActivityId, scheduledSessionId } }),
      }] : []),
      {
        text: 'Compare planned and completed',
        onPress: () => router.push({ pathname: '/(tabs)/activity/compare', params: { scheduledSessionId } }),
      },
    ] : [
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
    ];
    return [...actions, askCoach].map(action => (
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
        <Text style={[styles.segmentText, { color: selected ? C.primary : C.textDim }]}>{label}</Text>
      </TouchableOpacity>
    );
  }

  function renderMonthView() {
    return (
      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border, padding: 14 }]}>
        <View style={styles.monthHeaderGrid}>
          {DAY_LABELS.map(label => (
            <Text key={label} style={[styles.monthDow, { color: C.textDim }]}>{label}</Text>
          ))}
        </View>
        <View style={styles.monthGrid}>
          {monthCells.map(cell => {
            const isToday = cell.date ? sameDay(cell.date, today) : false;
            const isSelected = cell.date ? sameDay(cell.date, selectedDate) : false;
            const info = cell.date ? entriesForDate(cell.date) : null;
            const state = cell.date ? rowState(cell.date, info!.entries, info!.beforeStart) : 'empty';
            const dotColor = cell.date && info!.entries.length > 0 ? STATE_COLOR[state] : 'transparent';
            return (
              <TouchableOpacity
                key={cell.key}
                style={styles.monthCell}
                accessibilityLabel={cell.date ? `${formatDayTitle(cell.date)}. ${CALENDAR_STATUS_LABEL[state]}. ${info?.entries.map(e=>e.label).join(', ') ?? ''}` : undefined}
                onPress={() => cell.date && selectDate(cell.date)}
                disabled={!cell.date}
                activeOpacity={0.75}
              >
                <View
                  style={[
                    styles.monthDateBubble,
                    {
                      backgroundColor: isSelected || isToday ? C.primaryDim : 'transparent',
                      borderColor: isSelected || isToday ? C.primary : 'transparent',
                    },
                  ]}
                >
                  <Text style={[styles.monthDateText, { color: isSelected || isToday ? C.primary : C.text }]}>
                    {cell.date ? cell.date.getDate() : ''}
                  </Text>
                </View>
                <View style={{flexDirection:'row',alignItems:'center',gap:3}}>
                  <View style={[styles.monthDot, { backgroundColor: dotColor }]} />
                  {info?.entries[0] ? <Ionicons name={calendarActivityIcon(info.entries[0].type)} size={11} color={C.textMuted}/> : null}
                  {(info?.entries.length ?? 0)>1 ? <Text style={{fontSize:9,color:C.textMuted}}>+{info!.entries.length-1}</Text> : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
        {renderStatusLegend()}
      </View>
    );
  }

  function renderWeekView() {
    const weekItems = weekDays.map(day => {
      const info  = entriesForDate(day);
      const state = rowState(day, info.entries, info.beforeStart);
      const title = info.beforeStart
        ? 'Not started yet'
        : info.entries.length > 0
          ? info.entries.map(e => e.label).join('  +  ')
          : 'Rest';
      return { day, info, state, title };
    });

    const progress = toYMD(weekStart) === toYMD(weekPlan.weekStartDate)
      ? scheduledWeekProgress(scheduled.weekSessions, todayYMD) : null;
    const loggedCount = new Set(weekItems.flatMap(item => item.info.entries)
      .filter(entry => entry.completedActivityId && entry.status !== 'skipped')
      .map(entry => entry.completedActivityId)).size;
    const badge = weekBadge(weekItems.find(i => i.info.macroWeek)?.info.macroWeek ?? null);
    const focus = weekItems.find(i => i.info.macroWeek)?.info.macroWeek?.focus;

    return (
      <FeatureTourTarget targetId="calendar.week" style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        {focus ? (
          <View style={styles.weekFocusRow}>
            <Text style={[styles.weekFocusText, { color: C.textMuted }]}>{focus}</Text>
            {badge ? (
              <View style={[styles.badge, { backgroundColor: badgeBg(badge.kind, C), borderColor: badgeFg(badge.kind, C) }]}>
                <Text style={[styles.badgeText, { color: badgeFg(badge.kind, C) }]}>{badge.label}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.weekList}>
          {weekItems.map(item => {
            const isToday = sameDay(item.day, today);
            return (
              <TouchableOpacity
                key={item.day.toISOString()}
                style={[
                  styles.weekItem,
                  {
                    backgroundColor: C.cardAlt,
                    borderColor: isToday ? C.primary : 'transparent',
                    borderLeftWidth:4, borderLeftColor:STATE_COLOR[item.state],
                    opacity: item.info.beforeStart ? 0.55 : 1,
                  },
                ]}
                onPress={() => selectDate(item.day)}
                activeOpacity={0.75}
              >
                <Text style={[styles.weekDay, { color: STATE_COLOR[item.state] }]}>
                  {item.day.toLocaleDateString('en-US', { weekday: 'short' })}
                </Text>
                <Ionicons name={calendarActivityIcon(item.info.entries[0]?.type ?? 'rest')} size={17} color={C.textMuted}/>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.weekTitle, { color: C.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                </View>
                <View style={{alignItems:'flex-end',gap:4}}>
                  <Text style={[styles.doneText,{color:STATE_COLOR[item.state]}]}>{CALENDAR_STATUS_LABEL[item.state]}</Text>
                  {isToday ? <Text style={[styles.todayBadgeText,{color:C.primary}]}>TODAY</Text> : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {renderStatusLegend()}
        {activityStatus === 'ready' && progress && progress.planned > 0 ? (
          <View style={[styles.weekProgress, { borderTopColor: C.border }]}>
            <Text style={[styles.weekProgressText, { color: C.textMuted }]}>
              Weekly progress · {progress.completed} of {progress.planned} planned sessions complete
            </Text>
            {progress.due > 0 && progress.due !== progress.planned ? (
              <Text style={[styles.weekProgressText, { color: C.textMuted }]}>{progress.completed} of {progress.due} due through today</Text>
            ) : null}
            <View style={[styles.progressTrack, { backgroundColor: C.border }]}>
              <View style={[styles.progressFill, { backgroundColor: C.primary, width: `${Math.round((progress.completed / progress.planned) * 100)}%` }]} />
            </View>
          </View>
        ) : loggedCount > 0 ? (
          <Text style={[styles.weekProgressText, { color: C.textMuted }]}>{loggedCount === 1 ? '1 workout logged' : `${loggedCount} workouts logged`} this week</Text>
        ) : null}
      </FeatureTourTarget>
    );
  }

  function renderDayView() {
    const isToday   = sameDay(selectedDate, today);
    const isFuture  = toYMD(selectedDate) > todayYMD;
    const monthShort = selectedDate.toLocaleDateString('en-US', { month: 'short' });
    const info  = entriesForDate(selectedDate);
    const state = rowState(selectedDate, info.entries, info.beforeStart);
    const isCurrentWeek = info.macroWeek && weekPlan.metadata.currentWeek > 0 && info.macroWeek.weekNumber === weekPlan.metadata.currentWeek;

    return (
      <FeatureTourTarget targetId="calendar.day" style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.dayMeta, { color: C.textDim }]}>{monthShort} {selectedDate.getDate()} · {selectedDate.getFullYear()}</Text>
        <Text style={[styles.dayTitle, { color: C.text }]}>{formatDayTitle(selectedDate)}</Text>

        {info.beforeStart ? (
          <View style={[styles.summaryBox, { backgroundColor: C.cardAlt }]}>
            <Text style={[styles.futureText, { color: C.textMuted }]}>
              Your plan hasn't started yet{weekPlan.metadata.startsOn ? ` — it begins ${formatFriendlyDate(weekPlan.metadata.startsOn)}.` : '.'}
            </Text>
          </View>
        ) : info.entries.length === 0 ? (
          <View style={[styles.summaryBox, { backgroundColor: C.cardAlt }]}>
            <Text style={[styles.futureText, { color: C.textMuted }]}>Rest day. No structured session planned.</Text>
            {restDays.some(day => day.date === toYMD(selectedDate)) ? (
              <Text style={[styles.futureText, { color: C.text }]}>Rest day completed</Text>
            ) : isToday && (
              <TouchableOpacity accessibilityRole="button" onPress={() => {
                if (trainingDay().date === toYMD(selectedDate)) acknowledgeRestDay();
              }} style={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 12, marginTop: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12 }}>
                <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>Mark rest day complete</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          info.entries.map((entry, i) => {
            const actionKey = `${entry.date}:${entry.scheduledSessionId ?? entry.completedActivityId ?? i}`;
            const actionsOpen = openActions === actionKey;
            return <View
              key={`${entry.type}-${i}`}
              style={[styles.summaryBox, { backgroundColor: C.cardAlt }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <TouchableOpacity
                  style={{ flex: 1 }}
                  onPress={() => {
                    setOpenActions(null);
                    handleEntryPress(entry, toYMD(selectedDate));
                  }}
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={entry.label}
                >
                  <Text style={[styles.summaryLabel, { color: C.textDim }]}>
                    {entry.type === 'race' ? 'RACE DAY' : displayLabel(entry.type).toUpperCase()}
                  </Text>
                  <Text style={[styles.dayEntryTitle, { color: C.text }]}>{entry.label}</Text>
                  {entry.workout ? (
                    <Text style={[styles.futureText, { color: C.textMuted, marginTop: 4 }]}>
                      {entrySummary(entry)}
                    </Text>
                  ) : null}
                  {entry.session ? (
                    <Text style={[styles.futureText, { color: C.textMuted, marginTop: 4 }]}>{entrySummary(entry)}</Text>
                  ) : null}
                  {!entry.workout && !entry.session && entry.summary ? (
                    <Text style={[styles.futureText, { color: C.textMuted, marginTop: 4 }]}>{entry.summary}</Text>
                  ) : null}
                  {entry.designation ? (
                    <Text style={[styles.futureText, { color: C.textDim, marginTop: 4, fontWeight: '700' }]}>
                      {displayLabel(entry.designation)}
                    </Text>
                  ) : null}
                  <Text style={[styles.futureText, { color: entry.completed ? C.positive : entry.missed ? C.critical : C.textMuted, marginTop: 6, fontWeight: '700' }]}>
                    {entry.type === 'race' ? entry.raceOutcome === 'finished' ? 'Finished' : entry.raceOutcome === 'did_not_finish' ? 'Did not finish' : entry.raceOutcome === 'did_not_start' ? 'Did not start' : entry.raceOutcome === 'unavailable' ? 'Race result unavailable' : !entry.raceOutcome ? 'Loading race result…' : isFuture ? 'Upcoming' : 'No result added yet' : entry.status === 'partial' ? 'Partially completed' : entry.completed ? 'Completed' : entry.missed ? 'Missed' : isFuture ? 'Upcoming' : 'Planned'}
                  </Text>
                </TouchableOpacity>
                {entry.type !== 'race' && !!entry.scheduledSessionId && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={'Options for ' + entry.label}
                    accessibilityState={{ expanded: actionsOpen }}
                    onPress={() => setOpenActions(actionsOpen ? null : actionKey)}
                    style={styles.workoutOptionsButton}>
                    <Ionicons name={actionsOpen ? 'close' : 'ellipsis-horizontal'} size={22} color={C.textMuted} />
                  </TouchableOpacity>
                )}
              </View>
              {entry.scheduledSessionId ? (
                <DisclosureBody open={actionsOpen} style={[styles.workoutActions, { borderTopColor: C.separator }]}>
                  {actionsOpen ? renderWorkoutActions(entry) : null}
                </DisclosureBody>
              ) : null}
              {entry.type === 'race' && entry.raceId ? <View style={{ gap: 10, marginTop: 14 }}>
                <GoalAction label={entry.completed ? 'Edit race result' : 'Link a saved run'} secondary
                  onPress={() => handleEntryPress(entry, toYMD(selectedDate))} />
                {(isToday || isFuture) && !entry.completed ? <GoalAction label="Record this race" onPress={() => router.push({
                  pathname: '/(tabs)/training', params: { tab: 'active', raceId: entry.raceId! },
                } as never)} /> : null}
              </View> : null}
            </View>;
          })
        )}

        {isCurrentWeek && weekPlan.adaptations.length > 0 ? (
          <View style={[styles.summaryBox, { backgroundColor: C.cardAlt }]}>
            <Text style={[styles.summaryLabel, { color: C.textDim }]}>THIS WEEK'S ADAPTATIONS</Text>
            {weekPlan.adaptations.map((note, i) => (
              <Text key={i} style={[styles.futureText, { color: C.textMuted, marginTop: i === 0 ? 0 : 4 }]}>{note}</Text>
            ))}
          </View>
        ) : null}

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
          <Text style={[styles.headerLabel, { color: C.textDim }]}>CALENDAR</Text>
          <Text style={[styles.headerTitle, { color: C.text }]}>{formatMonth(view === 'month' ? displayedMonth : selectedDate)}</Text>
        </View>
        <View style={styles.arrowGroup}>
          <TouchableOpacity
            style={[styles.arrowButton, { backgroundColor: C.card, borderColor: C.border }]}
            onPress={() => changePeriod(-1)}
            activeOpacity={0.75}
          >
            <Text style={[styles.arrowText, { color: C.text }]}>‹</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.arrowButton, { backgroundColor: C.card, borderColor: C.border }]}
            onPress={() => changePeriod(1)}
            activeOpacity={0.75}
          >
            <Text style={[styles.arrowText, { color: C.text }]}>›</Text>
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

function badgeBg(kind: 'race' | 'taper' | 'deload', C: ReturnType<typeof useColors>): string {
  if (kind === 'race') return 'rgba(220,192,167,0.18)';
  if (kind === 'taper') return C.warningDim;
  return C.positiveDim;
}
function badgeFg(kind: 'race' | 'taper' | 'deload', C: ReturnType<typeof useColors>): string {
  if (kind === 'race') return '#DCC0A7';
  if (kind === 'taper') return C.warning;
  return C.positive;
}

const styles = StyleSheet.create({
  workoutOptionsButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  workoutActions: { marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  workoutActionRow: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 6,
  },
  workoutActionText: { flex: 1, fontSize: 15, fontWeight: '600' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  headerText: {
    flex: 1,
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '700',
    fontFamily: 'CormorantGaramond_700Bold',
  },
  arrowGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  arrowButton: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: {
    fontSize: 20,
    lineHeight: 22,
  },
  segmentWrap: {
    flexShrink: 0,
    minHeight: 54,
    flexDirection: 'row',
    gap: 4,
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    marginBottom: 14,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 11,
    fontWeight: '700',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 10,
  },
  monthHeaderGrid: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  monthDow: {
    flex: 1,
    textAlign: 'center',
    fontSize: 10,
    fontWeight: '700',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  monthCell: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    paddingVertical: 1,
    marginBottom: 4,
  },
  monthDateBubble: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthDateText: {
    fontSize: 11,
    fontWeight: '600',
  },
  monthDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 2,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 10,
  },
  weekFocusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 10,
  },
  weekFocusText: {
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  weekList: {
    gap: 6,
  },
  weekItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  weekDay: {
    width: 28,
    fontSize: 12,
    fontWeight: '700',
  },
  weekTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  doneText: {
    fontSize: 11,
    fontWeight: '700',
  },
  todayBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  todayBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  weekProgress: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
  },
  weekProgressText: {
    fontSize: 12,
    marginBottom: 8,
  },
  progressTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  dayMeta: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  dayTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 12,
  },
  dayEntryTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  summaryBox: {
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  futureText: {
    fontSize: 11,
    lineHeight: 18,
  },
});
