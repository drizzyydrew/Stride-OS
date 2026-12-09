import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useState } from 'react';

import StrideDateField from '../../src/components/ui/StrideDateField';
import { todayDateOnly } from '../../src/utils/dateOnly';
import ChoiceDisclosure from '../../src/components/ui/ChoiceDisclosure';
import Input from '../../src/components/ui/Input';
import { useSettingsStore } from '../../src/store/settingsStore';
import { kmToMiles, milesToKm } from '../../src/utils/units';
import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { colors }  from '../../src/theme/colors';
import { spacing } from '../../src/theme/spacing';
import { FontSize, FontWeight } from '../../src/theme/tokens';

function Stepper({
  label, value, display, onInc, onDec,
}: { label: string; value: number; display: string; onInc: () => void; onDec: () => void }) {
  return (
    <View style={s.stepRow}>
      <Text style={s.stepLabel}>{label}</Text>
      <View style={s.stepControls}>
        <View style={s.stepBtn} onStartShouldSetResponder={() => true}
          // biome-ignore lint: intentional
          onResponderRelease={onDec}>
          <Text style={s.stepBtnText}>−</Text>
        </View>
        <Text style={s.stepValue}>{display}</Text>
        <View style={s.stepBtn} onStartShouldSetResponder={() => true}
          // biome-ignore lint: intentional
          onResponderRelease={onInc}>
          <Text style={s.stepBtnText}>+</Text>
        </View>
      </View>
    </View>
  );
}

export default function ExperienceScreen() {
  const { data, updateData } = useOnboardingStore();
  const [years,  setYears]  = useState(data.yearsRunning);

  const metric = useSettingsStore(state => state.units === 'metric');
  const unit = metric ? 'km' : 'mi';
  const [weekly, setWeekly] = useState(() => String(Math.round(metric ? milesToKm(data.weeklyMileage) ?? 0 : data.weeklyMileage)));
  const [longestDate, setLongestDate] = useState(data.longestRunEverDate);
  const [confidence, setConfidence] = useState(data.recentLongRunConfidence);
  const weeklyValid = /^\d{1,3}$/.test(weekly) && Number(weekly) <= 300;
  const miles = metric ? kmToMiles(Number(weekly)) ?? 0 : Number(weekly);
  const distanceText = (value: number | undefined) => value === undefined ? ''
    : String(Math.round(metric ? milesToKm(value) ?? 0 : value));
  const [longestEver, setLongestEver] = useState(() => distanceText(data.longestRunEverMiles));
  const [longestRecent, setLongestRecent] = useState(() => distanceText(data.longestRunLastSixMonthsMiles));
  const parseDistance = (value: string) => {
    const input = value.trim().replace(',', '.');
    if (!input) return undefined;
    const number = /^\d{1,3}$/.test(input) && Number(input) <= 300 ? Number(input) : NaN;
    return metric ? kmToMiles(number) ?? NaN : number;
  };
  const everMiles = longestEver === distanceText(data.longestRunEverMiles)
    ? data.longestRunEverMiles : parseDistance(longestEver);
  const recentMiles = longestRecent === distanceText(data.longestRunLastSixMonthsMiles)
    ? data.longestRunLastSixMonthsMiles : parseDistance(longestRecent);
  const invalidDistance = (value: number | undefined) => value !== undefined && (!Number.isFinite(value) || value < 0);
  const everError = invalidDistance(everMiles) ? 'Enter a whole number from 0 to 300.' : undefined;
  const recentError = invalidDistance(recentMiles) ? 'Enter a whole number from 0 to 300.'
    : everMiles !== undefined && recentMiles !== undefined && recentMiles > everMiles
      ? 'Your recent distance must be at or below your longest run ever.' : undefined;

  function handleNext() {
    if (everError || recentError || !weeklyValid) return;
    updateData({
      yearsRunning: years,
      weeklyMileage: miles,
      longestRunEverMiles: everMiles,
      longestRunEverDate: everMiles ? longestDate : undefined,
      recentLongRunConfidence: recentMiles ? confidence : undefined,
      longestRunLastSixMonthsMiles: recentMiles,
      runningDistanceReportedAt: recentMiles === undefined ? undefined
        : recentMiles === data.longestRunLastSixMonthsMiles && data.runningDistanceReportedAt
          ? data.runningDistanceReportedAt
          : Date.now(),
    });
    router.push('/onboarding/race');
  }

  return (
    <OnboardingShell
      step={3}
      displayStep={7}
      title="Your running background"
      subtitle="Helps calibrate training load and progression pace."
      showSkip onSkip={() => router.push('/onboarding/race')}
      onNext={handleNext}
      nextEnabled={!everError && !recentError && weeklyValid}
      onBack={() => router.back()}
    >
      <Stepper
        label="Years Running"
        value={years}
        display={years === 0 ? 'Less than 1 year' : `${years} ${years === 1 ? 'year' : 'years'}`}
        onInc={() => setYears(v => Math.min(40, v + 1))}
        onDec={() => setYears(v => Math.max(0, v - 1))}
      />
      <Input label={`Current weekly distance (${unit})`} value={weekly} onChangeText={setWeekly}
        keyboardType="number-pad" maxLength={3} helperText="Think about a typical week over the past month." />
      <Input label="Longest run ever" keyboardType="number-pad" maxLength={3} placeholder={unit}
        helperText="Optional" errorText={everError} value={longestEver} onChangeText={setLongestEver} />
      {everMiles && everMiles > 0 ? <StrideDateField label="When was it? · Optional"
        value={longestDate ?? todayDateOnly()} onChange={setLongestDate} maxDate={todayDateOnly()} /> : null}
      <Input label="Longest run in the past 6 months" keyboardType="number-pad" maxLength={3} placeholder={unit}
        helperText="Optional · Enter 0 if you haven’t run in that time." errorText={recentError}
        value={longestRecent} onChangeText={value => { setLongestRecent(value); setConfidence(undefined); }} />
      {recentMiles && recentMiles > 0 && !recentError ? <ChoiceDisclosure
        label={`How confident are you running ${longestRecent} ${unit} today?`} value={confidence}
        options={Array.from({ length: 11 }, (_, value) => ({ value, label: value === 0 ? "0 · A snowball’s chance in hell"
          : value === 5 ? '5 · Not my first choice, but I think I can do it' : value === 10 ? '10 · A piece of cake' : String(value) }))}
        onChange={setConfidence} /> : null}
    </OnboardingShell>
  );
}

const s = StyleSheet.create({
  stepRow: {
    backgroundColor: colors.card,
    borderRadius:    12,
    padding:         spacing.md,
    borderWidth:     1,
    borderColor:     colors.border,
    gap:             spacing.sm,
  },
  stepLabel: {
    color:      colors.textMuted,
    fontSize:   FontSize.xs,
    fontWeight: FontWeight.medium,
  },
  stepControls: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
  },
  stepBtn: {
    width:           44,
    height:          44,
    borderRadius:    8,
    backgroundColor: colors.border,
    alignItems:      'center',
    justifyContent:  'center',
  },
  stepBtnText: {
    color:      colors.text,
    fontSize:   22,
    fontWeight: FontWeight.bold,
    lineHeight: 26,
  },
  stepValue: {
    color:      colors.text,
    fontSize:   FontSize.md,
    fontWeight: FontWeight.black,
  },
  note: {
    color:      colors.textSubtle,
    fontSize:   FontSize.xs,
    lineHeight: 18,
  },
});
