import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../../theme/useColors';
import { spacingTokens } from '../../theme/tokens';

export default function TodayCheckInRow({ saved, onOpen }: { saved: boolean; onOpen: () => void }) {
  const C = useColors();
  return (
    <Pressable style={[styles.row, { borderColor: C.separator }]} accessibilityRole="button" onPress={onOpen}>
      <Text style={[styles.title, { color: C.text }]}>{saved ? 'Update daily check-in' : 'Daily check-in'}</Text>
      <Text style={[styles.status, { color: C.textMuted }]}>{saved ? 'Saved' : 'Optional'}</Text>
      <Ionicons name="chevron-forward" size={17} color={C.textSecondary} accessible={false} />
    </Pressable>
  );
}
const styles = StyleSheet.create({
  row: { minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 2, marginBottom: spacingTokens.space4 },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  status: { fontSize: 13, flexShrink: 1 },
});
