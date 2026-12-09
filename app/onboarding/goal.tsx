import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { useColors } from '../../src/theme/useColors';
import { GOAL_PROFILE_LABELS, legacyGoalForProfile, legacySupportingForIntent, profileForLegacyGoal } from '../../src/utils/goalIntent';
import type { GoalProfileId } from '../../src/types/goalIntent';

const OPTIONS: GoalProfileId[] = ['running', 'aerobic_base', 'get_faster', 'run_farther', 'get_stronger', 'race_prep', 'hybrid', 'general_fitness'];

function ReorderGoal({ goal, index, count, move }: { goal: GoalProfileId; index: number; count: number; move: (offset: number) => void }) {
  const C = useColors();
  const offset = useSharedValue(0);
  const dragging = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const gesture = Gesture.Pan().activateAfterLongPress(180).runOnJS(true).onUpdate(event => { offset.value = event.translationY; })
    .onEnd(event => { move(Math.round(event.translationY / 54)); }).onFinalize(() => { offset.value = withTiming(0, { duration: 130 }); });
  return <Animated.View style={[s.row, { backgroundColor: C.card, borderColor: C.border }, dragging]}>
    <Text style={[s.copy, { color: C.text }]}>{index + 1}. {GOAL_PROFILE_LABELS[goal]}</Text>
    <GestureDetector gesture={gesture}>
      <View accessible accessibilityRole="adjustable" accessibilityLabel={'Reorder ' + GOAL_PROFILE_LABELS[goal]}
        accessibilityValue={{ min: 1, max: count, now: index + 1 }}
        accessibilityActions={[{ name: 'increment', label: 'Move lower' }, { name: 'decrement', label: 'Move higher' }]}
        onAccessibilityAction={event => move(event.nativeEvent.actionName === 'increment' ? 1 : -1)} style={s.handle}>
        <View style={{ width: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 2 }} accessible={false}>
          {Array.from({ length: 6 }, (_, dot) => <View key={dot} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: C.textMuted }} />)}
        </View>
      </View>
    </GestureDetector>
  </Animated.View>;
}

export default function GoalScreen() {
  const C = useColors();
  const { data, updateData } = useOnboardingStore();
  const scroller = useRef<ScrollView>(null);
  const [goals, setGoals] = useState<GoalProfileId[]>(() => data.goalIntent?.priorities ?? (data.programStartDate
    ? [profileForLegacyGoal(data.goalType), ...(data.secondaryGoalTypes ?? []).map(profileForLegacyGoal)] : []));
  const [error, setError] = useState('');
  function toggle(goal: GoalProfileId) {
    setError('');
    if (goals.includes(goal)) setGoals(current => current.filter(item => item !== goal));
    else if (goals.length < 3) setGoals(current => [...current, goal]);
    else setError('Choose up to three goals. Deselect one to add another.');
  }
  function move(index: number, offset: number) {
    const destination = Math.max(0, Math.min(goals.length - 1, index + offset));
    if (destination === index) return;
    const next = [...goals];
    next.splice(destination, 0, next.splice(index, 1)[0]!);
    setGoals(next);
  }
  function advance(skip: boolean) {
    const priorities = skip || !goals.length ? ['general_fitness' as const] : goals;
    const primary = legacyGoalForProfile(priorities[0]!);
    const goalIntent = { version: 1 as const, priorities };
    updateData({ goalIntent, goalType: primary, secondaryGoalTypes: legacySupportingForIntent(goalIntent),
      primaryGoal: primary === 'race_prep' ? data.raceDistance : 'general_fitness',
      ...(priorities.includes('race_prep') ? {} : { raceName: '', raceDate: '' }) });
    router.push('/onboarding/goal-details' as never);
  }
  return <OnboardingShell step={2} displayStep={5} title="What are your goals?"
    subtitle="Choose up to three in priority order. You can reorder them below."
    scrollRef={scroller} onBack={() => router.back()} onNext={() => advance(false)} nextEnabled={goals.length > 0}
    showSkip onSkip={() => advance(true)}
    accessory={goals.length ? <Pressable accessibilityRole="button" accessibilityLabel="Go to goal order"
      onPress={() => scroller.current?.scrollToEnd({ animated: true })}
      style={[s.jump, { backgroundColor: C.card, borderColor: C.border }]}><Ionicons name="arrow-down" size={21} color={C.text} /></Pressable> : null}>
    <View style={{ gap: 8 }}>
      {OPTIONS.map(goal => {
        const position = goals.indexOf(goal);
        const selected = position >= 0;
        return <Pressable key={goal} accessibilityRole="button" accessibilityState={{ selected }}
          accessibilityValue={selected ? { text: 'Priority ' + (position + 1) } : undefined} onPress={() => toggle(goal)}
          style={[s.row, { backgroundColor: selected ? C.primaryDim : C.card, borderColor: selected ? C.primary : C.border }]}>
          <Text style={[s.copy, { color: C.text }]}>{goal === 'general_fitness' ? 'Just here for a good time' : GOAL_PROFILE_LABELS[goal]}</Text>
          {selected ? <Text style={[s.number, { backgroundColor: C.primary, color: C.bg }]}>{position + 1}</Text> : null}
        </Pressable>;
      })}
    </View>
    {error ? <Text accessibilityRole="alert" style={{ color: C.critical }}>{error}</Text> : null}
    {goals.length ? <View style={{ gap: 6 }}>
      <Text accessibilityRole="header" style={{ color: C.text, fontSize: 18, fontWeight: '700' }}>Your goal order</Text>
      <Text style={{ color: C.textMuted }}>Press and hold a handle to reorder.</Text>
      {goals.map((goal, index) => <ReorderGoal key={goal} goal={goal} index={index} count={goals.length} move={offset => move(index, offset)} />)}
    </View> : null}
  </OnboardingShell>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, gap: 8 },
  copy: { flex: 1, fontSize: 15, fontWeight: '700', paddingVertical: 7 },
  number: { width: 25, lineHeight: 25, textAlign: 'center', borderRadius: 12, overflow: 'hidden', fontWeight: '800' },
  handle: { height: 46, width: 44, alignItems: 'center', justifyContent: 'center' },
  jump: { alignSelf: 'flex-end', width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: 7 },
});
