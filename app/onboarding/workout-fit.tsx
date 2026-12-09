import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import ChoiceDisclosure from '../../src/components/ui/ChoiceDisclosure';
import StrengthSessionFit from '../../src/components/strength/StrengthSessionFit';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { useColors } from '../../src/theme/useColors';
import type { TrainingDay } from '../../src/types/athlete';

const durations = [15, 20, 25, 30, 40, 45, 60, 75, 90, 120].map(value => ({ value, label: `${value} minutes` }));
const defaults = [{ value: 0, label: 'No preference' }, ...durations];
const overrides = [{ value: 0, label: 'Use weekday or weekend time' }, ...durations];

export default function WorkoutFitScreen() {
  const C = useColors();
  const { data, updateData } = useOnboardingStore();
  const [weekday, setWeekday] = useState(data.weekdayWorkoutMinutes ?? 0);
  const [weekend, setWeekend] = useState(data.weekendWorkoutMinutes ?? 0);
  const [byDay, setByDay] = useState(data.workoutMinutesByDay ?? {});
  const [equipment, setEquipment] = useState(data.strengthEquipment);
  const [expanded, setExpanded] = useState(false);
  const advance = () => router.push('/onboarding/injury');
  function changeDay(day: TrainingDay, value: number) {
    const next = { ...byDay };
    if (value) next[day] = value;
    else delete next[day];
    setByDay(next);
  }
  return <OnboardingShell step={7} displayStep={11} title="Customize your workouts"
    subtitle="Choose how much time you have and what equipment you can use."
    onBack={() => router.back()} showSkip onSkip={advance}
    onNext={() => {
      updateData({ weekdayWorkoutMinutes: weekday || undefined, weekendWorkoutMinutes: weekend || undefined,
        workoutMinutesByDay: byDay, strengthEquipment: equipment });
      advance();
    }}>
    <ChoiceDisclosure label="Weekdays" value={weekday} options={defaults} onChange={setWeekday} />
    <ChoiceDisclosure label="Weekends" value={weekend} options={defaults} onChange={setWeekend} />
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      onPress={() => setExpanded(value => !value)}
      style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ color: C.text, fontWeight: '600', flex: 1 }}>Set a different time for a day</Text>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={C.textMuted} />
    </Pressable>
    {expanded ? data.availableDays.map(day => <ChoiceDisclosure key={day} label={day} value={byDay[day] ?? 0}
      options={overrides} onChange={value => changeDay(day, value)} />) : null}
    <StrengthSessionFit hideDuration defaultOpen
      description="Choose the equipment you can train with."
      value={{ strengthLevel: data.strengthLevel, strengthEquipment: equipment }}
      onChange={patch => setEquipment(patch.strengthEquipment)} />
  </OnboardingShell>;
}
