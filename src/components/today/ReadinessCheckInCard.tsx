import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type DimensionValue } from 'react-native';
import { BottomSheet, RNHostView } from '@expo/ui';
import { Ionicons } from '@expo/vector-icons';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing, FadeInDown, FadeInLeft, FadeInRight, ReduceMotion, interpolate, useAnimatedStyle,
  useReducedMotion, useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';

import Button from '../ui/Button';
import Modal from '../ui/RecoverableModal';
import { ChoicePickerWheel } from '../ui/PickerWheel';
import { FINISH_RUNNER } from '../onboarding/onboardingIllustrations';
import { useColors } from '../../theme/useColors';
import { useReadinessStore } from '../../store/readinessStore';
import { useActivityStore } from '../../store/activityStore';
import { readinessFeedback } from '../../lib/readinessFeedback';
import {
  formatReadinessAnswer, readinessDraftFromInputs, readinessInputsFromDraft, READINESS_SCALES, READINESS_STEPS,
  type ReadinessDraft, type ReadinessScale,
} from '../../utils/readinessCheckInAnswers';
import type { ReadinessInputs } from '../../types/readiness';
import ReadinessAnswerScale from './ReadinessAnswerScale';

const TITLES = ['About last night…', 'How are you feeling today?'];
const ALL_FIELDS = READINESS_STEPS.flat();
const FACTORS = [
  { label: 'Nothing notable', value: '' },
  { label: 'Limited time', value: 'limited_time' },
  { label: 'Poor sleep', value: 'poor_sleep' },
  { label: 'Work or life stress', value: 'work_or_life_stress' },
  { label: 'Muscle soreness', value: 'muscle_soreness' },
  { label: 'Pain or symptoms', value: 'pain_or_symptoms' },
  { label: 'Illness', value: 'illness' },
  { label: 'Travel', value: 'travel' },
  { label: 'Weather', value: 'weather' },
  { label: 'Other', value: 'other' },
];
type Screen = 'sleep' | 'feeling' | 'complete' | 'answers';

function completedWorkoutContext() {
  const activities = useActivityStore.getState().activities;
  const now = Date.now();
  const sevenDayLoad = activities
    .filter(activity => activity.status !== 'skipped' && activity.startTime >= now - 7 * 86_400_000)
    .reduce((sum, activity) => sum + Math.max(0, activity.trainingLoad.wholeBody), 0);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const priorDayHighIntensity = activities.some(activity => activity.status !== 'skipped'
    && activity.startTime >= yesterday.getTime() && activity.startTime < today.getTime()
    && ((activity.rpe ?? 0) >= 7 || activity.trainingLoad.wholeBody >= 60));
  return { recentTrainingLoad: Math.min(100, sevenDayLoad), priorDayHighIntensity };
}

function FinishConfetti({ index, time }: { index: number; time: SharedValue<number> }) {
  const C = useColors();
  const drift = useAnimatedStyle(() => {
    const progress = Math.min(1, Math.max(0, (time.value - index * 21) / 810));
    return {
      opacity: interpolate(progress, [0, 0.15, 0.68, 1], [0, 0.9, 0.75, 0]),
      transform: [{ translateY: progress * 200 }, { translateX: progress * ((index * 31) % 55 - 27) },
        { rotate: (progress * (index % 2 ? 180 : -240)) + 'deg' }],
    };
  });
  return <Animated.View style={[styles.confetti, { left: ((index * 37 % 100) + '%') as DimensionValue,
    backgroundColor: [C.primary, C.positive, C.warning][index % 3] }, drift]} />;
}

function Completion({ onView }: { onView: () => void }) {
  const C = useColors();
  const reduced = useReducedMotion();
  const time = useSharedValue(0);
  useEffect(() => {
    if (!reduced) time.value = withTiming(1450, { duration: 1450, easing: Easing.linear, reduceMotion: ReduceMotion.System });
  }, [reduced, time]);
  const jump = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(time.value, [0, 220, 490, 730, 970, 1185, 1450], [0, -28, 0, -21, 0, -16, 0], 'clamp') }],
  }));
  return (
    <View style={styles.receipt}>
      <Text accessibilityLiveRegion="polite" style={[styles.kicker, { color: C.positive }]}>Saved</Text>
      <Text accessibilityRole="header" style={[styles.title, styles.centered, { color: C.text }]}>Readiness check-in complete</Text>
      <View style={styles.stage} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {!reduced && Array.from({ length: 17 }, (_, index) => <FinishConfetti key={index} index={index} time={time} />)}
        <Animated.View style={jump}><SvgXml xml={FINISH_RUNNER} width={176} height={190} /></Animated.View>
      </View>
      <Text style={[styles.centered, styles.hint, { color: C.textMuted }]}>Today’s answers are saved.</Text>
      <Button label="View answers" onPress={onView} />
    </View>
  );
}

function AnswerRow({ field, value, onPress }: { field: ReadinessScale; value: number | undefined; onPress?: () => void }) {
  const C = useColors();
  const label = READINESS_SCALES[field].label;
  const answer = value == null ? 'Select' : formatReadinessAnswer(field, value);
  const contents = <>
    <Text style={[styles.rowLabel, { color: C.text }]}>{label}</Text>
    <Text style={[styles.answer, { color: C.textSecondary }]}>{answer}</Text>
    {onPress && <Ionicons name="chevron-forward" size={17} color={C.textMuted} accessible={false} />}
  </>;
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityLabel={label + ', ' + answer} onPress={onPress}
        style={({ pressed }) => [styles.row, { borderBottomColor: C.separator, backgroundColor: pressed ? C.card : C.bg }]}>{contents}</Pressable>
    : <View style={[styles.row, { borderBottomColor: C.separator }]}>{contents}</View>;
}

export default function ReadinessCheckInCard({ initialValues, onSaved, onClose }: {
  initialValues?: ReadinessInputs;
  onSaved: () => void;
  onClose: () => void;
}) {
  const C = useColors();
  const insets = useSafeAreaInsets();
  const submitReadiness = useReadinessStore(state => state.submitReadiness);
  const [screen, setScreen] = useState<Screen>('sleep');
  const [answers, setAnswers] = useState<ReadinessDraft>(() => readinessDraftFromInputs(initialValues));
  const [factor, setFactor] = useState(initialValues?.optionalFactor ?? '');
  const [factorOpen, setFactorOpen] = useState(false);
  const [pendingOther, setPendingOther] = useState('');
  const [editing, setEditing] = useState<ReadinessScale | null>(null);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [error, setError] = useState(false);
  const [direction, setDirection] = useState<'back' | 'forward'>('forward');
  const { height, fontScale } = useWindowDimensions();

  const first = screen === 'sleep';
  const keys = READINESS_STEPS[first ? 0 : 1] ?? [];
  const inputs = readinessInputsFromDraft(answers, factor);
  const factorValue = factor.startsWith('other:') ? 'other' : factor;
  const rowTransition = (index: number) => FadeInDown.duration(240).delay(index * 42).reduceMotion(ReduceMotion.System);

  function navigate(target: Screen, nextDirection: 'back' | 'forward' = 'forward') {
    setDirection(nextDirection);
    setScreen(target);
    readinessFeedback();
  }

  async function save() {
    if (saveLock.current || !inputs) return;
    saveLock.current = true;
    setSaving(true);
    setError(false);
    try {
      await Promise.all([
        submitReadiness(inputs, completedWorkoutContext()),
        new Promise(resolve => setTimeout(resolve, 300)),
      ]);
      readinessFeedback();
      setScreen('complete');
      onSaved();
    } catch {
      setError(true);
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal visible presentationStyle="fullScreen" onRequestClose={() => {
      if (saveLock.current) return;
      if (editing) setEditing(null);
      else if (factorOpen) setFactorOpen(false);
      else onClose();
    }}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.page, { paddingBottom: Math.max(24, insets.bottom + 12) }]}>
          {screen === 'complete' ? <Completion onView={() => setScreen('answers')} />
          : screen === 'answers' ? <>
            <Text style={[styles.kicker, { color: C.textMuted }]}>Daily Check-In</Text>
            <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Your answers</Text>
            <View style={[styles.answers, { borderTopColor: C.separator }]}>
              {ALL_FIELDS.map(field => <AnswerRow key={field} field={field} value={answers[field]} />)}
            </View>
            <Button label="Done" onPress={onClose} />
          </> :
            <Animated.View key={screen} style={styles.step}
              entering={(direction === 'forward' ? FadeInRight : FadeInLeft).duration(210).reduceMotion(ReduceMotion.System)}>
              <Animated.View entering={rowTransition(0)}>
                <Text style={[styles.kicker, { color: C.textMuted }]}>
                  Daily Check-In <Text style={{ color: C.textSecondary }}>· {first ? 1 : 2} of 2</Text>
                </Text>
                <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>{TITLES[first ? 0 : 1]}</Text>
              </Animated.View>
              <View style={[styles.answers, { borderTopColor: C.separator }]}>
                {keys.map((field, i) => (
                  <Animated.View key={field} entering={rowTransition(i + 1)}>
                    <AnswerRow field={field} value={answers[field]} onPress={saving ? undefined : () => setEditing(field)} />
                  </Animated.View>
                ))}
              </View>
              <Animated.View entering={rowTransition(keys.length + 1)} style={styles.actions}>
                {!first && <Pressable accessibilityRole="button" disabled={saving} style={styles.secondary}
                  onPress={() => {
                    setPendingOther(factor.startsWith('other:') ? factor.slice(6) : '');
                    setFactorOpen(true);
                  }}>
                  <Text style={[styles.secondaryText, { color: C.primary }]}>{factor ? 'Edit context' : 'Add context'}</Text>
                </Pressable>}
                {error && <Text accessibilityRole="alert" style={[styles.hint, { color: C.danger }]}>
                  Couldn’t confirm the save. Your answers are still here. Try again.
                </Text>}
                {first ? <Button label="Continue" disabled={!keys.every(field => answers[field] != null)}
                  onPress={() => navigate('feeling')} /> :
                  <>
                    <Button label="Submit check-in" disabled={!inputs} busyLabel={saving ? 'Saving…' : undefined} onPress={save} />
                    <Button label="Back" disabled={saving} variant="secondary" onPress={() => navigate('sleep', 'back')} />
                  </>}
              </Animated.View>
            </Animated.View>}
        </ScrollView>

        <BottomSheet isPresented={editing != null} onDismiss={() => setEditing(null)}
          containerColor={C.card} snapPoints={[{ height: Math.min(height * 0.87, 340 + Math.max(0, fontScale - 1) * 150) }]}
          contentPadding={{ top: 18, left: 22, right: 22 }}>
          <RNHostView>
            <GestureHandlerRootView style={{ flex: 1 }}>
              {editing && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheet}>
                <View style={styles.sheetHeader}>
                  <Text accessibilityRole="header" style={[styles.sheetTitle, { color: C.text }]}>{READINESS_SCALES[editing].label}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close without changing"
                    style={[styles.close, { borderColor: C.border }]} onPress={() => setEditing(null)}>
                    <Ionicons name="close" color={C.text} size={22} />
                  </Pressable>
                </View>
                <ReadinessAnswerScale key={editing} field={editing} initial={answers[editing]}
                  onSubmit={value => { setAnswers(previous => ({ ...previous, [editing]: value })); setEditing(null); }} />
              </ScrollView>
              )}
            </GestureHandlerRootView>
          </RNHostView>
        </BottomSheet>

        <ChoicePickerWheel visible={factorOpen} title="Anything affecting training?" values={FACTORS}
          selectedValue={factorValue} confirmLabel="Keep context"
          renderExtra={value => value === 'other' ? <TextInput
            value={pendingOther} onChangeText={setPendingOther} placeholder="Add a short note"
            placeholderTextColor={C.textDim} accessibilityLabel="Other training factor note"
            style={[styles.note, { color: C.text, borderColor: C.border }]} returnKeyType="done" maxLength={200}
          /> : null}
          onConfirm={value => { setFactor(value === 'other' ? 'other:' + pendingOther.trim() : value); setFactorOpen(false); }}
          onClose={() => setFactorOpen(false)} />
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingHorizontal: 23, paddingTop: 16 },
  step: { gap: 22 },
  kicker: { fontSize: 12, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase' },
  title: { fontFamily: 'CormorantGaramond_700Bold', fontSize: 40, lineHeight: 43, marginTop: 8 },
  centered: { textAlign: 'center' },
  answers: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 5 },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center',
    minHeight: 62, paddingVertical: 13, gap: 10 },
  rowLabel: { fontSize: 17, fontWeight: '700', flex: 1 },
  answer: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' },
  actions: { gap: 9 },
  secondary: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  secondaryText: { fontSize: 15, fontWeight: '700' },
  sheet: { gap: 12 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sheetTitle: { fontFamily: 'CormorantGaramond_700Bold', fontSize: 34, flex: 1 },
  close: { width: 44, height: 44, borderWidth: 1, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  note: { borderWidth: 1, borderRadius: 10, padding: 12 },
  hint: { fontSize: 15, lineHeight: 21 },
  receipt: { flex: 1, justifyContent: 'center', gap: 16, paddingBottom: 12, paddingTop: 18 },
  stage: { alignSelf: 'center', width: 255, maxWidth: '100%', height: 233, justifyContent: 'center', alignItems: 'center' },
  confetti: { position: 'absolute', top: 0, width: 5, height: 9, borderRadius: 2 },
});
