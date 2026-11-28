import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import Button from '../../../src/components/ui/Button';
import ProAccessNotice from '../../../src/components/subscription/ProAccessNotice';
import StrengthWorkoutDraft from '../../../src/components/strength/StrengthWorkoutDraft';
import WeeklyMuscleWork from '../../../src/components/strength/WeeklyMuscleWork';
import { useColors } from '../../../src/theme/useColors';
import { useProAccess } from '../../../src/hooks/useProAccess';
import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { requireProAccess, hasProAccess } from '../../../src/lib/pro-access';
import { readStrengthTemplates, saveStrengthTemplate } from '../../../src/lib/strengthTemplateRepository';
import { captureOwnerLease, getLocalDataOwner, ownerLeaseIsCurrent } from '../../../src/lib/localDataOwner';
import { instantiateStrengthTemplate, makeStrengthTemplate, type SavedStrengthTemplate } from '../../../src/utils/strengthTemplates';
import { createStrengthExercise, type ActiveStrengthExercise } from '../../../src/utils/strengthSession';
import { activeSessionStoresHydrated, getConflictingActiveSession } from '../../../src/lib/activeSessionCoordinator';
import { startStrengthLiveActivity } from '../../../src/lib/strengthLiveActivity';
import { useActiveStrengthSessionStore } from '../../../src/store/activeStrengthSessionStore';
import { useStrengthStore } from '../../../src/store/strengthStore';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { useProfileStore } from '../../../src/store/profileStore';
import { setStrideWatchWorkoutContext, startStrideWatchWorkout } from '../../../modules/stride-watch-connectivity/src';

type Draft = { name: string; exercises: ActiveStrengthExercise[] };
type SavedDraft = { template: SavedStrengthTemplate; draft: Draft };

export default function SavedStrengthWorkoutsScreen() {
  const access = useProAccess('custom-workouts');
  const C = useColors();
  const router = useRouter();
  const { scheduledSessionId } = useLocalSearchParams<{ scheduledSessionId?: string }>();
  const scheduled = useScheduledSessions(useWeekPlan());
  const target = scheduledSessionId ? scheduled.getSessionById(scheduledSessionId) : null;
  const targetRef = useRef(target);
  targetRef.current = target;
  const [scope] = useState(() => captureOwnerLease());
  const [athlete] = useState(() => useProfileStore.getState().activeAthleteId);
  const units = useSettingsStore(state => state.units);
  const focused = useRef(false);
  const reads = useRef(0);
  const working = useRef(false);
  const [busy, setBusy] = useState<'save' | 'start'>();
  const [templates, setTemplates] = useState<SavedStrengthTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [saved, setSaved] = useState<SavedDraft>();
  const pending = useRef<SavedDraft | undefined>(undefined);

  const isCurrent = useCallback(() => focused.current && ownerLeaseIsCurrent(scope)
    && useProfileStore.getState().activeAthleteId === athlete, [scope, athlete]);

  const load = useCallback(async () => {
    const request = ++reads.current;
    setLoadError('');
    if (!access.allowed || !scope || !isCurrent()) {
      setTemplates([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await readStrengthTemplates(scope);
      if (isCurrent() && request === reads.current && hasProAccess('custom-workouts')) setTemplates(list);
    } catch (error) {
      if (isCurrent() && request === reads.current) setLoadError(error instanceof Error ? error.message : 'Saved workouts could not load.');
    } finally {
      if (isCurrent() && request === reads.current) setLoading(false);
    }
  }, [access.allowed, scope, isCurrent]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    void load();
    return () => {
      focused.current = false;
      reads.current++;
    };
  }, [load]));

  useEffect(() => getLocalDataOwner()?.onInvalidated(() => {
    reads.current++;
    pending.current = undefined;
    setDraft(undefined);
    setSaved(undefined);
    setTemplates([]);
    setMessage('');
    setLoadError('Account changed. Reopen Custom workouts.');
    setLoading(false);
  }), []);

  function changeDraft(change: (current: Draft) => Draft) {
    if (working.current || !isCurrent()) return;
    setMessage('');
    setDraft(current => current && change(current));
  }

  function closeDraft() {
    if (working.current) return;
    if (!draft) {
      router.back();
      return;
    }
    const close = () => {
      pending.current = undefined;
      setDraft(undefined);
      setSaved(undefined);
      setMessage('');
    };
    if (draft.exercises.length && draft !== saved?.draft) {
      Alert.alert('Leave this workout draft?', 'Save it to use it again later.', [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Leave draft', style: 'destructive', onPress: close },
      ]);
    } else close();
  }

  async function save() {
    if (!scope || !draft?.name.trim() || !draft.exercises.length || working.current || !isCurrent()) return;
    working.current = true;
    setBusy('save');
    setMessage('');
    try {
      await requireProAccess('custom-workouts');
      if (!isCurrent()) return;
      const existing = saved?.template ?? pending.current?.template;
      if (pending.current?.draft !== draft) {
        const template = makeStrengthTemplate({ exercises: draft.exercises, plannedDurationMin: 0 }, draft.name, scope.ownerUserId);
        pending.current = { draft, template: existing ? { ...template, id: existing.id, createdAt: existing.createdAt } : template };
      }
      const attempt = pending.current;
      reads.current++;
      const list = await saveStrengthTemplate(attempt.template, scope);
      if (!isCurrent()) return;
      setTemplates(list);
      setLoading(false);
      setSaved(attempt);
      pending.current = undefined;
      setMessage('Saved to your workout library.');
    } catch (error) {
      if (isCurrent()) setMessage(error instanceof Error ? error.message : 'Couldn’t save the workout. Your draft is still here.');
    } finally {
      working.current = false;
      setLoading(false);
      setBusy(undefined);
    }
  }

  async function start(template?: SavedStrengthTemplate) {
    if (!scope || !isCurrent() || working.current || (!template && !draft?.exercises.length)) return;
    working.current = true;
    setBusy('start');
    setMessage('');
    try {
      if (template) await requireProAccess('custom-workouts');
      if (!isCurrent() || (template && template.ownerUserId !== scope.ownerUserId)) return;
      const linked = targetRef.current;
      if (scheduledSessionId && (!linked || linked.scheduledSessionId !== scheduledSessionId || linked.completedActivityId
        || linked.completionState || (linked.activityType !== 'strength' && linked.activityType !== 'mobility'))) {
        setMessage('This scheduled workout changed. Reopen it from Calendar.');
        return;
      }
      if (!activeSessionStoresHydrated() || !useStrengthStore.persist.hasHydrated()) {
        setMessage('Restoring workout history. Try again in a moment.');
        return;
      }
      const current = useActiveStrengthSessionStore.getState().session;
      const conflict = getConflictingActiveSession('strength');
      if (current || conflict) {
        const route = conflict?.route ?? (current?.source === 'preset' ? '/(tabs)/strength/preset-session'
          : current?.source === 'custom' ? '/(tabs)/strength/custom-session' : '/(tabs)/strength');
        Alert.alert('A workout is already active', 'Continue or finish it before starting another workout.', [
          { text: 'Continue workout', onPress: () => { if (isCurrent()) router.push(route as never); } },
          { text: 'Cancel', style: 'cancel' },
        ]);
        return;
      }
      const exercises = template ? instantiateStrengthTemplate(template, useStrengthStore.getState().history) : draft?.exercises ?? [];
      const savedId = template?.id ?? (draft === saved?.draft ? saved?.template.id : undefined);
      const name = template?.name || draft?.name.trim() || 'Custom workout';
      const active = useActiveStrengthSessionStore.getState();
      active.startSession({
        source: 'custom', templateId: savedId,
        workoutId: savedId ? 'saved_' + savedId : linked?.scheduledSessionId ?? 'custom_adhoc_' + Date.now(),
        workoutName: name, plannedDurationMin: template?.plannedDurationMin ?? 0,
        exercises: template || !savedId ? exercises : exercises.map(exercise => ({ ...exercise, templateExerciseId: exercise.id })),
        scheduledSessionId: linked?.scheduledSessionId,
        scheduledCategory: linked?.activityType,
      });
      const session = useActiveStrengthSessionStore.getState().session;
      if (!session) return;
      void startStrengthLiveActivity({
        workoutInstanceId: session.workoutInstanceId, workoutName: name, sessionSource: 'custom',
        elapsedSeconds: 0, currentExercise: exercises[0]?.name ?? '', nextExercise: exercises[1]?.name ?? '',
        setsCompleted: 0, totalSets: exercises.length,
      }).catch(() => undefined);
      void setStrideWatchWorkoutContext({ unitSystem: units }).catch(() => undefined);
      void startStrideWatchWorkout({
        workoutKind: linked?.activityType === 'mobility' ? 'mobility' : 'strength',
        workoutInstanceId: session.workoutInstanceId, title: name, environment: 'indoor', targetZone: null,
      }).catch(() => undefined);
      setDraft(undefined);
      setSaved(undefined);
      pending.current = undefined;
      router.push('/(tabs)/strength/custom-session');
    } catch (error) {
      if (isCurrent()) setMessage(error instanceof Error ? error.message : 'Couldn’t start the workout. Your setup was kept.');
    } finally {
      working.current = false;
      setBusy(undefined);
    }
  }

  const invalidTarget = !!scheduledSessionId && (!target || !!target.completedActivityId || !!target.completionState);
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader title={draft ? 'Build workout' : 'Custom workouts'} onBack={closeDraft} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {target && !invalidTarget && <Text style={[styles.caption, { color: C.textMuted }]}>For {target.title}</Text>}
        {invalidTarget ? <Text style={[styles.caption, { color: C.textMuted }]}>This scheduled workout changed. Reopen it from Calendar.</Text> : draft ? (
          <>
            <StrengthWorkoutDraft name={draft.name} exercises={draft.exercises} unit={units === 'imperial' ? 'lb' : 'kg'}
              busy={!!busy} onNameChange={name => changeDraft(current => ({ ...current, name }))}
              onAdd={input => changeDraft(current => {
                const exercise = createStrengthExercise(input);
                return { ...current, exercises: [...current.exercises, { ...exercise, sets: exercise.setEntries.length }] };
              })}
              onUpdate={exercise => changeDraft(current => ({
                ...current, exercises: current.exercises.map(item => item.id === exercise.id ? exercise : item),
              }))}
              onRemove={id => changeDraft(current => ({ ...current, exercises: current.exercises.filter(item => item.id !== id) }))} />
            <Button label="Start workout" disabled={!!busy || !draft.exercises.length} busyLabel={busy === 'start' ? 'Starting…' : undefined}
              onPress={() => { void start(); }} />
            {access.allowed ? <Button label={draft === saved?.draft ? 'Workout saved' : 'Save workout'} variant="secondary"
              disabled={!!busy || !draft.name.trim() || !draft.exercises.length || draft === saved?.draft}
              busyLabel={busy === 'save' ? 'Saving…' : undefined} onPress={() => { void save(); }} />
              : <ProAccessNotice access={access} title="Saved workouts are part of Pro" />}
            <WeeklyMuscleWork />
          </>
        ) : (
          <>
            <Button label="Build a workout" onPress={() => {
              if (!isCurrent() || working.current) return;
              setMessage('');
              setDraft({ name: '', exercises: [] });
            }} />
            <View style={styles.library}>
              <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Saved workouts</Text>
              {!access.allowed ? <ProAccessNotice access={access} title="Saved workouts are part of Pro" /> : <>
                {loading && <Text style={[styles.caption, { color: C.textMuted }]}>Loading saved workouts…</Text>}
                {loadError ? <>
                  <Text accessibilityRole="alert" style={[styles.caption, { color: C.textMuted }]}>{loadError}</Text>
                  <Button label="Retry" variant="secondary" onPress={() => { void load(); }} />
                </> : !loading && !templates.length && <Text style={[styles.caption, { color: C.textMuted }]}>
                  Save a workout you build and it will appear here.
                </Text>}
                {templates.map(template => (
                  <View key={template.id} style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
                    <Text style={[styles.title, { color: C.text }]}>{template.name}</Text>
                    <Text style={[styles.caption, { color: C.textMuted }]}>
                      {template.exercises.length} {template.exercises.length === 1 ? 'exercise' : 'exercises'}
                    </Text>
                    <Button label="Start workout" accessibilityLabel={'Start ' + template.name} variant="secondary" disabled={!!busy}
                      onPress={() => { void start(template); }} />
                  </View>
                ))}
              </>}
            </View>
          </>
        )}
        {message ? <Text accessibilityRole="alert" style={[styles.caption, { color: C.textMuted }]}>{message}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 18, paddingBottom: 120, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  library: { gap: 10 },
  card: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  caption: { fontSize: 14, lineHeight: 20 },
});
