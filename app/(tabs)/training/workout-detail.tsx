import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';

import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import InfoButton from '../../../src/components/shared/InfoButton';
import { useColors } from '../../../src/theme/useColors';
import { radiusTokens, spacingTokens, typographyTokens } from '../../../src/theme/tokens';
import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { activityTypeFromScheduledSession } from '../../../src/utils/activityCompletion';
import { displayLabel } from '../../../src/utils/displayLabels';
import { parseYMD, toYMD } from '../../../src/utils/calendarEngine';
import { canStartScheduledWorkout, scheduledWorkoutSetup, scheduledWorkoutStatus, scheduledWorkoutSummary } from '../../../src/utils/todayTraining';
import { TrainingBrief, TrainingBriefAction, TrainingBriefLink, trainingIcon } from '../../../src/components/today/training-brief';
import { useScheduledSessionSelectionStore } from '../../../src/store/scheduledSessionSelectionStore';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { StrengthWorkoutIntention } from '../../../src/components/strength/StrengthWorkoutCards';
import type { StrengthSession } from '../../../src/types/strength';
import { formatPrescriptionWithSets } from '../../../src/utils/prescriptionFormat';
import { mapEquipmentType } from '../../../src/utils/strengthSession';
import { exerciseEffortTarget } from '../../../src/utils/strengthWorkoutIntent';

type DetailRow = { label: string; value: string } | { label: 'Main set'; strength: StrengthSession };

function line(label: string, value: string | undefined | null): DetailRow | null {
  if (!value) return null;
  return { label, value };
}

function StrengthMainSet({ session }: { session: StrengthSession }) {
  const C = useColors();
  const { width, fontScale } = useWindowDimensions();
  const stackDose = width < 340 || fontScale >= 1.35;

  return (
    <View style={styles.mainSet}>
      <View style={styles.mainSetHeader}>
        <Text accessibilityRole="header" style={[styles.label, { color: C.text }]}>Main set</Text>
        <Text style={[styles.label, { color: C.textMuted }]}>
          {session.exercises.length} {session.exercises.length === 1 ? 'exercise' : 'exercises'}
        </Text>
      </View>
      <View style={[styles.exerciseList, { backgroundColor: C.card, borderColor: C.border }]}>
        {session.exercises.map((exercise, index) => {
          const [min, max] = exercise.repRange;
          const fallbackReps = min === max ? `${min} reps` : `${min}–${max} reps`;
          const dose = formatPrescriptionWithSets(exercise.sets, exercise.repScheme, fallbackReps);
          const effort = exerciseEffortTarget({ plannedRpe: exercise.rpe }, session.goal);

          return (
            <View key={`${exercise.exerciseId}-${index}`} style={[
              styles.exerciseRow,
              stackDose && styles.stackedExerciseRow,
              index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator },
            ]}>
              <Text style={[styles.exerciseName, { color: C.text }]}>{exercise.exercise.name}</Text>
              <View style={!stackDose && styles.alignedDose}>
                {dose ? <Text style={[styles.dose, !stackDose && styles.rightAligned, { color: C.text }]}>{dose}</Text> : null}
                {effort ? <Text style={[styles.effort, !stackDose && styles.rightAligned, { color: C.textMuted }]}>
                  Target RPE {effort.rpe}
                </Text> : null}
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default function ScheduledWorkoutDetailScreen() {
  const C = useColors();
  const router = useRouter();
  const { scheduledSessionId, projectedDate, projectedTitle } = useLocalSearchParams<{
    scheduledSessionId?: string;
    projectedDate?: string;
    projectedTitle?: string;
  }>();
  const weekPlan = useWeekPlan();
  const scheduled = useScheduledSessions(weekPlan);
  const selectForDate = useScheduledSessionSelectionStore(state => state.selectForDate);
  const units = useSettingsStore(state => state.units);
  const session = scheduledSessionId ? scheduled.getSessionById(scheduledSessionId) : null;
  const projectionDate = typeof projectedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(projectedDate)
    ? parseYMD(projectedDate) : null;
  const projected = !scheduledSessionId && typeof projectedTitle === 'string' && projectedTitle.trim()
    && projectionDate && toYMD(projectionDate) === projectedDate
    ? { title: projectedTitle, date: projectionDate } : null;
  const workout = session?.richWorkout ?? null;
  const strength = session?.strengthSession;
  const hasStrengthExercises = !!strength?.exercises.length;
  const activityType = activityTypeFromScheduledSession(session);
  const setupSession = session?.status === 'missed' ? { ...session, status: 'today' as const } : session;
  const workoutSetup = setupSession ? scheduledWorkoutSetup(setupSession) : null;
  const distanceMiles = session?.distanceMiles ?? workout?.targetDistance;
  const distance = distanceMiles && distanceMiles > 0
    ? units === 'metric' ? `${(distanceMiles * 1.609344).toFixed(2)} km` : `${distanceMiles.toFixed(2)} mi`
    : null;

  const rows: DetailRow[] = session ? [
    line('Training phase', session.trainingPhase),
    line('Training focus', session.trainingFocus),
    line('Purpose', session.purpose),
    line('Estimated duration', session.durationMinutes > 0 ? `${session.durationMinutes} min` : null),
    line('Estimated distance', distance),
    line('Training target', session.runWalk || hasStrengthExercises ? null : session.target),
    line('Warm-up', session.runWalk ? `${session.runWalk.warmupMinutes} minutes comfortable walking` : session.warmup ?? workout?.warmup.instructions),
    strength?.exercises.length ? { label: 'Main set', strength } satisfies DetailRow :
      line('Main set', session.runWalk ? `Repeat ${session.runWalk.rounds} times: run ${Math.round(session.runWalk.runSeconds / 60 * 10) / 10} min, walk ${Math.round(session.runWalk.walkSeconds / 60 * 10) / 10} min.` : session.mainSet ?? workout?.mainSet.map(segment => segment.instructions).join(' ')),
    line('Cool-down', session.runWalk ? `${session.runWalk.cooldownMinutes} minutes easy walking` : session.cooldown ?? workout?.cooldown.instructions),
    line('Target RPE', hasStrengthExercises ? null : session.rpeTarget ?? (workout ? `${workout.rpeRange[0]}-${workout.rpeRange[1]}` : null)),
    line('Pace guidance', session.runWalk ? `${session.runWalk.pace} effort. Use broad estimates only until your history supports tighter ranges.` : session.paceTarget ?? workout?.paceGuidance.targetPace),
    line('Heart-rate guidance', session.hrTarget ?? (workout ? `Zone ${workout.hrZoneTarget}` : null)),
    line('Talk test', session.runWalk ? 'You should be able to speak in short sentences during run portions and fully recover during walks.' : null),
    line('Terrain', session.activityType === 'run' || session.activityType === 'run_walk' ? 'Prefer predictable footing. Keep hills easy unless hills are prescribed.' : null),
    line('Treadmill equivalent', session.activityType === 'run' || session.activityType === 'run_walk' ? 'Use the same time and effort. Add a gentle 0.5-1% incline only if it keeps the effort controlled.' : null),
    line('Confidence', session.runWalk ? 'Limited-history pace guidance: effort, RPE, and talk test are primary.' : workout?.paceGuidance.description),
  ].filter(row => row !== null) : [];

  function logWorkout() {
    if (!session || !setupSession || !canStartScheduledWorkout(setupSession)) return;
    router.push({ pathname: '/(tabs)/activity/manual',
      params: { scheduledSessionId: session.scheduledSessionId, activityType, mode: 'complete' },
    });
  }

  function startWorkout() {
    if (!session || !workoutSetup) return;
    if (session.date !== scheduled.todayYMD) selectForDate(scheduled.todayYMD, session.scheduledSessionId);
    router.push(workoutSetup);
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader title="Workout details" onBack={() =>
        router.canGoBack() ? router.back() : router.navigate('/(tabs)/dashboard')}
        right={session ? <InfoButton term={workout?.type ?? session.activityType} /> : undefined} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {projected ? (
          <TrainingBrief
            label="Training plan · Preview"
            title={projected.title}
            meta={projected.date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
            note="Workout details will be available in the scheduled week."
            icon="calendar-outline"
          />
        ) : !session ? (
          <TrainingBrief label="Training plan" title="Workout unavailable" icon="calendar-outline"
            meta="This workout is no longer in the current plan. Check Calendar for the latest schedule.">
            <TrainingBriefAction label="Open calendar" onPress={() => router.navigate('/(tabs)/calendar')} />
          </TrainingBrief>
        ) : (
          <>
            <TrainingBrief
              label={`${displayLabel(session.activityType)} · ${scheduledWorkoutStatus(session)}`}
              title={session.title}
              meta={scheduledWorkoutSummary(session)}
              note={session.adaptationReason}
              icon={trainingIcon(session.activityType)}
            >
              {session.completedActivityId ? (
                <TrainingBriefAction label="View activity" onPress={() => router.push({
                  pathname: '/(tabs)/activity/[activityId]', params: { activityId: session.completedActivityId! },
                })} />
              ) : session.activityType === 'race' ? (
                <TrainingBriefAction label="Open race in Calendar" onPress={() => router.navigate('/(tabs)/calendar')} />
              ) : setupSession && canStartScheduledWorkout(setupSession) ? (
                <>
                  {workoutSetup ? (
                    <>
                      <TrainingBriefAction label="Open workout setup" onPress={startWorkout} />
                      <TrainingBriefLink label="Log a completed workout" onPress={logWorkout} />
                    </>
                  ) : <TrainingBriefAction label="Log a completed workout" onPress={logWorkout} />}
                  {session.activityType === 'mobility' ? <TrainingBriefLink label="Browse mobility workouts" onPress={() =>
                    router.push({ pathname: '/(tabs)/strength', params: { section: 'mobility' } })} /> : null}
                </>
              ) : null}
            </TrainingBrief>
            {session.strengthSession && <StrengthWorkoutIntention
              purpose={session.strengthSession.goal}
              exercises={session.strengthSession.exercises.map(exercise => ({
                plannedRpe: exercise.rpe,
                repScheme: exercise.repScheme,
                equipmentType: mapEquipmentType(exercise.exercise.equipment),
              }))}
            />}
            <View style={styles.plan}>
              <Text accessibilityRole="header" style={[styles.heading, { color: C.text }]}>Session plan</Text>
              {rows.map(item => 'strength' in item ? <StrengthMainSet key={item.label} session={item.strength} /> : (
                <View key={item.label} style={[styles.row, { borderBottomColor: C.separator }]}>
                  <Text style={[styles.label, { color: C.textMuted }]}>{item.label}</Text>
                  <Text style={[styles.body, { color: C.text }]}>{item.value}</Text>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: spacingTokens.space5, paddingBottom: 120, width: '100%', maxWidth: 640, alignSelf: 'center' },
  plan: { marginTop: spacingTokens.space6 },
  heading: { fontSize: typographyTokens.sizes.sectionTitle, fontWeight: typographyTokens.weights.bold },
  row: { paddingVertical: spacingTokens.space3, gap: spacingTokens.space1, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { fontSize: typographyTokens.sizes.caption, fontWeight: typographyTokens.weights.bold },
  body: { fontSize: typographyTokens.sizes.cardTitle },
  mainSet: { gap: spacingTokens.space2, paddingVertical: spacingTokens.space3 },
  mainSetHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacingTokens.space2 },
  exerciseList: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radiusTokens.lg },
  exerciseRow: {
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacingTokens.space3,
    paddingHorizontal: spacingTokens.space3, paddingVertical: spacingTokens.space3,
  },
  stackedExerciseRow: { flexDirection: 'column', gap: spacingTokens.space1 },
  exerciseName: { flexShrink: 1, fontSize: typographyTokens.sizes.cardTitle, fontWeight: typographyTokens.weights.medium },
  alignedDose: { maxWidth: '48%' },
  rightAligned: { textAlign: 'right' },
  dose: {
    fontSize: typographyTokens.sizes.cardTitle, fontWeight: typographyTokens.weights.medium,
    fontVariant: typographyTokens.variants.tabular,
  },
  effort: { marginTop: spacingTokens.space1, fontSize: typographyTokens.sizes.caption },
});
