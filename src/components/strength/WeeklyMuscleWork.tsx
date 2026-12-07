import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../../theme/useColors';
import { useStrengthStore } from '../../store/strengthStore';
import { useCustomWorkoutStore } from '../../store/customWorkoutStore';
import { summarizeExerciseVolume } from '../../utils/exerciseVolume';
import { displayLabel } from '../../utils/displayLabels';
import DisclosureBody from '../ui/DisclosureBody';

function WeeklySetBreakdown() {
  const C = useColors();
  const history = useStrengthStore(state => state.history);
  const logs = useCustomWorkoutStore(state => state.logs);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const update = () => setReady(useStrengthStore.persist.hasHydrated() && useCustomWorkoutStore.persist.hasHydrated());
    const stopStrength = useStrengthStore.persist.onFinishHydration(update);
    const stopCustom = useCustomWorkoutStore.persist.onFinishHydration(update);
    update();
    return () => { stopStrength(); stopCustom(); };
  }, []);
  if (!ready) return <Text style={[styles.copy, { color: C.textMuted }]}>Loading training history…</Text>;
  const volume = summarizeExerciseVolume(history, Date.now(), logs);
  const muscles = Object.entries(volume.muscles)
    .filter(([, counts]) => counts.directSets || counts.supportingSets || counts.practiceSets)
    .sort(([a], [b]) => displayLabel(a).localeCompare(displayLabel(b)));
  return (
    <View style={styles.breakdown}>
      <Text style={[styles.copy, { color: C.textMuted }]}>Saved this week · Sunday–Saturday</Text>
      {muscles.length ? muscles.map(([muscle, counts]) => (
        <View key={muscle} style={[styles.row, { borderTopColor: C.separator }]}>
          <Text style={[styles.muscle, { color: C.text }]}>{displayLabel(muscle)}</Text>
          <Text style={[styles.copy, { color: C.textMuted }]}>
            {counts.directSets} direct · {counts.supportingSets} supporting
            {counts.practiceSets ? ' · ' + counts.practiceSets + ' practice' : ''}
          </Text>
        </View>
      )) : <Text style={[styles.copy, { color: C.textMuted }]}>Completed sets appear here after you save a workout.</Text>}
      {volume.unclassifiedSets > 0 && <Text style={[styles.copy, { color: C.textMuted }]}>
        {volume.unclassifiedSets} working {volume.unclassifiedSets === 1 ? 'set has' : 'sets have'} no confirmed muscle tags.
      </Text>}
      <Text style={[styles.copy, { color: C.textMuted }]}>
        Counts reflect logged sets. Warm-ups are excluded, practice sets are counted separately, and drop-set stages count as one working sequence.
      </Text>
    </View>
  );
}

export default function WeeklyMuscleWork() {
  const C = useColors();
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
      <Pressable style={styles.toggle} accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(open => !open)}>
        <Text style={[styles.title, { color: C.text }]}>Weekly muscle work</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={C.textMuted} accessible={false} />
      </Pressable>
      <DisclosureBody open={expanded}><WeeklySetBreakdown /></DisclosureBody>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14 },
  toggle: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  breakdown: { paddingBottom: 14, gap: 8 },
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 5 },
  muscle: { fontSize: 14, fontWeight: '600' },
  copy: { fontSize: 13, lineHeight: 18 },
});
