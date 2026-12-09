import { useEffect, useSyncExternalStore } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { startHealthRestore, loadHealthRestoreStatus, subscribeHealthRestore, healthRestoreSnapshot } from '../../lib/healthRestoreJob';
import { useColors } from '../../theme/useColors';

/**
 * Adds supported missing Apple Health workouts and routes while preserving
 * existing edits and excluding deleted StrideOS workouts.
 */
export default function HealthRestoreCard({ compact = false }: { compact?: boolean }) {
  const C = useColors();
  const { status, progress, message } = useSyncExternalStore(subscribeHealthRestore, healthRestoreSnapshot);
  const busy = status === 'running';
  const label = busy ? progress : status === 'paused' || status === 'error' ? 'Resume Apple Health restore' : 'Restore from Apple Health';
  useEffect(() => { void loadHealthRestoreStatus().catch(() => {}); }, []);

  return (
    <View style={[styles.card, compact && styles.compact, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
      {!compact ? (
        <Text style={[styles.body, { color: C.textMuted }]}>
          Import missing workouts and GPS routes from Apple Health. StrideOS keeps your edits and leaves deleted workouts out of your history.
        </Text>
      ) : null}
      <TouchableOpacity
        style={[styles.button, { backgroundColor: C.primaryDim, opacity: busy ? 0.7 : 1 }]}
        onPress={startHealthRestore}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel="Restore activity history from Apple Health"
      >
        {busy ? <ActivityIndicator size="small" color={C.primary} /> : <Ionicons name="heart-circle-outline" size={18} color={C.primary} />}
        <Text style={[styles.buttonText, { color: C.primary }]}>{label}</Text>
      </TouchableOpacity>
      {busy || message ? <Text accessibilityLiveRegion="polite" style={[styles.body, { color: C.textMuted }]}>
        {busy ? 'You can keep using StrideOS while your history imports.' : message}
      </Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10, marginTop: 12, alignSelf: 'stretch' },
  compact: { padding: 0, borderWidth: 0, backgroundColor: 'transparent' },
  body: { fontSize: 13, lineHeight: 18 },
  button: { minHeight: 44, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  buttonText: { fontSize: 14, fontWeight: '700' },
});
