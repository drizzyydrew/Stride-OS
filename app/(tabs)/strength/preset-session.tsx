import { strengthGuidance } from '../../../src/utils/strengthGuidance';
import StrengthCalculatorLink from '../../../src/components/strength/strength-calculator-link';
import ExerciseGuidance from '../../../src/components/strength/exercise-guidance';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { usePageSafeAreaInsets as useSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';

import {
  activeStrengthElapsedSeconds,
  useActiveStrengthSessionStore,
} from '../../../src/store/activeStrengthSessionStore';
import { confirmStrengthCompletionSaved, useStrengthStore } from '../../../src/store/strengthStore';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../../src/lib/localDataOwner';
import { useAthleteStore } from '../../../src/store/athleteStore';
import {
  endStrengthLiveActivity,
  strengthLiveActivitySessionId,
  updateStrengthLiveActivity,
} from '../../../src/lib/strengthLiveActivity';
import { useColors } from '../../../src/theme/useColors';
import PickerWheel from '../../../src/components/ui/PickerWheel';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import { LAYOUT } from '../../../src/constants/layout';
import { displayLabels } from '../../../src/utils/displayLabels';
import { getStrengthPresetWorkout } from '../../../src/constants/strengthBank';
import { warmupForSession, warmupKindForCategory } from '../../../src/utils/warmupProtocols';
import { completedExercisesFromActiveSession, strengthHeartRateRecording } from '../../../src/utils/strengthPersistence';
import { useSettingsStore } from '../../../src/store/settingsStore';
import StrengthSetEditor from '../../../src/components/strength/StrengthSetEditor';
import ExerciseAdjustment from '../../../src/components/strength/ExerciseAdjustment';
import { formatPrescriptionWithSets } from '../../../src/utils/prescriptionFormat';
import { prepareStrengthFinish, releaseStrengthFinish } from '../../../src/lib/strengthStepBridge';
import { exerciseEffortTarget } from '../../../src/utils/strengthWorkoutIntent';
import { summarizeStrengthSession } from '../../../src/utils/strengthSummary';
import {
  StrengthActiveHeader, StrengthCarryForward, StrengthExerciseDisclosure, StrengthExerciseTarget,
  StrengthWorkoutIntention, useStrengthExerciseDisclosure,
} from '../../../src/components/strength/StrengthWorkoutCards';
import {
  endStrideWatchWorkout,
  pauseStrideWatchWorkout,
  resumeStrideWatchWorkout,
} from '../../../modules/stride-watch-connectivity/src';

export default function PresetStrengthSessionScreen() {
  const C = useColors();
  const router = useRouter();
  const finishing = useRef(false);
  const [savingWorkout, setSavingWorkout] = useState(false);
  const insets = useSafeAreaInsets();
  const session = useActiveStrengthSessionStore(state => state.session);
  const { units } = useSettingsStore();
  const weightUnit: 'lb' | 'kg' = units === 'imperial' ? 'lb' : 'kg';
  const pause = useActiveStrengthSessionStore(state => state.pause);
  const resume = useActiveStrengthSessionStore(state => state.resume);
  const setExerciseRpe = useActiveStrengthSessionStore(state => state.setExerciseRpe);
  const setExerciseLoad = useActiveStrengthSessionStore(state => state.setExerciseLoad);
  const goToExercise = useActiveStrengthSessionStore(state => state.goToExercise);
  const skipExercise = useActiveStrengthSessionStore(state => state.skipExercise);
  const addExercise = useActiveStrengthSessionStore(state => state.addExercise);
  const substituteExercise = useActiveStrengthSessionStore(state => state.substituteExercise);
  const addSet = useActiveStrengthSessionStore(state => state.addSet);
  const removeSet = useActiveStrengthSessionStore(state => state.removeSet);
  const duplicateSet = useActiveStrengthSessionStore(state => state.duplicateSet);
  const editSet = useActiveStrengthSessionStore(state => state.editSet);
  const toggleSetWarmup = useActiveStrengthSessionStore(state => state.toggleSetWarmup);
  const toggleSetCompleted = useActiveStrengthSessionStore(state => state.toggleSetCompleted);
  const completionRequestedAt = useActiveStrengthSessionStore(state => state.completionRequestedAt);
  const clearCompletionRequest = useActiveStrengthSessionStore(state => state.clearCompletionRequest);
  const clearSession = useActiveStrengthSessionStore(state => state.clearSession);
  const manualLog = useStrengthStore(state => state.manualLog);
  const fatigueScore = useAthleteStore(state => state.fatigueScore);
  const currentWeek = useAthleteStore(state => state.currentWeek);
  const [elapsed, setElapsed] = useState(() => activeStrengthElapsedSeconds(session));
  const [rpePickerExerciseId, setRpePickerExerciseId] = useState<string | null>(null);
  const [exerciseChangeName, setExerciseChangeName] = useState('');
  const [warmupOpen, setWarmupOpen] = useState(false);
  const purpose = session?.source === 'preset' ? getStrengthPresetWorkout(session.workoutId)?.trainingPurpose ?? 'strength' : 'strength';
  const disclosure = useStrengthExerciseDisclosure(session?.workoutInstanceId ?? '');

  useEffect(() => {
    const tick = () => setElapsed(activeStrengthElapsedSeconds(useActiveStrengthSessionStore.getState().session));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const current = session?.exercises[session.currentExerciseIndex] ?? null;
  const next = session?.exercises[session.currentExerciseIndex + 1] ?? null;
  const overallRpe = useMemo(() => session ? summarizeStrengthSession({
    exercises: session.exercises,
    rpeByExercise: session.rpeByExercise,
    durationSeconds: elapsed,
  }).averageRpe ?? undefined : undefined, [elapsed, session]);

  // No per-preset warmupProtocol content exists in the static bank yet — this
  // is the "fill the gap" fallback the utility is designed for, keyed off the
  // preset's own categories (upper/lower/full-body/runner strength etc.).
  const warmup = useMemo(() => {
    const presetWorkout = session?.source === 'preset' ? getStrengthPresetWorkout(session.workoutId) : null;
    const categories = presetWorkout?.categories ?? [];
    const preferred = categories.find(category => category !== 'recommended') ?? categories[0];
    return warmupForSession(warmupKindForCategory('strength', preferred));
  }, [session]);

  useEffect(() => {
    if (!session || session.source !== 'preset' || !current) return;
    updateStrengthLiveActivity({
      workoutName: session.workoutName,
      sessionId: strengthLiveActivitySessionId(session),
      sessionSource: 'preset',
      elapsedSeconds: elapsed,
      currentExercise: current.name,
      nextExercise: next?.name ?? '',
      setsCompleted: session.completedExerciseIds.length,
      totalSets: session.exercises.length,
      isPaused: session.status === 'paused',
      prescription: formatPrescriptionWithSets(current.sets, current.repScheme, current.reps),
      loadDisplay: session.loadByExercise[current.id] || (current.equipment.includes('bodyweight') ? 'Bodyweight' : 'Load not set'),
      progressLabel: `${session.completedExerciseIds.length}/${session.exercises.length} exercises`,
    }).catch(console.warn);
  }, [current, elapsed, next, session]);

  const saveAndFinish = async () => {
    if (finishing.current || session?.source !== 'preset') return;
    const lease = captureOwnerLease();
    if (!lease) {
      Alert.alert('Workout kept', 'Unlock the original account and retry Finish.');
      return;
    }
    finishing.current = true;
    setSavingWorkout(true);
    try {
      await prepareStrengthFinish(session.workoutInstanceId);
      const snapshot = useActiveStrengthSessionStore.getState().session;
      if (!ownerLeaseIsCurrent(lease) || snapshot?.workoutInstanceId !== session.workoutInstanceId) return;
      if (!snapshot.exercises.some(exercise => !exercise.skipped && exercise.setEntries.some(set => set.completed))) {
        Alert.alert('Nothing logged yet', 'Complete at least one set before saving.');
        return;
      }
      const endedAt = Date.now();
      const durationSeconds = activeStrengthElapsedSeconds(snapshot, endedAt);
      const exercises = completedExercisesFromActiveSession(
        snapshot.exercises, 'preset', snapshot.completedExerciseIds, snapshot.rpeByExercise, snapshot.loadByExercise,
      );
      const summary = summarizeStrengthSession({
        exercises: snapshot.exercises, rpeByExercise: snapshot.rpeByExercise, durationSeconds,
      });
      const completionKey = 'preset_' + snapshot.workoutId + '_' + snapshot.startedAt;
      manualLog({
        completionKey,
        workoutInstanceId: snapshot.workoutInstanceId,
        sessionType: 'full_body',
        goal: 'maintenance',
        week: Math.max(1, currentWeek),
        plannedDuration: snapshot.plannedDurationMin,
        actualDuration: Math.max(1, summary.durationMinutes),
        ...strengthHeartRateRecording(snapshot, endedAt),
        exercises,
        overallRpe: summary.averageRpe ?? undefined,
        notes: `Preset Workout · ${snapshot.workoutName}`,
        source: 'preset',
        completionClassification: exercises.some(exercise => exercise.skipped || exercise.sets.some(set => !set.completed && !set.isWarmup))
          ? 'partial' : snapshot.exercises.some(exercise => exercise.substitutedFromId || exercise.modifiedTargets) ? 'modified' : undefined,
        presetId: snapshot.workoutId,
        workoutName: snapshot.workoutName,
      }, fatigueScore);
      const activityId = await confirmStrengthCompletionSaved(completionKey, lease);
      if (!ownerLeaseIsCurrent(lease) || useActiveStrengthSessionStore.getState().session?.workoutInstanceId !== snapshot.workoutInstanceId) return;
      endStrengthLiveActivity().catch(console.warn);
      endStrideWatchWorkout().catch(() => undefined);
      clearSession();
      router.replace({ pathname: '/(tabs)/activity/[activityId]', params: { activityId, justSaved: 'new' } });
    } catch (error) {
      if (ownerLeaseIsCurrent(lease)) Alert.alert('Workout kept', error instanceof Error ? error.message : 'Retry Finish to confirm the save.');
    } finally {
      void releaseStrengthFinish(session.workoutInstanceId).catch(console.warn);
      finishing.current = false;
      setSavingWorkout(false);
    }
  };

  const cancel = () => Alert.alert(
    'End preset workout?',
    'Ending now discards the active session. It does not modify the preset or any Training Block Workout.',
    [
      { text: 'Keep Workout', style: 'cancel' },
      {
        text: 'End Without Saving',
        style: 'destructive',
        onPress: () => {
          endStrengthLiveActivity().catch(console.warn);
          endStrideWatchWorkout().catch(() => undefined);
          clearSession();
          router.replace('/(tabs)/strength' as never);
        },
      },
    ],
  );

  useEffect(() => {
    if (!completionRequestedAt || !session || session.source !== 'preset') return;
    clearCompletionRequest();
    saveAndFinish();
    // The native App Intent sets a one-shot store request. The save action uses
    // the current hydrated session snapshot and then clears the active session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completionRequestedAt, session?.source]);

  const pauseSession = () => {
    pause();
    pauseStrideWatchWorkout().catch(() => undefined);
  };

  const resumeSession = () => {
    resume();
    resumeStrideWatchWorkout().catch(() => undefined);
  };

  if (!session || session.source !== 'preset') {
    // A session exists, but it's a Training Block Workout, not a preset —
    // this screen has nothing to render for it. Never a dead end: offer to
    // discard the mismatched session, not just "go elsewhere."
    const mismatched = session && session.source !== 'preset' ? session : null;
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: C.bg }]}>
        <View style={styles.empty}>
          <Text style={[styles.title, { color: C.text }]}>No active preset workout</Text>
          {mismatched ? (
            <Text style={{ color: C.textMuted, textAlign: 'center', marginBottom: 12 }}>
              {mismatched.workoutName} is active from Training Block Workouts instead.
            </Text>
          ) : null}
          <TouchableOpacity onPress={() => router.replace('/(tabs)/strength' as never)}>
            <Text style={{ color: C.primary, fontWeight: '800' }}>Open Preset Library</Text>
          </TouchableOpacity>
          {mismatched ? (
            <TouchableOpacity
              style={{ marginTop: 16 }}
              onPress={() => Alert.alert(
                'Discard active session?',
                `This ends ${mismatched.workoutName} without saving it.`,
                [
                  { text: 'Keep It', style: 'cancel' },
                  {
                    text: 'Discard',
                    style: 'destructive',
                    onPress: () => {
                      endStrengthLiveActivity().catch(console.warn);
                      endStrideWatchWorkout().catch(() => undefined);
                      clearSession();
                    },
                  },
                ],
              )}
            >
              <Text style={{ color: C.critical, fontWeight: '800' }}>Discard {mismatched.workoutName}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader
        eyebrow="ACTIVE PRESET WORKOUT"
        title={session.workoutName}
        onBack={() => router.back()}
        titleNumberOfLines={2}
      />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: LAYOUT.tabBarHeight + Math.max(insets.bottom, 16) + 28 },
        ]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        <StrengthActiveHeader session={session} elapsed={elapsed} busy={savingWorkout}
          onPauseResume={session.status === 'active' ? pauseSession : resumeSession} onFinish={saveAndFinish} />
        <StrengthWorkoutIntention purpose={purpose} exercises={session.exercises} />
        {warmup.items.length > 0 ? (
          <StrengthExerciseDisclosure title={warmup.title} summary={warmup.durationMinutes + ' min'}
            open={warmupOpen} onToggle={() => setWarmupOpen(value => !value)}>
            {warmup.items.map(item => <Text key={item} style={[styles.instructions, { color: C.textMuted }]}>• {item}</Text>)}
          </StrengthExerciseDisclosure>
        ) : null}
        <Text style={[styles.eyebrow, styles.flowLabel, { color: C.textDim }]}>EXERCISE-BY-EXERCISE FLOW</Text>
        <StrengthCalculatorLink />
        {session.exercises.map((exercise, index) => {
          const done = session.completedExerciseIds.includes(exercise.id)
            || (exercise.setEntries.length > 0 && exercise.setEntries.every(set => set.completed));
          const selected = index === session.currentExerciseIndex && !done;
          const isOpen = disclosure.isOpen(exercise.id, done || !!exercise.skipped);
          const effort = exerciseEffortTarget(exercise, purpose);
          return (
            <StrengthExerciseDisclosure key={exercise.id} title={exercise.name}
              summary={formatPrescriptionWithSets(exercise.sets, exercise.repScheme, exercise.reps) + ' · ' + displayLabels(exercise.equipment)}
              status={exercise.skipped ? 'Skipped' : done ? 'Completed' : selected ? 'Current' : undefined}
              open={isOpen} onToggle={() => {
                disclosure.toggle(exercise.id, done || !!exercise.skipped);
                if (!isOpen && !done && !exercise.skipped) goToExercise(index);
              }}>
              {exercise.skipped ? <TouchableOpacity style={[styles.rpeButton, { backgroundColor: C.cardAlt }]}
                onPress={() => skipExercise(exercise.id, false)}><Text style={[styles.secondaryText, { color: C.text }]}>Undo skip</Text></TouchableOpacity> : <>
                  <StrengthExerciseTarget exercise={exercise} purpose={purpose} />
                  <StrengthCarryForward exercise={exercise} workoutId={session.workoutInstanceId} weightUnit={weightUnit} />
                  <ExerciseGuidance key={`${exercise.id}:${exercise.name}`} content={strengthGuidance({ name: exercise.name, equipment: exercise.equipment }, exercise.notes)} />
                  <TextInput
                    value={session.loadByExercise[exercise.id] ?? ''}
                    onChangeText={value => setExerciseLoad(exercise.id, value)}
                    placeholder="Load used, e.g. 45 lb or Bodyweight"
                    placeholderTextColor={C.textDim}
                    style={[styles.input, { color: C.text, borderColor: C.border, backgroundColor: C.bg }]}
                  />
                  <TouchableOpacity style={[styles.rpeButton, { backgroundColor: C.cardAlt }]} onPress={() => setRpePickerExerciseId(exercise.id)}>
                    <Text style={[styles.secondaryText, { color: C.text }]}>RPE</Text>
                    <Text style={[styles.rpeValue, { color: C.primary }]}>{session.rpeByExercise[exercise.id] ?? 'Set effort'}</Text>
                  </TouchableOpacity>
                  <ExerciseAdjustment exercise={exercise} workoutInstanceId={session.workoutInstanceId} />
                  <StrengthSetEditor
                    sets={exercise.setEntries}
                    workoutId={session.workoutInstanceId} exerciseId={exercise.id} targetRpe={effort?.rpe}
                    equipmentType={exercise.equipmentType}
                    weightUnit={weightUnit}
                    onAdd={() => addSet(exercise.id)}
                    onDuplicate={setId => duplicateSet(exercise.id, setId)}
                    onRemove={setId => removeSet(exercise.id, setId)}
                    onEdit={(setId, patch) => editSet(exercise.id, setId, patch)}
                    onToggleWarmup={setId => toggleSetWarmup(exercise.id, setId)}
                    onToggleCompleted={setId => toggleSetCompleted(exercise.id, setId)}
                  />
                  <TouchableOpacity
                    style={[styles.rpeButton, { backgroundColor: C.cardAlt }]}
                    onPress={() => skipExercise(exercise.id, !exercise.skipped)}
                  >
                    <Text style={[styles.secondaryText, { color: exercise.skipped ? C.primary : C.textMuted }]}>
                      {exercise.skipped ? 'Undo Skip' : 'Skip Exercise'}
                    </Text>
                  </TouchableOpacity>
                  <TextInput
                    value={exerciseChangeName}
                    onChangeText={setExerciseChangeName}
                    placeholder="Add or substitute exercise"
                    placeholderTextColor={C.textDim}
                    style={[styles.input, { color: C.text, borderColor: C.border, backgroundColor: C.bg }]}
                  />
                  <View style={styles.actions}>
                    <TouchableOpacity
                      style={[styles.secondaryButton, { borderColor: C.border }]}
                      disabled={!exerciseChangeName.trim()}
                      onPress={() => {
                        addExercise({ name: exerciseChangeName.trim(), equipmentType: 'other' });
                        setExerciseChangeName('');
                      }}
                    >
                      <Text style={[styles.secondaryText, { color: C.text }]}>Add Exercise</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.secondaryButton, { borderColor: C.border }]}
                      disabled={!exerciseChangeName.trim()}
                      onPress={() => {
                        substituteExercise(exercise.id, { name: exerciseChangeName.trim(), equipmentType: 'other' });
                        setExerciseChangeName('');
                      }}
                    >
                      <Text style={[styles.secondaryText, { color: C.text }]}>Substitute This</Text>
                    </TouchableOpacity>
                  </View>
              </>}
            </StrengthExerciseDisclosure>
          );
        })}
        <View style={[styles.summaryCard, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.exerciseName, { color: C.text }]}>Volume Summary</Text>
          <Text style={[styles.meta, { color: C.textMuted }]}>
            {session.exercises.reduce((total, exercise) => total + exercise.sets, 0)} prescribed sets · Overall RPE {overallRpe ?? 'not recorded'}
          </Text>
          <Text style={[styles.instructions, { color: C.textMuted }]}>
            Cool down with easy movement and save when the session reflects what you completed.
          </Text>
        </View>
        <TouchableOpacity style={[styles.secondaryButton, { borderColor: C.critical, marginTop: 12 }]} onPress={cancel}>
          <Text style={[styles.secondaryText, { color: C.critical }]}>Discard workout</Text>
        </TouchableOpacity>
      </ScrollView>
      <PickerWheel
        visible={rpePickerExerciseId !== null}
        title="Exercise RPE"
        values={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]}
        selectedValue={rpePickerExerciseId ? session.rpeByExercise[rpePickerExerciseId] ?? 7 : 7}
        formatValue={value => `RPE ${value}`}
        onClose={() => setRpePickerExerciseId(null)}
        onConfirm={value => {
          if (rpePickerExerciseId) setExerciseRpe(rpePickerExerciseId, value);
          setRpePickerExerciseId(null);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { fontSize: 24, fontFamily: 'CormorantGaramond_700Bold' },
  timer: { fontSize: 16, fontWeight: '900' },
  content: { paddingHorizontal: 18 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  progressCard: { borderWidth: 1, borderRadius: 16, padding: 15, marginBottom: 18 },
  progress: { fontSize: 14, fontWeight: '900' },
  progressTrack: { height: 7, borderRadius: 4, marginTop: 10, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  secondaryButton: { minHeight: 42, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  secondaryText: { fontSize: 12, fontWeight: '800' },
  exerciseCard: { borderRadius: 14, padding: 14, marginBottom: 10 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  exerciseName: { fontSize: 16, fontWeight: '900' },
  meta: { fontSize: 12, lineHeight: 18, marginTop: 3 },
  instructions: { fontSize: 12, lineHeight: 18, marginTop: 8 },
  detailLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1, marginTop: 10 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, marginTop: 12, fontSize: 14 },
  rpeButton: { minHeight: 44, borderRadius: 10, paddingHorizontal: 12, marginTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rpeValue: { fontSize: 13, fontWeight: '900' },
  completeButton: { minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  completeText: { fontSize: 13, fontWeight: '900' },
  summaryCard: { borderWidth: 1, borderRadius: 14, padding: 14, marginTop: 6 },
  warmupCard: { marginBottom: 24 },
  flowLabel: { marginBottom: 12 },
  finishButton: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
});
