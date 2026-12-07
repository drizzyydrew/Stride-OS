import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import ProgressBar from '../../components/ui/ProgressBar';
import { useColors } from '../../theme/useColors';
import { RUN_LEVEL_DEFINITIONS, type RunLevelDefinition } from './runLevelDefinitions';
import type { UnitSystem } from '../../store/settingsStore';

type Props = {
  currentMeters: number;
  units: UnitSystem;
  style?: StyleProp<ViewStyle>;
};

function formatDistanceMeters(meters: number, units: UnitSystem): string {
  if (units === 'metric') return `${Math.round(meters / 1000).toLocaleString()} km`;
  return `${Math.round(meters / 1609.344).toLocaleString()} mi`;
}

function formatLifetimeDistance(meters: number, units: UnitSystem): string {
  if (units === 'metric') return `${Math.round(meters / 1000).toLocaleString()} lifetime km`;
  return `${Math.round(meters / 1609.344).toLocaleString()} lifetime miles`;
}

export function currentRunLevel(cumulativeMeters: number): RunLevelDefinition {
  return [...RUN_LEVEL_DEFINITIONS].reverse().find(level => cumulativeMeters >= level.thresholdMeters)
    ?? RUN_LEVEL_DEFINITIONS[0];
}

export function nextRunLevel(cumulativeMeters: number): RunLevelDefinition | null {
  return RUN_LEVEL_DEFINITIONS.find(level => cumulativeMeters < level.thresholdMeters) ?? null;
}

export default function RunLevelProgress({ currentMeters, units, style }: Props) {
  const C = useColors();
  const current = currentRunLevel(currentMeters);
  const next = nextRunLevel(currentMeters);
  const previousThreshold = current.thresholdMeters;
  const nextThreshold = next?.thresholdMeters ?? current.thresholdMeters;
  const ratio = next
    ? Math.max(0, Math.min(1, (currentMeters - previousThreshold) / Math.max(1, nextThreshold - previousThreshold)))
    : 1;
  const remaining = next ? Math.max(0, next.thresholdMeters - currentMeters) : 0;
  const remainingLabel = next ? `${formatDistanceMeters(remaining, units)} to ${next.title}` : 'Highest run level reached';

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.header}>
        <View style={styles.level}>
          <Text style={[styles.kicker, { color: C.textDim }]}>CURRENT LEVEL</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>{current.title}</Text>
        </View>
        <Text style={[styles.total, { color: C.textMuted }]}>{formatLifetimeDistance(currentMeters, units)}</Text>
      </View>
      <ProgressBar label="Run Level progress" valueText={remainingLabel} progress={ratio}
        height={8} color={C.warning} trackColor={C.border} />
      <View style={styles.footer}>
        <Text style={[styles.remaining, { color: C.warning }]}>{remainingLabel}</Text>
        <Text style={[styles.target, { color: C.textDim }]}>{formatDistanceMeters(nextThreshold, units)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  level: { flexShrink: 1 },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { fontSize: 19, fontWeight: '800' },
  total: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  remaining: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  target: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
});
