import { LegacyBackControl } from '../../../src/components/layout/NavigationEscape';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePageSafeAreaInsets as useSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useOutdoorTelemetry } from '../../../src/hooks/useOutdoorTelemetry';
import { EMPTY_OUTDOOR_TELEMETRY, appendOutdoorHeartRate } from '../../../src/utils/outdoorTelemetry';
import { useIntegrationsStore } from '../../../src/store/integrationsStore';
import { activeSessionStoresHydrated, getActiveSessionOwner } from '../../../src/lib/activeSessionCoordinator';
import { endStrideWatchWorkoutIfMatching, startStrideWatchWorkout } from '../../../modules/stride-watch-connectivity/src';
import DisclosureBody from '../../../src/components/ui/DisclosureBody';
import type { HeartRateSample } from '../../../src/types/activity';
import { Ionicons } from '@expo/vector-icons';

import { useColors } from '../../../src/theme/useColors';
import { LAYOUT } from '../../../src/constants/layout';
import { getMobilityWorkout, getMobilityExercise } from '../../../src/constants/mobilityBank';
import { useMobilityStore } from '../../../src/store/mobilityStore';
import Button from '../../../src/components/ui/Button';
import type { MobilityCompletion, MobilityDose } from '../../../src/types/mobility';
import MobilityExerciseAdjustment from '../../../src/components/strength/MobilityExerciseAdjustment';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../../src/lib/localDataOwner';
import { compatibleExerciseOptions, type ExerciseAdjustmentReason } from '../../../src/utils/exerciseAdaptation';
import { MOBILITY_EXERCISES } from '../../../src/constants/mobilityBank';

type FeedbackOption = 'easy' | 'right' | 'hard';

const FEEDBACK_OPTIONS: { value: FeedbackOption; label: string }[] = [
  { value: 'easy', label: 'Too Easy' },
  { value: 'right', label: 'Just Right' },
  { value: 'hard', label: 'Too Hard' },
];

function doseCountdownSeconds(dose: MobilityDose): number | null {
  if (dose.holdSec) return dose.holdSec;
  if (dose.timeSec) return dose.timeSec;
  return null;
}

function doseSummary(dose: MobilityDose): string {
  const parts: string[] = [];
  if (dose.sets) parts.push(`${dose.sets} set${dose.sets === 1 ? '' : 's'}`);
  if (dose.reps) parts.push(`${dose.reps} rep${dose.reps === 1 ? '' : 's'}`);
  if (dose.holdSec) parts.push(`${dose.holdSec}s hold`);
  if (dose.timeSec) parts.push(`${dose.timeSec}s`);
  let str = parts.join(' × ');
  if (dose.perSide) str += ' · each side';
  return str || '—';
}

export default function MobilitySessionScreen() {
  const C = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const logCompletion = useMobilityStore(s => s.logCompletion);

  const workout = id ? getMobilityWorkout(id) : undefined;

  const baseSteps = useMemo(() => {
    if (!workout) return [];
    return workout.exercises.map(planned => {
      const exercise = getMobilityExercise(planned.exerciseId);
      const dose: MobilityDose = { ...(exercise?.dose ?? {}), ...planned.dose };
      return { planned, exercise, dose };
    }).filter((s): s is { planned: typeof s.planned; exercise: NonNullable<typeof s.exercise>; dose: MobilityDose } => !!s.exercise);
  }, [workout]);
  const [stepChanges, setStepChanges] = useState<Record<number, { exerciseId: string; dose: MobilityDose }>>({});
  const [changeNotes, setChangeNotes] = useState<string[]>([]);
  const owner = useRef(captureOwnerLease());
  const steps = baseSteps.map((step, position) => {
    const change = stepChanges[position];
    const exercise = change ? getMobilityExercise(change.exerciseId) : step.exercise;
    return change && exercise ? { ...step, exercise, dose: change.dose } : step;
  });

  const [index, setIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackOption | null>(null);

  const startRef = useRef(Date.now());
  const instance = 'mobility_' + (id ?? 'session') + '_' + startRef.current;
  const [hasSensorSession, setHasSensorSession] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const endedAtRef = useRef<number | null>(null);
  const heartRateSamples = useRef<HeartRateSample[]>(EMPTY_OUTDOOR_TELEMETRY.rawHeartRateSamples);
  const healthKitEnabled = useIntegrationsStore(state => state.healthKitEnabled);
  const { heartRateBpm } = useOutdoorTelemetry({
    startedAt: startRef.current, workoutInstanceId: instance, activityType: 'mobility',
    isActive: hasSensorSession && !finished, isPaused: false, healthKitEnabled,
    onSamples: (_id, samples) => {
      if (endedAtRef.current || !ownerLeaseIsCurrent(owner.current) || getActiveSessionOwner()) return;
      heartRateSamples.current = appendOutdoorHeartRate(heartRateSamples.current, samples.rawHeartRateSamples ?? [],
        startRef.current, Date.now());
    },
  });
  const saveDraft = useRef<MobilityCompletion | null>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [timerActive, setTimerActive] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const current = steps[index];

  useEffect(() => {
    if (!workout || finished || !ownerLeaseIsCurrent(owner.current)) return;
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - startRef.current) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [workout, finished]);

  useEffect(() => {
    if (!workout || finished || !ownerLeaseIsCurrent(owner.current)) return;
    if (!activeSessionStoresHydrated() || getActiveSessionOwner()) return;
    let disposed = false;
    setHasSensorSession(true);
    void startStrideWatchWorkout({ workoutKind: 'mobility', workoutInstanceId: instance, title: workout.title, environment: 'indoor' })
      .then(() => { if (disposed) void endStrideWatchWorkoutIfMatching(instance); }).catch(() => undefined);
    return () => {
      disposed = true;
      void endStrideWatchWorkoutIfMatching(instance).catch(() => undefined);
    };
  }, [workout, instance, finished]);

  useEffect(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setTimerActive(false);
    setInstructionsOpen(false);
    setSecondsLeft(current ? doseCountdownSeconds(current.dose) : null);
  }, [index]);

  useEffect(() => () => { if (intervalRef.current) clearInterval(intervalRef.current); }, []);

  function startTimer() {
    if (secondsLeft === null || secondsLeft <= 0) return;
    setTimerActive(true);
    intervalRef.current = setInterval(() => {
      setSecondsLeft(prev => {
        if (prev === null) return null;
        if (prev <= 1) {
          if (intervalRef.current) clearInterval(intervalRef.current);
          setTimerActive(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  function pauseTimer() {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setTimerActive(false);
  }

  function goNext() {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (index < steps.length - 1) {
      setIndex(i => i + 1);
    } else {
      endedAtRef.current = Date.now();
      setFinished(true);
    }
  }

  function goBack() {
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (index > 0) setIndex(i => i - 1);
  }

  async function saveSession() {
    const lease = owner.current;
    if (!workout || savingRef.current) return;
    if (!lease || !ownerLeaseIsCurrent(lease)) {
      setSaveFailed(true);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveFailed(false);
    const completedAt = endedAtRef.current ?? Date.now();
    const draft = saveDraft.current ?? {
      id: `mob_${workout.id}_${startRef.current}`,
      workoutId: workout.id,
      completedAt,
      recordedStartTime: startRef.current,
      recordedEndTime: completedAt,
      activeDurationSeconds: Math.max(0, Math.floor((completedAt - startRef.current) / 1000)),
      rawHeartRateSamples: heartRateSamples.current,
      durationMin: Math.max(1, Math.round((completedAt - startRef.current) / 60000)),
      feedback: feedback ?? undefined,
      notes: changeNotes.length ? changeNotes.join('\n') : undefined,
    };
    saveDraft.current = draft;
    try {
      const activityId = await logCompletion(draft, lease);
      if (ownerLeaseIsCurrent(lease)) {
        router.replace({ pathname: '/(tabs)/activity/[activityId]', params: { activityId, justSaved: 'new' } });
      }
    } catch {
      setSaveFailed(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function adjustCurrent(reason: ExerciseAdjustmentReason, alternativeId?: string) {
    if (!current || !ownerLeaseIsCurrent(owner.current)) return;
    const previousDuration = doseCountdownSeconds(current.dose);
    const remainingSeconds = secondsLeft ?? previousDuration;
    const spent = previousDuration !== null && remainingSeconds !== null ? Math.max(0, previousDuration - remainingSeconds) : 0;
    const replacement = alternativeId ? getMobilityExercise(alternativeId) : undefined;
    if (replacement && !compatibleExerciseOptions(current.exercise, MOBILITY_EXERCISES).some(item => item.id === replacement.id)) return;
    if (replacement && remainingSeconds !== null && remainingSeconds <= 0) return;
    pauseTimer();
    const dose: MobilityDose = replacement ? { ...replacement.dose } : { ...current.dose };
    if (replacement) {
      if (remainingSeconds !== null) {
        if (dose.holdSec !== undefined) dose.holdSec = Math.min(dose.holdSec, remainingSeconds);
        if (dose.timeSec !== undefined) dose.timeSec = Math.min(dose.timeSec, remainingSeconds);
      }
    } else if (reason === 'too_easy' || reason === 'too_hard') {
      const scale = reason === 'too_easy' ? 1.05 : 0.8;
      if (dose.holdSec !== undefined) dose.holdSec = spent + Math.max(0, Math.round((remainingSeconds ?? dose.holdSec) * scale * 10) / 10);
      if (dose.timeSec !== undefined) dose.timeSec = spent + Math.max(0, Math.round((remainingSeconds ?? dose.timeSec) * scale * 10) / 10);
      if (dose.reps !== undefined) dose.reps = reason === 'too_easy' ? dose.reps + 1 : Math.max(1, Math.floor(dose.reps * 0.8));
    }
    setStepChanges(previous => ({ ...previous, [index]: { exerciseId: replacement?.id ?? current.exercise.id, dose } }));
    const nextDuration = doseCountdownSeconds(dose);
    setSecondsLeft(replacement ? nextDuration : nextDuration === null ? null : Math.max(0, nextDuration - spent));
    setChangeNotes(previous => [...previous, `${current.exercise.name}: ${reason.replace(/_/g, ' ')}.${replacement ? ` Remaining work changed to ${replacement.name}; ${spent}s already timed on the original movement.` : ` Remaining target adjusted; ${spent}s already timed was kept.`} Original target: ${doseSummary(current.dose)}. New target: ${doseSummary(dose)}.`]);
  }

  if (!workout) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={[styles.screenHeader, { paddingTop: insets.top + 6 }]}>
          <LegacyBackControl onBack={() => router.back()} />
        </View>
        <View style={{ paddingHorizontal: 18 }}>
          <Text style={{ color: C.textMuted }}>Workout not found.</Text>
        </View>
      </View>
    );
  }

  if (finished) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={[styles.screenHeader, { paddingTop: insets.top + 6 }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerLabel, { color: C.textDim }]}>MOBILITY</Text>
            <Text style={[styles.headerTitle, { color: C.text }]}>Session Complete</Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: LAYOUT.screenPadBottom }}>
          <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border, alignItems: 'center' }]}>
            <Ionicons name="checkmark-circle" size={40} color={C.positive} />
            <Text style={[{ fontSize: 17, fontWeight: '800', color: C.text, marginTop: 10 }]}>{workout.title}</Text>
            <Text style={[{ fontSize: 12, color: C.textMuted, marginTop: 4 }]}>{steps.length} exercises completed</Text>
          </View>

          <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
            <Text style={[styles.cardLabel, { color: C.textDim, marginBottom: 10 }]}>HOW DID IT FEEL?</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {FEEDBACK_OPTIONS.map(opt => {
                const active = feedback === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[
                      styles.feedbackChip,
                      { backgroundColor: active ? C.primaryDim : C.cardAlt, borderColor: active ? C.primary : C.border },
                    ]}
                    disabled={saving || saveFailed}
                    onPress={() => setFeedback(opt.value)}
                    activeOpacity={0.75}
                  >
                    <Text style={[{ fontSize: 12, fontWeight: '700', color: active ? C.primary : C.textMuted }]}>{opt.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {saveFailed && (
            <Text accessibilityRole="alert" style={{ color: C.text, marginBottom: 12 }}>
              Save is unconfirmed. Your session is still on this screen.
            </Text>
          )}
          <Button label={saveFailed ? 'Retry save' : 'Save workout'} onPress={() => { void saveSession(); }}
            busyLabel={saving ? 'Saving workout…' : undefined} />
        </ScrollView>
      </View>
    );
  }

  if (!current) return null;
  const { exercise, dose } = current;
  const countdownTotal = doseCountdownSeconds(dose);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[styles.screenHeader, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="close" size={22} color={C.primary} />
        </TouchableOpacity>
        <View style={{ marginLeft: 10, flex: 1 }}>
          <Text style={[styles.headerLabel, { color: C.textDim }]}>{workout.title.toUpperCase()}</Text>
          <Text style={[styles.headerTitle, { color: C.text }]}>Exercise {index + 1} of {steps.length}</Text>
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: LAYOUT.screenPadBottom }}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, styles.workoutMetrics, { backgroundColor: C.card, borderColor: C.border }]}>
          <View>
            <Text style={[styles.metricValue, { color: C.text }]}>{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</Text>
            <Text style={{ color: C.textMuted }}>Workout time</Text>
          </View>
          <View>
            <Text style={[styles.metricValue, { color: C.text }]}>{heartRateBpm == null ? '—' : Math.round(heartRateBpm) + ' bpm'}</Text>
            <Text style={{ color: C.textMuted }}>Heart rate</Text>
          </View>
        </View>
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[{ fontSize: 10, fontWeight: '700', color: C.accent, letterSpacing: 0.4 }]}>{exercise.targetArea.toUpperCase()}</Text>
          <Text style={[styles.exTitle, { color: C.text }]}>{exercise.name}</Text>
          <Text style={[{ fontSize: 13, fontWeight: '700', color: C.primary, marginTop: 4 }]}>{doseSummary(dose)}</Text>
        </View>

        {countdownTotal !== null && (
          <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border, alignItems: 'center' }]}>
            <Text style={[styles.timerDisplay, { color: C.text }]}>{secondsLeft ?? countdownTotal}s</Text>
            <TouchableOpacity
              style={[styles.timerBtn, { backgroundColor: timerActive ? C.warning : C.primary }]}
              onPress={timerActive ? pauseTimer : startTimer}
              activeOpacity={0.85}
            >
              <Text style={[{ fontSize: 13, fontWeight: '700', color: timerActive ? '#14160F' : C.onPrimary }]}>
                {timerActive ? 'Pause' : secondsLeft === 0 ? 'Restart' : 'Start Timer'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: instructionsOpen }}
            onPress={() => setInstructionsOpen(open => !open)} style={styles.disclosure}>
            <Text style={[styles.cardLabel, { color: C.text }]}>Exercise guidance</Text>
            <Ionicons accessible={false} name={instructionsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={C.textMuted} />
          </TouchableOpacity>
          <DisclosureBody open={instructionsOpen} style={styles.guidance}>
            {exercise.howTo.map((step, i) => (
              <Text key={i} style={[styles.guideText, { color: C.textMuted }]}>{i + 1}. {step}</Text>
            ))}
            {current.planned.cues.map(cue => <Text key={cue} style={[styles.guideText, { color: C.textMuted }]}>{cue}</Text>)}
            <Text style={[styles.guideText, { color: C.text }]}>{exercise.whatItShouldFeelLike}</Text>
            <Text style={[styles.guideText, { color: C.warning }]}>{exercise.whenToStopOrModify}</Text>
          </DisclosureBody>
        </View>

        <MobilityExerciseAdjustment key={`${index}:${exercise.id}`} exercise={exercise} onChange={adjustCurrent} />

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <Button label="Previous exercise" variant="secondary" style={{ flex: 1 }} disabled={index === 0} onPress={goBack} />
          <Button label={index === steps.length - 1 ? 'Finish workout' : 'Next exercise'} style={{ flex: 1 }} onPress={goNext} />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screenHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  headerLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    fontFamily: 'CormorantGaramond_700Bold',
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 10,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  exTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 4,
  },
  timerDisplay: {
    fontSize: 44,
    fontWeight: '800',
    marginBottom: 10,
    fontVariant: ['tabular-nums'],
  },
  timerBtn: {
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  workoutMetrics: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  metricValue: { fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  disclosure: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  guideText: { fontSize: 14, lineHeight: 20 },
  guidance: { gap: 8 },

  feedbackChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  primaryBtn: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
});
