import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useColors } from '../../theme/useColors';

export default function AnalysisProgress({ photo, progress }: {
  photo: boolean;
  progress: { processed: number; total: number } | null;
}) {
  const C = useColors();
  const percentage = progress && progress.total > 0
    ? Math.floor(Math.max(0, Math.min(1, progress.processed / progress.total)) * 100)
    : null;
  const label = photo ? 'Analyzing your photo' : 'Analyzing your video';
  const status = percentage === 100
    ? 'Preparing your review'
    : photo ? 'Locating body landmarks' : 'Checking movement across frames';

  return (
    <View style={[styles.panel, { backgroundColor: C.card, borderColor: C.border }]}>
      <View style={styles.row}>
        {percentage === null && <ActivityIndicator size="small" color={C.primary} />}
        <Text style={[styles.title, { color: C.text }]} accessibilityRole="header">{label}</Text>
      </View>
      <Text style={[styles.status, { color: C.textMuted }]} accessibilityLiveRegion="polite">{status}</Text>
      {percentage !== null && (
        <View style={[styles.track, { backgroundColor: C.border }]} accessibilityRole="progressbar"
          accessibilityLabel="Frames analyzed" accessibilityValue={{ min: 0, max: 100, now: percentage }}>
          <View style={[styles.fill, { backgroundColor: C.primary, width: `${percentage}%` }]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 18, gap: 8, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flexShrink: 1, fontSize: 18, fontWeight: '700' },
  status: { fontSize: 14, lineHeight: 20 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', marginTop: 5 },
  fill: { height: '100%', borderRadius: 2 },
});
