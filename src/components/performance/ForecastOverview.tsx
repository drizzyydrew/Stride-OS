import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useColors } from '../../theme/useColors';
import type { ForecastMetricKey, ForecastReport } from '../../utils/forecastPresentation';

export default function ForecastOverview({
  takeaway,
  reports,
  onMetricPress,
  onOpenForecast,
}: {
  takeaway: string;
  reports: ForecastReport[];
  onMetricPress: (metric: ForecastMetricKey) => void;
  onOpenForecast?: () => void;
}) {
  const C = useColors();

  return (
    <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Performance Forecast</Text>
      <Text style={[styles.takeaway, { color: C.textMuted }]}>{takeaway}</Text>
      {reports.map(metric => (
        <Pressable
          key={metric.key}
          accessibilityRole="button"
          accessibilityLabel={`${metric.label}, ${metric.value}, ${metric.context}`}
          accessibilityHint="Opens the metric report"
          onPress={() => onMetricPress(metric.key)}
          style={({ pressed }) => [styles.row, { borderColor: C.border, opacity: pressed ? 0.64 : 1 }]}
        >
          <View style={styles.rowText}>
            <Text style={[styles.label, { color: C.text }]}>{metric.label}</Text>
            <Text style={[styles.context, { color: C.textMuted }]}>{metric.context}</Text>
          </View>
          <Text style={[styles.value, { color: C.primary }]}>{metric.value}</Text>
          <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
        </Pressable>
      ))}
      {onOpenForecast ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpenForecast}
          style={({ pressed }) => [styles.row, { borderColor: C.border, opacity: pressed ? 0.64 : 1 }]}
        >
          <Text style={[styles.rowText, styles.label, { color: C.primary }]}>Open full forecast</Text>
          <Ionicons name="arrow-forward" size={16} color={C.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingTop: 16 },
  title: { fontSize: 19, fontWeight: '800' },
  takeaway: { fontSize: 14, lineHeight: 20, marginTop: 5, marginBottom: 14 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56,
    paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, minWidth: 0 },
  label: { fontSize: 14, fontWeight: '700' },
  context: { fontSize: 12, marginTop: 3 },
  value: { fontSize: 14, fontWeight: '800', maxWidth: '40%', textAlign: 'right', fontVariant: ['tabular-nums'] },
});
