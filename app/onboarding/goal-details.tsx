import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import ChoiceDisclosure from '../../src/components/ui/ChoiceDisclosure';
import Input from '../../src/components/ui/Input';
import StrideDateField from '../../src/components/ui/StrideDateField';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { useColors } from '../../src/theme/useColors';
import { isValidDateOnly, todayDateOnly } from '../../src/utils/dateOnly';
import type { RaceDistance } from '../../src/types/training';

const distances: { value: RaceDistance; label: string }[] = [
  { value: '5k', label: '5K' }, { value: '10k', label: '10K' }, { value: 'half_marathon', label: 'Half marathon' }, { value: 'marathon', label: 'Marathon' },
];
export default function GoalDetailsScreen() {
  const C = useColors();
  const { data, updateData } = useOnboardingStore();
  const race = data.goalIntent?.priorities.includes('race_prep') ?? data.goalType === 'race_prep';
  const today = todayDateOnly();
  const [start, setStart] = useState(data.programStartDate && data.programStartDate >= today ? data.programStartDate : today);
  const [date, setDate] = useState(data.raceDate);
  const [name, setName] = useState(race ? data.raceName : data.goalRaceLabel);
  const [distance, setDistance] = useState(data.raceDistance);
  const validRace = isValidDateOnly(date) && date >= start;
  const weeks = validRace ? Math.max(1, Math.ceil((Date.parse(date) - Date.parse(start)) / 604800000)) : null;
  function advance() {
    if (!isValidDateOnly(start) || (race && (!validRace || !name.trim()))) return;
    updateData({ programStartDate: start, goalRaceLabel: name.trim(), raceDate: race ? date : '', raceName: race ? name.trim() : '', raceDistance: distance,
      primaryGoal: data.goalType === 'race_prep' ? distance : 'general_fitness',
      goalIntent: data.goalIntent && { ...data.goalIntent, ...(race ? { eventName: name.trim(), eventDate: date } : {}) } });
    router.push('/onboarding/experience');
  }
  return <OnboardingShell step={2} displayStep={6} title={race ? 'Your race' : 'When do you start?'}
    onBack={() => router.back()} onNext={advance} nextEnabled={!race || !!(name.trim() && validRace)}
    showSkip={!race} onSkip={advance}>
    {race ? <>
      <Input label="Race name" value={name} onChangeText={setName} placeholder="Eugene Marathon" />
      <ChoiceDisclosure label="Distance" value={distance} options={distances} onChange={setDistance} />
      <StrideDateField label="Race date" value={date || start} minDate={start} onChange={setDate} />
      {!date ? <Text style={{ color: C.textMuted }}>Choose your race date to set the block length.</Text> : null}
      {weeks ? <Text style={{ color: C.text, fontWeight: '700' }}>{weeks} {weeks === 1 ? 'week' : 'weeks'} until race day</Text> : null}
    </> : <Input label="Name your goal · Optional" value={name} onChangeText={setName} />}
    <StrideDateField label="Program start date" value={start} minDate={today} onChange={setStart} />
  </OnboardingShell>;
}
