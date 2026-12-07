import { StyleSheet, Text, View } from 'react-native';
import { useColors } from '../../theme/useColors';
import { spacingTokens } from '../../theme/tokens';
import ProgressBar from '../ui/ProgressBar';

export default function TodayWeekProgress({ completed, planned }: { completed: number; planned: number }) {
  const C = useColors();
  if (planned <= 0) return null;
  const count = completed + ' of ' + planned + ' complete';
  return (
    <View style={styles.progress}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={[styles.label, { color: C.text }]}>This week</Text>
        <Text style={[styles.count, { color: C.textMuted }]}>{count}</Text>
      </View>
      <ProgressBar animated height={7} label="Weekly scheduled workouts" valueText={count}
        progress={completed / planned} color={completed >= planned ? C.positive : C.primary} trackColor={C.border} />
    </View>
  );
}

const styles = StyleSheet.create({
  progress: { gap: 8, marginBottom: spacingTokens.space5 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  label: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  count: { fontSize: 13, fontVariant: ['tabular-nums'], flexShrink: 1 },
});
