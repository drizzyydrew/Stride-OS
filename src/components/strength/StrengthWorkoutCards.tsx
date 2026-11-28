import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../../theme/useColors';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../lib/localDataOwner';
import { useActiveStrengthSessionStore, type ActiveStrengthSession } from '../../store/activeStrengthSessionStore';
import { useStrengthStore } from '../../store/strengthStore';
import { useSettingsStore } from '../../store/settingsStore';
import { canCarryStrengthSets, carryStrengthSets, exerciseEffortTarget, historicalStrengthSetLabel, strengthExerciseReference,
  strengthWorkoutIntention, type StrengthWorkoutPurpose } from '../../utils/strengthWorkoutIntent';
import { pendingStrengthRest, strengthWorkoutSets } from '../../utils/strengthWorkoutStep';
import type { ActiveStrengthExercise } from '../../utils/strengthSession';
import Button from '../ui/Button';
import DisclosureBody from '../ui/DisclosureBody';
import ActiveStrengthHeartRate from './ActiveStrengthHeartRate';
import { playStrengthStepHaptic } from './StrengthSetEditor';

const resize = LinearTransition.duration(175).reduceMotion(ReduceMotion.System);
const range = (values: number[]) => {
  if (!values.length) return undefined;
  const min = Math.min(...values);
  const max = Math.max(...values);
  return min === max ? String(min) : min + '–' + max;
};
const clock = (seconds: number) => String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');

export function StrengthWorkoutIntention({ purpose, exercises }: {
  purpose: StrengthWorkoutPurpose;
  exercises: Parameters<typeof exerciseEffortTarget>[0][];
}) {
  const C = useColors();
  const { label, guidance } = strengthWorkoutIntention(purpose);
  const targets = exercises.flatMap(exercise => exerciseEffortTarget(exercise, purpose) ?? []);
  const rpe = range(targets.map(target => target.rpe));
  const rir = range(targets.flatMap(target => target.rir ?? []));
  const percent = range(targets.flatMap(target => target.percent?.split('–').map(Number) ?? []));
  return (
    <View style={[styles.card, { borderColor: C.border, backgroundColor: C.card }]}>
      <Text style={[styles.label, { color: C.primary }]}>WORKOUT INTENTION</Text>
      <Text style={[styles.title, { color: C.text }]}>{label}</Text>
      <Text style={[styles.body, { color: C.textMuted }]}>{guidance}</Text>
      {rpe && <Text style={[styles.body, { color: C.textMuted }]}>
        Target RPE {rpe}{rir ? ' · About ' + rir + ' reps in reserve' : ''}
      </Text>}
      {percent && <Text style={[styles.body, { color: C.textMuted }]}>
        Approx. {percent}% of 1RM across applicable lifts. Open an exercise for its target.
      </Text>}
    </View>
  );
}

export function StrengthExerciseTarget({ exercise, purpose }: {
  exercise: Parameters<typeof exerciseEffortTarget>[0];
  purpose?: StrengthWorkoutPurpose;
}) {
  const C = useColors();
  const target = exerciseEffortTarget(exercise, purpose);
  if (!target) return null;
  return (
    <View style={[styles.targets, { borderColor: C.border }]}>
      <Text style={[styles.body, { color: C.text }]} accessibilityLabel={`Target effort ${target.rpe} out of 10`}>Target RPE {target.rpe}/10</Text>
      <Text style={[styles.body, { color: C.textMuted }]}>
        {target.rir == null ? 'Use effort and movement quality to guide the set.' : `About ${target.rir} RIR · reps left in reserve`}
      </Text>
      {target.percent ? <Text style={[styles.body, { color: C.textMuted }]}>Approx. {target.percent}% of 1RM · based on planned reps and effort</Text> : null}
    </View>
  );
}

export function useStrengthExerciseDisclosure(workoutKey: string) {
  const [opened, setOpened] = useState<{ workoutKey: string; id: string; done: boolean }>();
  return {
    isOpen: (id: string, done: boolean) => opened?.workoutKey === workoutKey && opened.id === id && opened.done === done,
    toggle: (id: string, done: boolean) => setOpened(previous =>
      previous?.workoutKey === workoutKey && previous.id === id && previous.done === done
        ? undefined : { workoutKey, id, done }),
  };
}

export function StrengthExerciseDisclosure({
  title, status, summary, open, onToggle, children, tools,
}: {
  title: string;
  status?: 'Current' | 'Completed' | 'Skipped';
  summary?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  tools?: ReactNode;
}) {
  const C = useColors();
  return (
    <Animated.View layout={resize} style={[styles.exercise, { backgroundColor: C.card, borderColor: status === 'Current' ? C.accent : C.border }]}>
      <View style={styles.exerciseHeader}>
        {tools}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle}
          style={({ pressed }) => [styles.exerciseToggle, { backgroundColor: pressed ? C.cardAlt : undefined }]}>
          <View style={styles.headText}>
            {status && <Text style={[styles.label, { color: status === 'Skipped' ? C.textMuted : C.positive }]}>{status}</Text>}
            <Text style={[styles.exerciseTitle, { color: C.text }]}>{title}</Text>
            {summary && <Text style={[styles.body, { color: C.textMuted }]}>{summary}</Text>}
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.textMuted} accessible={false} />
        </Pressable>
      </View>
      <DisclosureBody open={open} style={[styles.exerciseContent, { borderColor: C.border }]}>{children}</DisclosureBody>
    </Animated.View>
  );
}

export function StrengthCarryForward({ exercise, workoutId, weightUnit }: {
  exercise: ActiveStrengthExercise;
  workoutId: string;
  weightUnit: 'lb' | 'kg';
}) {
  const C = useColors();
  const history = useStrengthStore(state => state.history);
  const prior = useMemo(() => strengthExerciseReference(history, exercise), [history, exercise.id, exercise.canonicalExerciseId,
    exercise.name, exercise.equipmentType]);
  const [message, setMessage] = useState('');
  if (!prior) return null;
  const labels = prior.sets.map(set => historicalStrengthSetLabel(set, weightUnit));
  const same = labels.every(label => label === labels[0]);

  function apply() {
    const lease = captureOwnerLease();
    if (!lease) return;
    let applied = false;
    useActiveStrengthSessionStore.setState(state => {
      if (!ownerLeaseIsCurrent(lease) || state.session?.workoutInstanceId !== workoutId || state.completionRequestedAt) return state;
      const current = state.session.exercises.find(item => item.id === exercise.id);
      if (!current || state.session.completedExerciseIds.includes(current.id) || current.name !== exercise.name || current.equipmentType !== exercise.equipmentType
        || current.canonicalExerciseId !== exercise.canonicalExerciseId) return state;
      const reference = strengthExerciseReference(useStrengthStore.getState().history, current);
      if (!reference) return state;
      const replacement = carryStrengthSets(current, reference.sets);
      if (replacement === current) return state;
      applied = true;
      return {
        session: { ...state.session, exercises: state.session.exercises.map(item => item === current ? replacement : item) },
      };
    });
    setMessage(applied ? 'Working sets copied. You can edit any value.' : 'The prior set details do not match this exercise setup.');
  }

  return (
    <View style={[styles.reference, { borderColor: C.border }]}>
      <Text style={[styles.label, { color: C.primary }]}>LAST TIME</Text>
      <Text style={[styles.body, { color: C.text }]}>
        {same ? `${labels.length} ${labels.length === 1 ? 'set' : 'sets'} · ${labels[0]}` : labels.map((label, i) => `Set ${i + 1} · ${label}`).join('\n')}
      </Text>
      {canCarryStrengthSets(exercise) && !prior.sets.some(set => set.dropSetGroupId) &&
        <Button size="sm" variant="secondary" label="Carry forward sets and weight" onPress={apply} />}
      {message && <Text accessibilityLiveRegion="polite" style={[styles.body, { color: C.textMuted }]}>{message}</Text>}
    </View>
  );
}

function StrengthRestCountdown({ remaining, disabled, onSkip }: {
  remaining: number;
  disabled: boolean;
  onSkip: () => void;
}) {
  const C = useColors();
  return (
    <View style={[styles.rest, { backgroundColor: C.positiveDim }]}>
      <View>
        <Text style={[styles.label, { color: C.positive }]}>REST</Text>
        <Text style={[styles.restTime, { color: C.text }]}>{clock(remaining)}</Text>
      </View>
      <Button size="sm" variant="secondary" label="Skip rest" disabled={disabled} onPress={onSkip} />
    </View>
  );
}

export function StrengthActiveHeader({ session, elapsed, busy, onPauseResume, onFinish }: {
  session: ActiveStrengthSession;
  elapsed: number;
  busy?: boolean;
  onPauseResume: () => void;
  onFinish: () => void;
}) {
  const C = useColors();
  const restTimer = useActiveStrengthSessionStore(state => state.restTimer);
  const restEnabled = useSettingsStore(state => state.strengthRestTimerEnabled);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!restTimer || restTimer.workoutId !== session.workoutInstanceId) return;
    setNow(Date.now());
    const id = setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= restTimer.endsAt) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [restTimer, session.workoutInstanceId]);

  const timer = pendingStrengthRest(session, restTimer, now);
  const step = strengthWorkoutSets(session, restEnabled)[0];
  const active = session.status === 'active';
  const nextEnabled = !!step && active && !busy;
  const remaining = timer ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : 0;
  const onStep = (action: 'next' | 'skip_rest', ids: { exerciseId: string; setId: string }) => {
    const lease = captureOwnerLease();
    if (!lease || !ownerLeaseIsCurrent(lease)) return;
    const applied = useActiveStrengthSessionStore.getState().applyStrengthStep({
      workoutInstanceId: session.workoutInstanceId, exerciseId: ids.exerciseId, setId: ids.setId, action, restEnabled,
    });
    if (applied) playStrengthStepHaptic();
  };
  return (
    <View style={[styles.card, { borderColor: C.border, backgroundColor: C.card }]}>
      <Text style={[styles.label, { color: C.textMuted }]}>{active ? 'SESSION TIME' : 'SESSION PAUSED'}</Text>
      <Text style={[styles.elapsed, { color: C.text }]}>{clock(elapsed)}</Text>
      <ActiveStrengthHeartRate workoutId={session.workoutInstanceId} />
      <Animated.View layout={resize}>
        {timer ? (
          <DisclosureBody open key={timer.endsAt}>
            <StrengthRestCountdown remaining={remaining} disabled={!active || !!busy} onSkip={() => onStep('skip_rest', timer)} />
          </DisclosureBody>
        ) : step ? (
          <DisclosureBody open key={step.setId}>
            <View style={styles.stepHeading}>
              <Text style={[styles.exerciseTitle, { color: C.text }]}>{step.exerciseName}</Text>
              <Text style={[styles.body, { color: C.textMuted }]}>Exercise {step.exerciseNumber}/{step.exerciseCount}</Text>
            </View>
            <Button label={`Next · Set ${step.setNumber}/${step.setCount}`} size="live" disabled={!nextEnabled}
              accessibilityLabel={`Complete set ${step.setNumber} of ${step.setCount} for ${step.exerciseName}`} onPress={() => onStep('next', step)} />
          </DisclosureBody>
        ) : null}
      </Animated.View>
      <View style={styles.sessionButtons}>
        <Button label={active ? 'Pause' : 'Resume'} variant="secondary" size="sm" style={styles.flex}
          disabled={busy} onPress={onPauseResume} />
        <Button label="Finish workout" variant="secondary" size="sm" style={styles.flex}
          busyLabel={busy ? 'Saving workout…' : undefined} onPress={onFinish} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 8, marginBottom: 12 },
  exercise: { borderWidth: 1, borderRadius: 14, marginBottom: 10 },
  exerciseHeader: { flexDirection: 'row', alignItems: 'center' },
  exerciseToggle: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 13 },
  headText: { flex: 1, gap: 3 },
  exerciseContent: { paddingHorizontal: 12, paddingBottom: 14, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6 },
  title: { fontSize: 20, fontWeight: '700' },
  exerciseTitle: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  body: { fontSize: 13, lineHeight: 19 },
  elapsed: { fontSize: 46, fontWeight: '800', fontVariant: ['tabular-nums'] },
  targets: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 2, marginBottom: 8 },
  reference: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 6, marginTop: 8 },
  stepHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6, marginBottom: 8 },
  sessionButtons: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  rest: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderRadius: 12, padding: 12 },
  restTime: { fontSize: 29, fontWeight: '800', fontVariant: ['tabular-nums'] },
  flex: { flex: 1 },
});
