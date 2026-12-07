import { Pressable, StyleSheet, Text } from 'react-native';
import AchievementBadge from './AchievementBadge';
import type { UnitSystem } from '../../store/settingsStore';
import { useColors } from '../../theme/useColors';
import type { EvaluatedAchievement } from '../../utils/achievementSystem';

export default function AchievementTile({ item, units, onPress, showStatus = false }: {
  item: EvaluatedAchievement;
  units: UnitSystem;
  onPress: () => void;
  showStatus?: boolean;
}) {
  const C = useColors();
  const earned = item.state !== 'locked';
  const date = item.achievedDate
    ? new Date(item.achievedDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : null;

  return (
    <Pressable
      style={({ pressed }) => [s.tile, pressed && { backgroundColor: C.cardAlt }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.accessibilityLabel}
      accessibilityHint="Opens badge details"
    >
      <AchievementBadge id={item.id} category={item.category} size="medium" earned={earned}
        unitSystem={units} remainingDays={item.family === 'streaks' ? item.remaining : 0} />
      <Text style={[s.label, { color: C.text }]}>{item.shortTitle || item.title}</Text>
      {showStatus ? <Text style={[s.status, { color: C.textMuted }]}>{earned ? date ?? 'Earned' : 'Locked'}</Text> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  tile: { minHeight: 44, flex: 1, alignSelf: 'stretch', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 8, borderRadius: 12, gap: 4 },
  label: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  status: { fontSize: 12, lineHeight: 16, textAlign: 'center' },
});
