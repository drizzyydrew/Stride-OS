import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LegacyBackControl } from '../../../src/components/layout/NavigationEscape';

import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { useAdaptationStore } from '../../../src/store/adaptationStore';
import { useOnboardingStore } from '../../../src/store/onboardingStore';
import { colors } from '../../../src/theme/colors';
import { spacing } from '../../../src/theme/spacing';
import { FontSize, FontWeight, Radius, radiusTokens } from '../../../src/theme/tokens';
import Button from '../../../src/components/ui/Button';
import Card from '../../../src/components/ui/Card';
import { addDays as addCalendarDays, toYMD } from '../../../src/utils/calendarEngine';
import {
  MEDICAL_ADAPTATION_DISCLAIMER,
  adaptationWeekKey,
  alternativesForSession,
  canMoveScheduledWorkout,
  createAdaptationPreview,
  missedWorkoutActions,
  type AdaptationAction,
  type AdaptationReason,
  type AdaptationPreview,
  type ConfirmedAdaptation,
} from '../../../src/utils/adaptationWorkflow';
import { useProAccess } from '../../../src/hooks/useProAccess';
import ProAccessNotice from '../../../src/components/subscription/ProAccessNotice';
import { requireProAccess } from '../../../src/lib/pro-access';
import { adaptationNeedsPro } from '../../../src/utils/pro-access';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../../src/lib/localDataOwner';
import { useProfileStore } from '../../../src/store/profileStore';
import { useTrainingPlanStore } from '../../../src/store/trainingPlanStore';
import { useActivityStore } from '../../../src/store/activityStore';
import { buildSkippedActivityDraft } from '../../../src/utils/activityCompletion';
import { useScheduledSessionSelectionStore } from '../../../src/store/scheduledSessionSelectionStore';

const WEEK_REASONS: { id: AdaptationReason; label: string }[] = [
  { id: 'illness_symptoms', label: 'Illness' },
  { id: 'pain_or_injury', label: 'Pain or symptoms' },
  { id: 'unusual_fatigue', label: 'Unusual fatigue' },
  { id: 'poor_sleep', label: 'Poor sleep' },
  { id: 'travel', label: 'Travel' },
  { id: 'schedule_conflict', label: 'Schedule conflict' },
  { id: 'weather_or_logistics', label: 'Weather' },
  { id: 'missed_multiple_sessions', label: 'Missed multiple sessions' },
  { id: 'workout_too_difficult', label: 'Workout felt too difficult' },
  { id: 'fewer_training_days', label: 'Fewer training days available' },
  { id: 'move_long_run', label: 'Move long-run day' },
  { id: 'returning_after_time_off', label: 'Returning after time off' },
  { id: 'feeling_good', label: 'Feeling good — keep unchanged' },
  { id: 'only_20_minutes', label: 'Only 20 minutes available' },
  { id: 'treadmill_available', label: 'Treadmill available' },
  { id: 'unsafe_weather', label: 'Unsafe weather' },
  { id: 'no_gym_equipment', label: 'No gym equipment' },
  { id: 'dumbbells_only', label: 'Dumbbells only' },
  { id: 'no_hills_available', label: 'No hills available' },
  { id: 'lower_impact_needed', label: 'Need a lower-impact option' },
  { id: 'no_usual_location', label: 'No usual training location' },
];

const MISSED_REASONS: { id: AdaptationReason; label: string }[] = [
  { id: 'schedule_conflict', label: 'Schedule conflict' },
  { id: 'unusual_fatigue', label: 'Fatigue' },
  { id: 'pain_or_injury', label: 'Pain or symptoms' },
  { id: 'illness_symptoms', label: 'Illness' },
  { id: 'weather_or_logistics', label: 'Weather' },
  { id: 'travel', label: 'Travel' },
  { id: 'motivation', label: 'Motivation' },
  { id: 'equipment_or_location', label: 'Equipment or location issue' },
  { id: 'completed_other_activity', label: 'Completed another activity' },
  { id: 'no_reason', label: 'No reason' },
  { id: 'other', label: 'Other' },
];

const HEALTH_REASONS: { id: AdaptationReason; label: string }[] = [
  { id: 'feeling_good', label: 'Ready' },
  { id: 'low_energy', label: 'A little off' },
  { id: 'unusual_fatigue', label: 'Very fatigued' },
  { id: 'illness_symptoms', label: 'Sick' },
  { id: 'pain_or_injury', label: 'New pain or symptoms' },
  { id: 'returning_after_time_off', label: 'Returning after time off' },
];

function moveDateLabel(date: string): string {
  return new Date(date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

const ACTION_LABEL: Record<AdaptationAction, string> = {
  unchanged: 'Keep as planned',
  reduced: 'Reduce volume',
  remove_intensity: 'Remove faster work',
  convert_easy: 'Convert to easy running',
  convert_run_walk: 'Convert to run/walk',
  replace_walk: 'Replace with walking',
  replace_cycling: 'Replace with cycling',
  replace_mobility: 'Replace with mobility',
  treadmill_equivalent: 'Use treadmill equivalent',
  dumbbell_equivalent: 'Use dumbbell option',
  active_recovery: 'Replace with active recovery',
  rest: 'Rest and reassess',
  moved: 'Move within this week',
  rebuild_week: 'Rebuild remainder of week',
  replaced: 'Use recovery alternative',
  removed: 'Skip without replacement',
};

function isMissedMode(mode?: string): boolean { return mode === 'missed'; }
function isHealthMode(mode?: string): boolean { return mode === 'health'; }

export default function AdaptMyWeekScreen() {
  const router = useRouter();
  const pro = useProAccess('schedule-changes');
  const { mode, scheduledSessionId, preferredAction } = useLocalSearchParams<{
    mode?: string;
    scheduledSessionId?: string;
    preferredAction?: string;
  }>();
  const workoutMode = mode === 'workout';
  const editWeekMode = mode === 'edit-week';
  const weekEditor = !workoutMode && !editWeekMode;
  const weekPlan = useWeekPlan();
  const scheduled = useScheduledSessions(weekPlan);
  const availableDays = useOnboardingStore(state => state.data.availableDays);
  // The adaptation key must match the canonical resolver's calendar-week key,
  // even when the first actual workout is Monday rather than week-start Sunday.
  const weekKey = adaptationWeekKey(toYMD(weekPlan.weekStartDate));
  const setPreview = useAdaptationStore(state => state.setPreview);
  const confirmPreview = useAdaptationStore(state => state.confirmPreview);
  const savedPreview = useAdaptationStore(state => state.previews[weekKey]);
  const undoConfirmed = useAdaptationStore(state => state.undoConfirmed);
  const [reason, setReason] = useState<AdaptationReason>(
    isHealthMode(mode) ? 'low_energy' : 'schedule_conflict',
  );
  const initial = scheduled.getSessionById(scheduledSessionId ?? '');
  const moveCandidates = editWeekMode ? scheduled.weekSessions.filter(canMoveScheduledWorkout) : [];
  const [selectedId, setSelectedId] = useState(initial?.scheduledSessionId ?? (editWeekMode ? '' : scheduled.weekSessions.find(item => item.status === 'missed')?.scheduledSessionId ?? scheduled.weekSessions[0]?.scheduledSessionId ?? ''));
  const session = (editWeekMode
    ? moveCandidates.find(item => item.scheduledSessionId === selectedId)
    : scheduled.getSessionById(workoutMode ? scheduledSessionId ?? '' : selectedId)) ?? null;
  const latestSession = useRef(session);
  latestSession.current = session;
  useEffect(() => () => { latestSession.current = null; }, []);
  const [action, setAction] = useState<AdaptationAction>(
    workoutMode || editWeekMode || preferredAction === 'moved' ? 'moved' : 'reduced',
  );
  const [selectedMoveDate, setSelectedMoveDate] = useState<string | null>(null);
  const [review, setReview] = useState<{
    preview: AdaptationPreview;
    isCurrent: () => boolean;
  }>();
  const previewing = useRef(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [applied, setApplied] = useState<{
    change: ConfirmedAdaptation;
    previous: ConfirmedAdaptation | undefined;
    moveDate?: string;
    canUndo: () => boolean;
  }>();
  const skipping = useRef(false);
  const [skipBusy, setSkipBusy] = useState(false);
  const [skipFailed, setSkipFailed] = useState(false);
  const [filteredFromToday, setFilteredFromToday] = useState(false);
  const reasonChoices = workoutMode ? HEALTH_REASONS.filter(item => item.id !== 'feeling_good')
    : isMissedMode(mode) ? MISSED_REASONS : isHealthMode(mode) ? HEALTH_REASONS : WEEK_REASONS;

  const choices = useMemo(() => {
    if (!session) return [];
    const requests = isMissedMode(mode) ? missedWorkoutActions(session, reason) : alternativesForSession(session, reason);
    const actions = requests.map(request => request.action).filter(item => !workoutMode || item !== 'unchanged' && item !== 'removed');
    return weekEditor && !isHealthMode(mode) && canMoveScheduledWorkout(session) && !actions.includes('moved')
      ? [...actions, 'moved' as const] : actions;
  }, [mode, reason, session, weekEditor, workoutMode]);
  const previewContext = useRef('');
  previewContext.current = JSON.stringify({ weekKey, selectedId, action, reason, selectedMoveDate, availableDays,
    sessions: scheduled.weekSessions });
  const storedPreview = review?.preview === savedPreview && review?.isCurrent()
    ? savedPreview
    : undefined;
  const previewedMove = storedPreview?.overlays.find(overlay => overlay.action === 'moved' && overlay.adapted);
  const moveDate = previewedMove?.adapted?.date;
  const moveReview = !applied && storedPreview && previewedMove && moveDate
    ? { preview: storedPreview, workout: previewedMove.original, date: moveDate }
    : null;
  const unchangedSessions = moveReview
    ? scheduled.weekSessions.filter(item => moveReview.preview.unchangedSessionIds.includes(item.scheduledSessionId))
    : [];
  const alreadyOnMoveDate = unchangedSessions.filter(item => item.date === moveDate && item.activityType !== 'rest');
  const restOfWeek = unchangedSessions.filter(item => !alreadyOnMoveDate.includes(item));
  const appliedDate = applied?.moveDate;
  const updatedWeek = editWeekMode && appliedDate
    ? [...scheduled.weekSessions].sort((left, right) => left.date.localeCompare(right.date))
    : [];
  const workoutResolved = !!(session?.completedActivityId || session?.completionState);

  function skipWorkout() {
    const lease = captureOwnerLease();
    if (!lease || !session || (workoutResolved && !skipFailed) || skipping.current) return;
    const skipOwner = lease;
    const id = session.scheduledSessionId;
    const activityId = 'skipped_' + id;
    const athlete = useProfileStore.getState().activeAthleteId;
    const revision = useTrainingPlanStore.getState().revision;
    const isCurrent = () => ownerLeaseIsCurrent(lease) && useProfileStore.getState().activeAthleteId === athlete
      && useTrainingPlanStore.getState().revision === revision && latestSession.current?.scheduledSessionId === id
      && !useActivityStore.getState().activities.some(item => item.scheduledSessionId === id && item.id !== activityId);
    async function saveSkip() {
      const current = latestSession.current;
      if (!current || !isCurrent() || skipping.current) return;
      skipping.current = true;
      setSkipBusy(true);
      try {
        await useActivityStore.getState().addActivityAndPersist({ ...buildSkippedActivityDraft(current), id: activityId }, skipOwner,
          { isCurrent, onlyIfMissing: true });
        if (isCurrent()) { setSkipFailed(false); router.back(); }
      } catch (error) {
        if (isCurrent()) {
          setSkipFailed(true);
          Alert.alert('Workout skip could not be saved', error instanceof Error ? error.message : 'Try again.');
        }
      } finally {
        skipping.current = false;
        setSkipBusy(false);
      }
    }
    if (skipFailed) { void saveSkip(); return; }
    Alert.alert('Skip workout?', 'This records the workout as skipped in Training History.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Skip workout', style: 'destructive', onPress: () => { void saveSkip(); } },
    ]);
  }

  async function hideFromToday() {
    if (!session) return;
    const lease = captureOwnerLease();
    try {
      await requireProAccess('schedule-changes');
      if (!ownerLeaseIsCurrent(lease) || latestSession.current?.scheduledSessionId !== session.scheduledSessionId) return;
      useScheduledSessionSelectionStore.getState().removeFromToday(scheduled.todayYMD, session.scheduledSessionId);
      setFilteredFromToday(true);
    } catch (error) {
      if (ownerLeaseIsCurrent(lease)) Alert.alert('Plan adjustments', error instanceof Error ? error.message : 'Membership could not be verified.');
    }
  }

  async function preview() {
    if (!session || previewing.current) return;
    if (action === 'moved' && !canMoveScheduledWorkout(session)) {
      Alert.alert('Workout cannot be moved', 'Open Calendar to review its current status.');
      return;
    }
    if (action === 'moved' && (!selectedMoveDate || selectedMoveDate === session.date || selectedMoveDate < scheduled.todayYMD)) return;
    const lease = captureOwnerLease();
    const athlete = useProfileStore.getState().activeAthleteId;
    const context = previewContext.current;
    const revision = useTrainingPlanStore.getState().revision;
    const activities = useActivityStore.getState().activities;
    const confirmed = useAdaptationStore.getState().confirmed;
    const isCurrent = () => latestSession.current !== null && ownerLeaseIsCurrent(lease)
      && useProfileStore.getState().activeAthleteId === athlete && previewContext.current === context
      && useTrainingPlanStore.getState().revision === revision && useActivityStore.getState().activities === activities
      && useAdaptationStore.getState().confirmed === confirmed;
    previewing.current = true;
    setPreviewBusy(true);
    try {
      await requireProAccess('schedule-changes');
      if (!isCurrent()) {
        throw new Error('Your account, athlete, or schedule changed. Review the current week before rebuilding.');
      }
      const planStartDate = toYMD(weekPlan.weekStartDate);
      const planEnd = new Date(weekPlan.weekStartDate);
      planEnd.setDate(planEnd.getDate() + 6);
      const planEndDate = toYMD(planEnd);
      const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
      const lockedDates = Array.from({ length: 7 }, (_, index) => addCalendarDays(weekPlan.weekStartDate, index))
        .filter(date => !availableDays.includes(dayLabels[date.getDay()]))
        .map(toYMD);
      const moveToDate = action === 'moved' && selectedMoveDate && selectedMoveDate <= planEndDate
        ? selectedMoveDate
        : undefined;
      if (action === 'moved' && !moveToDate) {
        Alert.alert('Same-week move unavailable', 'This session is already at the end of the displayed week. Cross-week moves are not applied automatically.');
        return;
      }
      const requests = action === 'rebuild_week'
        ? scheduled.weekSessions
          .filter(item => item.date >= session.date && !item.completedActivityId)
          .map(item => ({
            scheduledSessionId: item.scheduledSessionId,
            action: /interval|tempo|threshold|speed/i.test(`${item.subtype} ${item.title}`)
              ? 'convert_easy' as const
              : 'rebuild_week' as const,
            reason,
          }))
        : [{ scheduledSessionId: session.scheduledSessionId, action, reason, moveToDate }];
      const next = createAdaptationPreview(
        weekKey,
        scheduled.weekSessions,
        requests,
        Date.now(),
        {
          planStartDate,
          planEndDate,
          lockedDates,
        },
      );
      const draft = action === 'rebuild_week' ? { ...next, requiresPro: 'week-rebuild' as const } : next;
      setPreview(draft);
      setReview({ preview: draft, isCurrent });
    } catch (error) {
      if (ownerLeaseIsCurrent(lease)) Alert.alert('Preview not saved', error instanceof Error ? error.message : 'Membership could not be verified.');
    } finally {
      previewing.current = false;
      setPreviewBusy(false);
    }
  }

  function confirm() {
    if (!storedPreview || !review?.isCurrent() || useAdaptationStore.getState().previews[weekKey] !== storedPreview) return;
    const previous = useAdaptationStore.getState().confirmed[weekKey];
    const lease = captureOwnerLease();
    const athlete = useProfileStore.getState().activeAthleteId;
    const revision = useTrainingPlanStore.getState().revision;
    const activities = useActivityStore.getState().activities;
    const canUndo = () => ownerLeaseIsCurrent(lease)
      && useProfileStore.getState().activeAthleteId === athlete
      && useTrainingPlanStore.getState().revision === revision
      && useActivityStore.getState().activities === activities;
    let confirmed;
    try { confirmed = confirmPreview(weekKey); }
    catch (error) { Alert.alert('Change not applied', error instanceof Error ? error.message : 'Membership could not be verified.'); return; }
    if (!confirmed) {
      Alert.alert('Review needed', 'Resolve the schedule conflicts before applying this change.');
      return;
    }
    setApplied({ change: confirmed, previous, moveDate, canUndo });
  }

  function undo() {
    if (applied?.canUndo() && undoConfirmed(applied.change, applied.previous)) {
      setApplied(undefined);
      setReview(undefined);
      return;
    }
    Alert.alert('Schedule changed', 'Open Calendar to review the latest schedule before making another change.');
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <LegacyBackControl onBack={() => router.back()} />
        <Text style={styles.headerTitle}>{moveReview ? 'Move workout' : editWeekMode ? 'Edit week' : workoutMode ? 'Adjust workout' : isMissedMode(mode) ? 'Missed Workout' : isHealthMode(mode) ? 'Not Feeling 100%' : 'Adapt My Week'}</Text>
        <View style={{ width: 48 }} />
      </View>
      <ScrollView key={moveReview ? 'move-review' : 'adjust-workout'} contentContainerStyle={styles.content}>
        {moveReview ? (
          <Animated.View entering={FadeInDown.duration(180).reduceMotion(ReduceMotion.System)} style={styles.moveReview}>
            <View>
              <Text style={styles.moveTitle} accessibilityRole="header">{moveReview.workout.title}</Text>
              {moveReview.workout.target ? <Text style={styles.copy}>{moveReview.workout.target}</Text> : null}
            </View>
            <View>
              <View style={styles.moveDateRow}>
                <Text style={styles.moveDateLabel}>Scheduled</Text>
                <Text style={styles.moveDateValue}>{moveDateLabel(moveReview.workout.date)}</Text>
              </View>
              <View style={styles.moveDateRow}>
                <Text style={styles.moveDateLabel}>Proposed</Text>
                <Text style={styles.moveDateValue}>{moveDateLabel(moveReview.date)}</Text>
              </View>
            </View>
            {alreadyOnMoveDate.length > 0 ? (
              <View style={styles.moveConflicts}>
                <Text style={styles.moveSectionTitle} accessibilityRole="header">Already on {moveDateLabel(moveReview.date)}</Text>
                {alreadyOnMoveDate.map(item => (
                  <Text key={item.scheduledSessionId} style={styles.moveDateLabel}>{item.title}</Text>
                ))}
                <Text style={styles.copy}>Moving here adds this workout to the ones already scheduled.</Text>
              </View>
            ) : null}
            {restOfWeek.length > 0 ? (
              <View>
                <Text style={styles.moveSectionTitle} accessibilityRole="header">What stays in your week</Text>
                {restOfWeek.map(item => (
                  <View key={item.scheduledSessionId} style={styles.moveDateRow}>
                    <Text style={styles.moveDateLabel}>{item.title}</Text>
                    <Text style={styles.moveDay}>{moveDateLabel(item.date)}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {moveReview.preview.conflicts.length > 0 ? (
              <View style={styles.moveConflicts}>
                <Text style={styles.moveSectionTitle} accessibilityRole="header">Choose a different date</Text>
                {moveReview.preview.conflicts.map(conflict => (
                  <Text key={`${conflict.code}:${conflict.sessionIds.join(':')}`} style={styles.moveConflictText}>
                    {conflict.message}
                  </Text>
                ))}
              </View>
            ) : (
              <Text style={styles.copy}>This move keeps the workout and its training target the same.</Text>
            )}
            <View style={styles.moveActions}>
              <Button label={alreadyOnMoveDate.length ? "Move and keep all workouts" : "Confirm move"} onPress={confirm} disabled={moveReview.preview.conflicts.length > 0} />
              <Button label="Choose another date" variant="secondary" onPress={() => setReview(undefined)} />
              {workoutMode ? <Button label="Keep scheduled date" variant="tertiary" onPress={() => router.back()} /> : null}
            </View>
          </Animated.View>
        ) : <>
        {editWeekMode && !applied ? (
          <View style={styles.moveEditor}>
            <View>
              <Text accessibilityRole="header" style={styles.moveTitle}>Choose a workout</Text>
              <Text style={styles.copy}>{moveDateLabel(toYMD(weekPlan.weekStartDate))} to {moveDateLabel(toYMD(addCalendarDays(weekPlan.weekStartDate, 6)))}</Text>
            </View>
            {moveCandidates.length === 0 ? <Text style={styles.copy}>No workouts can be moved this week.</Text> : null}
            {moveCandidates.map(item => (
              <Pressable key={item.scheduledSessionId} accessibilityRole="button"
                accessibilityState={{ selected: selectedId === item.scheduledSessionId }}
                onPress={() => {
                  setSelectedId(item.scheduledSessionId);
                  setSelectedMoveDate(null);
                }}
                style={({ pressed }) => [styles.moveWorkoutRow, { borderColor: colors.separator },
                  selectedId === item.scheduledSessionId && { backgroundColor: colors.primaryDim },
                  pressed && { opacity: 0.75 }]}>
                <Text style={[styles.moveWorkoutTitle, { color: colors.text }]}>{item.title}</Text>
                <Text style={[styles.moveDay, { color: colors.textMuted }]}>{moveDateLabel(item.date)}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {workoutMode && !applied && <Card>
          <Text style={styles.title}>{session?.title ?? 'Workout unavailable'}</Text>
          {!session ? <Text style={styles.copy}>Reopen the workout from Calendar to see its current options.</Text>
            : skipFailed ? <Button label="Retry saving skip" onPress={skipWorkout} busyLabel={skipBusy ? 'Saving skip…' : undefined} />
            : workoutResolved ? <Text style={styles.copy}>This workout already has an entry in Training History.</Text> : !applied ? (
              <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
                <Button label="Move workout" variant={action === 'moved' ? 'primary' : 'secondary'} onPress={() => setAction('moved')} />
                <Button label="Adjust effort" variant={action !== 'moved' ? 'primary' : 'secondary'} onPress={() => {
                  if (action === 'moved') { setAction('reduced'); setReason('low_energy'); }
                }} />
                <Button label="Skip workout" variant="tertiary" busyLabel={skipBusy ? 'Saving skip…' : undefined} onPress={skipWorkout} />
              </View>
            ) : null}
        </Card>}
        {(weekEditor || workoutMode && session && !workoutResolved && !applied && action !== 'moved') && <Card>
          <Text style={styles.title}>{workoutMode ? 'How are you feeling?' : isMissedMode(mode) ? 'What happened?' : 'Choose a session to adapt'}</Text>
          <Text style={styles.copy}>{isMissedMode(mode) ? 'We will not stack a missed hard workout onto the rest of your week.' : 'Review a conservative alternative before making any change.'}</Text>
          <View style={styles.chips}>
            {reasonChoices.map(item => <Pressable key={item.id} onPress={() => { setReason(item.id); if (item.id === 'feeling_good') setAction('unchanged'); }} style={[styles.chip, reason === item.id && styles.chipActive]}><Text style={[styles.chipText, reason === item.id && styles.chipTextActive]}>{item.label}</Text></Pressable>)}
          </View>
        </Card>}

        {(isHealthMode(mode) || workoutMode && session && !workoutResolved && !applied && action !== 'moved') && <Card style={styles.notice}><Text style={styles.noticeTitle}>Before changing your workout</Text><Text style={styles.noticeText}>{MEDICAL_ADAPTATION_DISCLAIMER}</Text></Card>}

        {weekEditor && <><Text style={styles.sectionTitle}>Scheduled session</Text>
        {scheduled.weekSessions.map(item => <Pressable key={item.scheduledSessionId} onPress={() => {
          if (applied) return;
          setSelectedId(item.scheduledSessionId);
          setSelectedMoveDate(null);
        }} style={[styles.session, selectedId === item.scheduledSessionId && styles.sessionActive]}><Text style={styles.sessionTitle}>{item.title}</Text><Text style={styles.sessionMeta}>{item.date} · {item.target}</Text></Pressable>)}</>}

        {session && !applied && (!workoutMode || !workoutResolved) && <>
          {(weekEditor || action !== 'moved') && <>
            <Text style={styles.sectionTitle}>Conservative option</Text>
            <View style={styles.chips}>{choices.map(item => <Pressable key={item} onPress={() => setAction(item)} style={[styles.chip, action === item && styles.chipActive]}><Text style={[styles.chipText, action === item && styles.chipTextActive]}>{ACTION_LABEL[item]}</Text></Pressable>)}</View>
          </>}
          {action === 'moved' ? (
            <View>
              <Text style={styles.sectionTitle}>New date</Text>
              <View style={styles.chips}>
                {Array.from({ length: 7 }, (_, index) => toYMD(addCalendarDays(weekPlan.weekStartDate, index)))
                  .filter(date => date !== session.date && date >= scheduled.todayYMD)
                  .sort()
                  .map(date => {
                    const workouts = scheduled.sessionsForDate(date).filter(item => item.activityType !== 'rest').length;
                    const label = workouts ? moveDateLabel(date) + ' · ' + workouts + (workouts === 1 ? ' workout' : ' workouts') : moveDateLabel(date);
                    return (
                      <Pressable
                        key={date}
                        onPress={() => setSelectedMoveDate(date)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: selectedMoveDate === date }}
                        style={[styles.chip, selectedMoveDate === date && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, selectedMoveDate === date && styles.chipTextActive]}>{label}</Text>
                      </Pressable>
                    );
                  })}
              </View>
            </View>
          ) : null}
          {weekEditor && !isHealthMode(mode) ? <Pressable onPress={() => setAction('rebuild_week')} style={[styles.chip, action === 'rebuild_week' && styles.chipActive, { marginTop: spacing.sm }]}><Text style={[styles.chipText, action === 'rebuild_week' && styles.chipTextActive]}>Rebuild the remainder of the week</Text></Pressable> : null}
          {(!editWeekMode && (weekEditor || action === 'moved')) && <Text style={styles.limitation}>Choose a date within the displayed week.</Text>}
        </>}

        {applied && <Animated.View entering={FadeInDown.duration(180).reduceMotion(ReduceMotion.System)}>
          <Card style={styles.preview}>
            <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>
              {appliedDate ? 'Workout moved to ' + moveDateLabel(appliedDate) : 'Week updated'}
            </Text>
            {updatedWeek.length ? (
              <View>
                {updatedWeek.map(item => (
                  <View key={item.scheduledSessionId} style={styles.moveDateRow}>
                    <Text style={styles.moveDateLabel}>{item.title}</Text>
                    <Text style={styles.moveDay}>{moveDateLabel(item.date)}</Text>
                  </View>
                ))}
              </View>
            ) : <Text style={styles.copy}>You can see the updated workouts in Calendar.</Text>}
            <Button label="Done" onPress={() => router.back()} />
            <Button label={appliedDate ? "Undo move" : "Undo change"} variant="tertiary" onPress={undo} />
          </Card>
        </Animated.View>}
        {!applied && storedPreview && <Animated.View entering={FadeInDown.duration(180).reduceMotion(ReduceMotion.System)}><Card style={styles.preview}>
          <Text style={styles.title}>Preview — confirm before applying</Text>
          {storedPreview.overlays.map(overlay => <View key={overlay.id} style={styles.previewRow}><Text style={styles.previewAction}>{overlay.action}</Text><Text style={styles.previewText}>{overlay.explanation}</Text>
            {overlay.adapted && overlay.original.date !== overlay.adapted.date && (
              <Text style={styles.previewText}>{overlay.original.title} · {moveDateLabel(overlay.original.date)} → {moveDateLabel(overlay.adapted.date)}</Text>
            )}
            <Text style={styles.previewText}>Training intent {overlay.intentPreserved ? 'preserved' : 'changed'}</Text></View>)}
          <Text style={[styles.previewText, { marginTop: spacing.sm }]}>Unchanged: {(storedPreview.unchangedSessionIds ?? []).length} session{(storedPreview.unchangedSessionIds ?? []).length === 1 ? '' : 's'}</Text>
          {storedPreview.conflicts.length > 0 ? storedPreview.conflicts.map(conflict => <Text key={`${conflict.code}:${conflict.sessionIds.join(':')}`} style={styles.conflict}>{conflict.message}</Text>) : <Text style={styles.ok}>No scheduling conflicts found.</Text>}
          <Button label="Apply schedule change" onPress={confirm} disabled={storedPreview.conflicts.length > 0}
            style={{ marginTop: spacing.md }} />
        </Card></Animated.View>}
        {(weekEditor || session && !workoutResolved && !applied) && <ProAccessNotice access={pro} title="Plan adjustments" />}
        {!applied && (weekEditor || session && !workoutResolved && !skipFailed) && (
          <Button label={editWeekMode ? 'Preview move' : 'Preview change'} onPress={() => { void preview(); }}
            busyLabel={previewBusy ? 'Preparing preview…' : undefined} variant={editWeekMode ? 'primary' : 'secondary'}
            disabled={action === 'moved' && !selectedMoveDate} />
        )}
        {workoutMode && !workoutResolved && !applied && session?.date === scheduled.todayYMD && (
          <Button label={filteredFromToday ? 'Hidden from Today' : 'Hide from Today'} variant="tertiary"
            disabled={filteredFromToday} onPress={() => { void hideFromToday(); }} />
        )}
        </>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  moveEditor: { gap: spacing.sm },
  moveWorkoutRow: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap',
    justifyContent: 'space-between', columnGap: spacing.md, rowGap: spacing.xs,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  moveWorkoutTitle: { flexShrink: 1, fontSize: FontSize.base, fontWeight: FontWeight.bold },
  moveReview: { gap: spacing.lg },
  moveTitle: { color: colors.text, fontFamily: 'CormorantGaramond_700Bold', fontSize: 34 },
  moveSectionTitle: { color: colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.bold, marginBottom: spacing.sm },
  moveDateRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: spacing.md, rowGap: spacing.xs, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator },
  moveDateLabel: { color: colors.textMuted, fontSize: FontSize.base, flexShrink: 1 },
  moveDateValue: { color: colors.text, fontSize: FontSize.base, fontWeight: FontWeight.bold },
  moveDay: { color: colors.textMuted, fontSize: FontSize.sm },
  moveConflicts: { backgroundColor: colors.warningDim, borderRadius: Radius.lg, padding: spacing.md, gap: spacing.xs },
  moveConflictText: { color: colors.text, lineHeight: 20 },
  moveActions: { gap: spacing.sm },
  safe: { flex: 1, backgroundColor: colors.bg }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg }, back: { color: colors.primary, fontSize: FontSize.md, fontWeight: FontWeight.bold }, headerTitle: { color: colors.text, fontSize: FontSize.lg, fontWeight: FontWeight.bold }, content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl }, title: { color: colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold }, copy: { color: colors.textMuted, marginTop: spacing.xs, lineHeight: 20 }, sectionTitle: { color: colors.text, fontSize: FontSize.md, fontWeight: FontWeight.bold, marginTop: spacing.sm }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md }, chip: { borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radiusTokens.pill }, chipActive: { backgroundColor: colors.primary, borderColor: colors.primary }, chipText: { color: colors.textMuted, fontSize: FontSize.sm }, chipTextActive: { color: colors.onPrimary, fontWeight: FontWeight.bold }, notice: { backgroundColor: colors.border }, noticeTitle: { color: colors.text, fontWeight: FontWeight.bold }, noticeText: { color: colors.textMuted, marginTop: spacing.sm, lineHeight: 20 }, session: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, borderRadius: Radius.md }, sessionActive: { borderColor: colors.primary, backgroundColor: colors.primaryDim }, sessionTitle: { color: colors.text, fontWeight: FontWeight.bold }, sessionMeta: { color: colors.textMuted, marginTop: 4, fontSize: FontSize.sm }, limitation: { color: colors.textMuted, fontSize: FontSize.sm, marginTop: spacing.md, lineHeight: 18 }, preview: { borderColor: colors.primary, borderWidth: 1 }, previewRow: { marginTop: spacing.sm }, previewAction: { color: colors.primary, fontWeight: FontWeight.bold, textTransform: 'capitalize' }, previewText: { color: colors.textMuted, marginTop: 2 }, conflict: { color: '#C2410C', marginTop: spacing.sm }, ok: { color: '#4D7C0F', marginTop: spacing.sm },
});
