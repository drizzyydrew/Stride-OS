import { useProAccess } from '../../../src/hooks/useProAccess';
import { requireProAccess } from '../../../src/lib/pro-access';
import ProAccessNotice from '../../../src/components/subscription/ProAccessNotice';
import ExerciseGuidance from '../../../src/components/strength/exercise-guidance';
import StrengthCalculatorLink from '../../../src/components/strength/strength-calculator-link';
import { strengthGuidance } from '../../../src/utils/strengthGuidance';
import ExerciseMuscleTags from '../../../src/components/strength/ExerciseMuscleTags';
import WeeklyMuscleWork from '../../../src/components/strength/WeeklyMuscleWork';
import Button from '../../../src/components/ui/Button';
import CustomExercisePicker from '../../../src/components/strength/CustomExercisePicker';
import SaveWorkoutTemplateControl from '../../../src/components/strength/SaveWorkoutTemplateControl';
import StrengthSetEditor from '../../../src/components/strength/StrengthSetEditor';
import { GoalAction } from '../../../src/components/goals/GoalLifecycleCard';
import { captureOwnerLease, ownerLeaseIsCurrent, getLocalDataOwner } from '../../../src/lib/localDataOwner';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';

import {
  activeStrengthElapsedSeconds,
  useActiveStrengthSessionStore,
  type EquipmentType,
} from '../../../src/store/activeStrengthSessionStore';
import type { ActiveSetEntry, ActiveStrengthExercise } from '../../../src/utils/strengthSession';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { confirmStrengthCompletionSaved, useStrengthStore } from '../../../src/store/strengthStore';
import { useAthleteStore } from '../../../src/store/athleteStore';
import { useColors } from '../../../src/theme/useColors';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import { LAYOUT } from '../../../src/constants/layout';
import { endStrengthLiveActivity } from '../../../src/lib/strengthLiveActivity';
import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { summarizeStrengthSession } from '../../../src/utils/strengthSummary';
import { completedExercisesFromActiveSession, strengthHeartRateRecording } from '../../../src/utils/strengthPersistence';
import { categoryFromScheduledType, classifySubstitution } from '../../../src/utils/substitution';
import { warmupForSession, type WarmupSessionKind } from '../../../src/utils/warmupProtocols';
import ExerciseAdjustment from '../../../src/components/strength/ExerciseAdjustment';
import {
  StrengthActiveHeader, StrengthCarryForward, StrengthExerciseDisclosure, StrengthExerciseTarget,
  useStrengthExerciseDisclosure,
} from '../../../src/components/strength/StrengthWorkoutCards';
import DisclosureBody from '../../../src/components/ui/DisclosureBody';
import { prepareStrengthFinish, releaseStrengthFinish } from '../../../src/lib/strengthStepBridge';
import { exerciseEffortTarget } from '../../../src/utils/strengthWorkoutIntent';
import {
  endStrideWatchWorkout,
  pauseStrideWatchWorkout,
  resumeStrideWatchWorkout,
} from '../../../modules/stride-watch-connectivity/src';

function warmupKind(scheduledCategory: string | undefined): WarmupSessionKind {
  if (scheduledCategory === 'mobility') return 'mobility';
  if (scheduledCategory === 'rest') return 'active_recovery';
  return 'strength_general';
}

export default function CustomStrengthSessionScreen() {
  const access = useProAccess('custom-workouts');
  const [showMembership,setShowMembership]=useState(false);
  const paidActionBusy=useRef(false);
  const C = useColors();
  const router = useRouter();
  const finishing = useRef(false);
  const [savingWorkout, setSavingWorkout] = useState(false);
  const { units } = useSettingsStore();
  const weightUnit: 'lb' | 'kg' = units === 'imperial' ? 'lb' : 'kg';
  const weekPlan = useWeekPlan();
  const scheduled = useScheduledSessions(weekPlan);
  const manualLog = useStrengthStore(state => state.manualLog);
  const fatigueScore = useAthleteStore(state => state.fatigueScore);
  const currentWeek = useAthleteStore(state => state.currentWeek);

  const session = useActiveStrengthSessionStore(state => state.session);
  const pause = useActiveStrengthSessionStore(state => state.pause);
  const goToExercise = useActiveStrengthSessionStore(state => state.goToExercise);
  const resume = useActiveStrengthSessionStore(state => state.resume);
  const completionRequestedAt = useActiveStrengthSessionStore(state => state.completionRequestedAt);
  const clearCompletionRequest = useActiveStrengthSessionStore(state => state.clearCompletionRequest);
  const clearSession = useActiveStrengthSessionStore(state => state.clearSession);
  const addExercise = useActiveStrengthSessionStore(state => state.addExercise);
  const removeExercise = useActiveStrengthSessionStore(state => state.removeExercise);
  const reorderExercise = useActiveStrengthSessionStore(state => state.reorderExercise);
  const skipExercise = useActiveStrengthSessionStore(state => state.skipExercise);
  const addSet = useActiveStrengthSessionStore(state => state.addSet);
  const removeSet = useActiveStrengthSessionStore(state => state.removeSet);
  const duplicateSet = useActiveStrengthSessionStore(state => state.duplicateSet);
  const editSet = useActiveStrengthSessionStore(state => state.editSet);
  const toggleSetWarmup = useActiveStrengthSessionStore(state => state.toggleSetWarmup);
  const toggleSetCompleted = useActiveStrengthSessionStore(state => state.toggleSetCompleted);

  const [elapsed, setElapsed] = useState(() => activeStrengthElapsedSeconds(session));
  const editorLease=useRef(captureOwnerLease());
  const [selectMode,setSelectMode]=useState(false);
  const [selectedIds,setSelectedIds]=useState<string[]>([]);
  const [actionsOpen,setActionsOpen]=useState(false);
  const [groupStatus,setGroupStatus]=useState('');
  const [warmupOpen, setWarmupOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const disclosure = useStrengthExerciseDisclosure(session?.workoutInstanceId ?? '');

  useEffect(() => {
    const tick = () => setElapsed(activeStrengthElapsedSeconds(useActiveStrengthSessionStore.getState().session));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(()=>getLocalDataOwner()?.onInvalidated(()=>{setSelectMode(false);setSelectedIds([]);setActionsOpen(false);}),[]);

  useEffect(() => {
    if (!completionRequestedAt || session?.source !== 'custom') return;
    clearCompletionRequest();
    void finish();
    // The native request is one-shot and Finish reads the latest synchronized sets.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completionRequestedAt, session?.workoutInstanceId]);

  const groupLabels=useMemo(()=>{const labels=new Map<string,string>();const counts={superset:0,circuit:0};for(const exercise of session?.exercises??[]){const g=exercise.group;if(g&&!labels.has(g.id)){counts[g.kind]++;labels.set(g.id,`${g.kind==='superset'?'Superset':'Circuit'} ${counts[g.kind]}`);}}return labels;},[session?.exercises]);

  const isCustom = Boolean(session && session.source === 'custom');
  const warmup = useMemo(() => warmupForSession(warmupKind(session?.scheduledCategory)), [session?.scheduledCategory]);

  if (!isCustom || !session) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: C.bg }]}>
        <View style={styles.empty}>
          <Text style={[styles.title, { color: C.text }]}>No active custom workout</Text>
          <Text style={{ color: C.textMuted, textAlign: 'center', marginTop: 8 }}>
            Open Custom workouts to build a session or start a saved workout.
          </Text>
          <TouchableOpacity style={{ marginTop: 16 }} onPress={() => router.replace('/(tabs)/strength/saved-workouts')}>
            <Text style={{ color: C.primary, fontWeight: '800' }}>Open custom workouts</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // `session` is narrowed non-null by the guard above, but function
  // declarations below (called later, from onPress handlers) don't retain
  // that narrowing — a stable non-null local does.
  const activeSession = session;

  function pauseSession() {
    pause();
    pauseStrideWatchWorkout().catch(() => undefined);
  }

  function resumeSession() {
    resume();
    resumeStrideWatchWorkout().catch(() => undefined);
  }

  function currentEditor() {
    const current=useActiveStrengthSessionStore.getState().session;
    const lease=captureOwnerLease();return ownerLeaseIsCurrent(editorLease.current)&&!!lease&&lease.ownerUserId===editorLease.current?.ownerUserId&&ownerLeaseIsCurrent(lease)&&current?.workoutInstanceId===activeSession.workoutInstanceId&&current.source==='custom';
  }
  function groupSelected(kind:'superset'|'circuit'|null) {
    void paidAction(()=>{
    if(!currentEditor())return;const selected=useActiveStrengthSessionStore.getState().session!.exercises.filter(ex=>selectedIds.includes(ex.id)&&!ex.skipped).map(ex=>ex.id);
    if(kind&&(selected.length<2||kind==='superset'&&selected.length!==2)){setGroupStatus('Select two available exercises for a superset, or two or more for a circuit.');return;}
    useActiveStrengthSessionStore.getState().groupExercises(selected,kind);
    setGroupStatus(kind?`${kind==='superset'?'Superset':'Circuit'} saved. Complete and record each set separately.`:'Selected exercise groups removed.');setActionsOpen(false);setSelectedIds([]);setSelectMode(false);
    });
  }
  function makeDropSet() {
    void paidAction(()=>{
    if(!currentEditor()||selectedIds.length!==1)return;const exercise=useActiveStrengthSessionStore.getState().session!.exercises.find(ex=>ex.id===selectedIds[0]&&!ex.skipped);if(!exercise){setGroupStatus('Choose an available exercise for a drop set.');return;}useActiveStrengthSessionStore.getState().addDropSet(exercise.id);
    setGroupStatus('Drop-set stage added to that exercise. Enter an appropriate lower load; no stage is marked complete.');setActionsOpen(false);setSelectedIds([]);setSelectMode(false);
    });
  }

  async function paidAction(action:()=>void) {
    if(paidActionBusy.current||!currentEditor())return;
    paidActionBusy.current=true;
    try { await requireProAccess('custom-workouts'); if(currentEditor()) action(); }
    catch(error) { if(currentEditor()) { setShowMembership(true);setGroupStatus(error instanceof Error?error.message:'Membership could not be verified. Your workout was kept.'); } }
    finally { paidActionBusy.current=false; }
  }

  function pauseAndExit() {
    if (activeSession.status === 'active' && currentEditor()) pauseSession();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/strength');
  }

  function cancel() {
    Alert.alert(
      'End custom workout?',
      'Ending now discards the session without saving it to history.',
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
  }

  async function finish() {
    if (finishing.current) return;
    const lease = captureOwnerLease();
    if (!lease) {
      Alert.alert('Workout kept', 'Unlock the original account and retry Finish.');
      return;
    }
    finishing.current = true;
    setSavingWorkout(true);
    try {
      await prepareStrengthFinish(activeSession.workoutInstanceId);
      const snapshot = useActiveStrengthSessionStore.getState().session;
      if (!ownerLeaseIsCurrent(lease) || snapshot?.workoutInstanceId !== activeSession.workoutInstanceId) return;
      const endedAt = Date.now();
      const summary = summarizeStrengthSession({
        exercises: snapshot.exercises, rpeByExercise: snapshot.rpeByExercise,
        durationSeconds: activeStrengthElapsedSeconds(snapshot, endedAt),
      });
      if (summary.completedSets + summary.warmupSetsCount === 0) {
        Alert.alert('Nothing logged yet', 'Complete at least one set before finishing, or end without saving.');
        return;
      }
      const scheduledSession = snapshot.scheduledSessionId ? scheduled.getSessionById(snapshot.scheduledSessionId) : null;
      const substitution = scheduledSession
        ? classifySubstitution({
          scheduledCategory: categoryFromScheduledType(snapshot.scheduledCategory ?? scheduledSession.activityType),
          actualCategory: 'strength',
          intentMatch: categoryFromScheduledType(snapshot.scheduledCategory ?? scheduledSession.activityType) === 'strength',
        })
        : null;
      const completionKey = 'custom_' + snapshot.workoutInstanceId;
      const partial = snapshot.exercises.some(exercise => exercise.skipped
        || exercise.setEntries.some(set => !set.completed && !set.isWarmup));
      manualLog({
        completionKey,
        workoutInstanceId: snapshot.workoutInstanceId,
        templateId: snapshot.templateId,
        scheduledSessionId: snapshot.scheduledSessionId,
        sessionType: scheduledSession?.strengthSession?.sessionType ?? 'full_body',
        goal: scheduledSession?.strengthSession?.goal ?? 'maintenance',
        week: Math.max(1, currentWeek),
        plannedDuration: snapshot.plannedDurationMin,
        actualDuration: Math.max(1, summary.durationMinutes),
        ...strengthHeartRateRecording(snapshot, endedAt),
        exercises: completedExercisesFromActiveSession(
          snapshot.exercises, 'custom', snapshot.completedExerciseIds, snapshot.rpeByExercise, snapshot.loadByExercise,
        ),
        overallRpe: summary.averageRpe ?? undefined,
        notes: `Custom Workout · ${snapshot.workoutName}`,
        source: scheduledSession ? 'generated' : 'manual',
        completionClassification: partial && (!substitution || substitution.classification === 'completed_as_prescribed')
          ? 'partial' : substitution?.classification,
      }, fatigueScore);
      const activityId = await confirmStrengthCompletionSaved(completionKey, lease);
      if (!ownerLeaseIsCurrent(lease) || useActiveStrengthSessionStore.getState().session?.workoutInstanceId !== activeSession.workoutInstanceId) return;
      endStrengthLiveActivity().catch(console.warn);
      endStrideWatchWorkout().catch(() => undefined);
      clearSession();
      router.replace({ pathname: '/(tabs)/activity/[activityId]', params: { activityId, justSaved: 'new' } });
    } catch (error) {
      if (ownerLeaseIsCurrent(lease)) Alert.alert('Workout kept', error instanceof Error ? error.message : 'Retry Finish to confirm the save.');
    } finally {
      void releaseStrengthFinish(activeSession.workoutInstanceId).catch(console.warn);
      finishing.current = false;
      setSavingWorkout(false);
    }
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader
        eyebrow="CUSTOM WORKOUT"
        title={session.workoutName}
        onBack={pauseAndExit}
        titleNumberOfLines={2}
      />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: LAYOUT.tabBarHeight + 40 }]} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
        <StrengthActiveHeader session={session} elapsed={elapsed} busy={savingWorkout}
          onPauseResume={session.status === 'active' ? pauseSession : resumeSession} onFinish={() => { void finish(); }} />
        <View style={[styles.progressCard, { backgroundColor: C.card, borderColor: C.border }]}>
          <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
            <Text style={[styles.progress, { color: C.text }]}>{session.exercises.filter(e => !e.skipped).length} exercises added</Text>
            <View style={{flexDirection:'row',gap:8}}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={selectMode?'Finish selecting exercises':'Select exercises'} onPress={()=>{if(!access.allowed){setShowMembership(true);return;}setSelectMode(value=>!value);setSelectedIds([]);setActionsOpen(false);}} style={styles.secondaryButton}><Text style={[styles.secondaryText,{color:C.primary}]}>{selectMode?'Done':'Select'}</Text></TouchableOpacity>
              {selectMode&&selectedIds.length?<TouchableOpacity accessibilityRole="button" accessibilityLabel="More actions for selected exercises" onPress={()=>setActionsOpen(value=>!value)} style={styles.secondaryButton}><Ionicons name="ellipsis-horizontal" size={22} color={C.primary}/></TouchableOpacity>:null}
            </View>
          </View>
          {showMembership&&!access.allowed?<ProAccessNotice access={access} title="Workout groups and templates are part of Pro"/>:null}
          <DisclosureBody open={actionsOpen && access.allowed} style={{gap: 8, marginTop: 12}}>
            <Text style={{color:C.textMuted,fontSize:13}}>{selectedIds.length} selected. Superset pairs two exercises; a circuit can contain two or more. A drop set is a sequence within one exercise.</Text>
            {selectedIds.length>=2?<><GoalAction label="Make superset" disabled={selectedIds.length!==2} secondary onPress={()=>groupSelected('superset')}/><GoalAction label="Make circuit" secondary onPress={()=>groupSelected('circuit')}/></>:<GoalAction label="Add drop-set stage" secondary onPress={makeDropSet}/>}
            <GoalAction label="Remove selected groups" secondary onPress={()=>groupSelected(null)}/>
          </DisclosureBody>
          {groupStatus?<Text accessibilityRole="alert" style={{color:C.textMuted,fontSize:13,lineHeight:19,marginTop:8}}>{groupStatus}</Text>:null}
        </View>

        {warmup.items.length > 0 ? (
          <StrengthExerciseDisclosure title={warmup.title} summary={warmup.durationMinutes + ' min'}
            open={warmupOpen} onToggle={() => setWarmupOpen(value => !value)}>
            {warmup.items.map(item => <Text key={item} style={[styles.instructions, { color: C.textMuted }]}>• {item}</Text>)}
          </StrengthExerciseDisclosure>
        ) : null}

        <Text style={[styles.eyebrow, styles.flowLabel, { color: C.textDim }]}>EXERCISES</Text>
        {session.exercises.map((exercise, index) => {
          const done = exercise.setEntries.length > 0 && exercise.setEntries.every(set => set.completed);
          const isOpen = disclosure.isOpen(exercise.id, done || !!exercise.skipped);
          return <ExerciseCard
            key={exercise.id}
            exercise={exercise}
            workoutId={session.workoutInstanceId}
            index={index}
            total={session.exercises.length}
            C={C}
            weightUnit={weightUnit}
            status={exercise.skipped ? 'Skipped' : done ? 'Completed' : index === session.currentExerciseIndex ? 'Current' : undefined}
            open={isOpen}
            onToggle={() => {
              disclosure.toggle(exercise.id, done || !!exercise.skipped);
              if (!isOpen && !done && !exercise.skipped && currentEditor()) goToExercise(index);
            }}
            groupLabel={exercise.group ? groupLabels.get(exercise.group.id) : undefined}
            selectMode={selectMode}
            selected={selectedIds.includes(exercise.id)}
            onSelect={()=>{if(!exercise.skipped&&currentEditor())setSelectedIds(ids=>ids.includes(exercise.id)?ids.filter(id=>id!==exercise.id):[...ids,exercise.id]);}}
            onAddSet={() => addSet(exercise.id)}
            onDuplicateSet={setId => duplicateSet(exercise.id, setId)}
            onRemoveSet={setId => removeSet(exercise.id, setId)}
            onEditSet={(setId, patch) => editSet(exercise.id, setId, patch)}
            onToggleWarmup={setId => toggleSetWarmup(exercise.id, setId)}
            onToggleCompleted={setId => toggleSetCompleted(exercise.id, setId)}
            onRemoveExercise={() => removeExercise(exercise.id)}
            onSkipExercise={() => skipExercise(exercise.id, !exercise.skipped)}
            onReorder={direction => { void paidAction(() => reorderExercise(exercise.id, direction)); }}
          />;
        })}

        <Button label={pickerOpen ? 'Close exercise library' : 'Add exercise'} variant="secondary"
          onPress={() => setPickerOpen(open => !open)} />
        <DisclosureBody open={pickerOpen} style={[styles.summaryCard, { backgroundColor: C.card, borderColor: C.border, marginTop: 8 }]}>
          <CustomExercisePicker key={session.workoutInstanceId} onAdd={input => {
            if (currentEditor()) { addExercise(input); setPickerOpen(false); }
          }} />
        </DisclosureBody>
        <View style={{ gap: 12, marginTop: 14 }}>
          <WeeklyMuscleWork />
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: optionsOpen }}
            onPress={() => setOptionsOpen(open => !open)} style={styles.optionsToggle}>
            <Text style={[styles.secondaryText, { color: C.text }]}>Workout options</Text>
            <Ionicons name={optionsOpen ? 'chevron-up' : 'chevron-down'} size={17} color={C.textMuted} accessible={false} />
          </TouchableOpacity>
          <DisclosureBody open={optionsOpen} style={{ gap: 10 }}>
            <SaveWorkoutTemplateControl key={session.workoutInstanceId} session={session} />
            <StrengthCalculatorLink />
            <Button label={session.status === 'active' ? 'Pause and exit' : 'Exit workout'} variant="secondary"
              onPress={pauseAndExit} />
            <Button label="Discard workout" variant="tertiary" onPress={cancel} />
          </DisclosureBody>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

function ExerciseCard({
  exercise, workoutId, index, total, C, weightUnit, selectMode, selected, onSelect, groupLabel,
  open, onToggle, status,
  onAddSet, onDuplicateSet, onRemoveSet, onEditSet, onToggleWarmup, onToggleCompleted,
  onRemoveExercise, onSkipExercise, onReorder,
}: {
  exercise: ActiveStrengthExercise;
  workoutId: string;
  index: number;
  total: number;
  C: ReturnType<typeof useColors>;
  weightUnit: 'lb' | 'kg';
  open: boolean;
  onToggle: () => void;
  status?: 'Skipped' | 'Completed' | 'Current';
  selectMode:boolean; selected:boolean; onSelect:()=>void; groupLabel?:string;
  onAddSet: () => void;
  onDuplicateSet: (setId: string) => void;
  onRemoveSet: (setId: string) => void;
  onEditSet: (setId: string, patch: Partial<Omit<ActiveSetEntry, 'id'>>) => void;
  onToggleWarmup: (setId: string) => void;
  onToggleCompleted: (setId: string) => void;
  onRemoveExercise: () => void;
  onSkipExercise: () => void;
  onReorder: (direction: 'up' | 'down') => void;
}) {
  const effort = exerciseEffortTarget(exercise);
  return (
    <StrengthExerciseDisclosure title={exercise.name} status={status}
      summary={[exercise.equipmentType, groupLabel].filter(Boolean).join(' · ')}
      open={open} onToggle={onToggle}
      tools={selectMode ? <TouchableOpacity accessibilityRole="checkbox" accessibilityLabel={`Select ${exercise.name}`}
        accessibilityState={{ checked: selected, disabled: !!exercise.skipped }} disabled={exercise.skipped}
        onPress={onSelect} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={24} color={C.primary} />
      </TouchableOpacity> : undefined}>
      <View style={styles.exerciseHeader}>
        <View style={{ flex: 1 }}><ExerciseMuscleTags exercise={exercise} /></View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Move exercise up" onPress={() => onReorder('up')} disabled={index === 0} hitSlop={6}>
          <Ionicons name="chevron-up" size={18} color={index === 0 ? C.textDim : C.text} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Move exercise down" onPress={() => onReorder('down')} disabled={index === total - 1} hitSlop={6}>
          <Ionicons name="chevron-down" size={18} color={index === total - 1 ? C.textDim : C.text} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={exercise.skipped ? 'Undo skip' : 'Skip exercise'} onPress={onSkipExercise} hitSlop={6}>
          <Ionicons name={exercise.skipped ? 'refresh-outline' : 'play-skip-forward-outline'} size={18} color={C.textDim} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove exercise" onPress={onRemoveExercise} hitSlop={6}>
          <Ionicons name="close-circle-outline" size={20} color={C.critical} />
        </TouchableOpacity>
      </View>
      {!exercise.skipped ? (
        <>
          <StrengthExerciseTarget exercise={exercise} />
          <StrengthCarryForward exercise={exercise} workoutId={workoutId} weightUnit={weightUnit} />
          <ExerciseGuidance key={`${exercise.id}:${exercise.name}`} content={strengthGuidance({ id: exercise.canonicalExerciseId, name: exercise.name,
            equipment: exercise.equipment }, exercise.notes)} />
          <StrengthSetEditor sets={exercise.setEntries} workoutId={workoutId}
            exerciseId={exercise.id} targetRpe={effort?.rpe} equipmentType={exercise.equipmentType} weightUnit={weightUnit}
            onAdd={onAddSet} onDuplicate={onDuplicateSet} onRemove={onRemoveSet} onEdit={onEditSet}
            onToggleWarmup={onToggleWarmup} onToggleCompleted={onToggleCompleted} />
          <ExerciseAdjustment exercise={exercise} workoutInstanceId={workoutId} showMuscleTags={false} />
        </>
      ) : null}
    </StrengthExerciseDisclosure>
  );
}

const styles = StyleSheet.create({
  optionsToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 14 },
  safe: { flex: 1 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  title: { fontSize: 24, fontFamily: 'CormorantGaramond_700Bold' },
  timer: { fontSize: 16, fontWeight: '900' },
  content: { paddingHorizontal: 18 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  progressCard: { borderWidth: 1, borderRadius: 16, padding: 15, marginBottom: 18 },
  progress: { fontSize: 14, fontWeight: '900' },
  secondaryButton: { minHeight: 42, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  secondaryText: { fontSize: 12, fontWeight: '800' },
  exerciseCard: { borderRadius: 14, borderWidth: 1, padding: 14, marginBottom: 10 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  exerciseName: { fontSize: 16, fontWeight: '900' },
  meta: { fontSize: 12, lineHeight: 18, marginTop: 3 },
  instructions: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, padding: 8, marginTop: 6 },
  setIndex: { width: 16, fontSize: 11, fontWeight: '800' },
  setInput: { flex: 1, minHeight: 34, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, fontSize: 12 },
  addSetButton: { marginTop: 8, minHeight: 38, borderRadius: 9, borderWidth: 1, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, marginTop: 10, fontSize: 14 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 11, fontWeight: '700' },
  completeButton: { minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  completeText: { fontSize: 13, fontWeight: '900' },
  summaryCard: { borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  flowLabel: { marginBottom: 12 },
  finishButton: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4, marginBottom: 12 },
});
