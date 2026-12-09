import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';

import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import Button from '../../src/components/ui/Button';
import { useColors } from '../../src/theme/useColors';
import { spacingTokens, typographyTokens } from '../../src/theme/tokens';

const journal = [
  { day: 'TUE', kind: 'run', name: 'Easy run', detail: '35 min' },
  { day: 'THU', kind: 'lift', name: 'Strength', detail: 'Full body' },
  { day: 'FRI', kind: 'rest', name: 'Rest day', detail: 'Recovery' },
] as const;
const reveal = FadeInDown.duration(260).reduceMotion(ReduceMotion.System);

export default function WelcomeScreen() {
  const C = useColors();
  return (
    <OnboardingShell
      step={0}
      title="Make a week that works."
      subtitle="Plan your runs and lifts around your goals, schedule, and recent training."
      onNext={() => router.push('/onboarding/identity')}
      nextLabel="Build a plan · About 7 min"
    >
      <Animated.View entering={reveal} style={[styles.journal, { backgroundColor: C.card, borderColor: C.border }]}>
        <Text style={[styles.caption, { color: C.textMuted }]}>Example training week</Text>
        {journal.map(entry => (
          <View key={entry.day} style={[styles.row, { borderColor: C.separator }]}>
            <Text style={[styles.day, { color: C.textMuted }]}>{entry.day}</Text>
            <View style={[styles.dot, { backgroundColor: entry.kind === 'run' ? C.primary : entry.kind === 'lift' ? C.positive : C.border }]} />
            <View style={styles.copy}>
              <Text style={[styles.name, { color: C.text }]}>{entry.name}</Text>
              <Text style={[styles.caption, { color: C.textMuted }]}>{entry.detail}</Text>
            </View>
          </View>
        ))}
      </Animated.View>
      <Button label="Track a workout · About 1 min" variant="secondary" onPress={() =>
        router.push({ pathname: '/onboarding/identity', params: { entry: 'track' } })} />
    </OnboardingShell>
  );
}

const styles = StyleSheet.create({
  journal: { padding: spacingTokens.space4, borderRadius: 16, borderWidth: 1, gap: spacingTokens.space3 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 45, gap: spacingTokens.space3, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  day: { minWidth: 30, fontSize: typographyTokens.sizes.caption, fontWeight: '700' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  copy: { flex: 1 },
  name: { fontSize: typographyTokens.sizes.cardTitle, fontWeight: '700' },
  caption: { fontSize: typographyTokens.sizes.caption },
});
