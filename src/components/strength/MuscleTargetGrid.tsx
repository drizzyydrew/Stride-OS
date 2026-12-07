import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '../../theme/useColors';

const SPOTS = [
  { x: 16, y: 18, tags: ['shoulders', 'upper_back', 'traps'] },
  { x: 32, y: 18, tags: ['shoulders', 'upper_back', 'traps'] },
  { x: 24, y: 22, tags: ['chest', 'back', 'lats', 'thoracic_spine'] },
  { x: 12, y: 29, tags: ['biceps', 'triceps', 'forearms', 'grip', 'elbows'] },
  { x: 36, y: 29, tags: ['biceps', 'triceps', 'forearms', 'grip', 'elbows'] },
  { x: 24, y: 33, tags: ['core', 'abs', 'obliques', 'lower_back', 'back'] },
  { x: 20, y: 41, tags: ['hips', 'hip_flexors', 'glutes', 'adductors'] },
  { x: 28, y: 41, tags: ['hips', 'hip_flexors', 'glutes', 'adductors'] },
  { x: 20, y: 50, tags: ['quads', 'hamstrings', 'knees'] },
  { x: 28, y: 50, tags: ['quads', 'hamstrings', 'knees'] },
  { x: 19, y: 60, tags: ['calves', 'ankles', 'feet'] },
  { x: 29, y: 60, tags: ['calves', 'ankles', 'feet'] },
];

export default function MuscleTargetGrid({ options, selected, multiple = false, onSelect, testIdPrefix }: {
  options: readonly { value: string; label: string }[];
  selected: readonly string[];
  multiple?: boolean;
  onSelect: (value: string) => void;
  testIdPrefix?: string;
}) {
  const C = useColors();
  return (
    <View style={styles.grid}>
      {options.map(option => {
        const active = selected.includes(option.value);
        const tag = option.value.toLowerCase().replace(/[ -]+/g, '_');
        const spots = SPOTS.filter(spot => spot.tags.includes(tag));
        return (
          <Pressable
            key={option.value}
            testID={testIdPrefix ? `${testIdPrefix}${option.value}` : undefined}
            accessibilityRole={multiple ? 'checkbox' : 'radio'}
            accessibilityState={{ checked: active }}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [
              styles.tile,
              { backgroundColor: active ? C.primaryDim : C.cardAlt, borderColor: active ? C.primary : C.border },
              pressed && { opacity: 0.75 },
            ]}
          >
            {spots.length > 0 && (
              <View style={styles.figure} accessible={false} importantForAccessibility="no-hide-descendants">
                <View style={[styles.head, { backgroundColor: C.textDim }]} />
                <View style={[styles.torso, { backgroundColor: C.textDim }]} />
                {[false, true].map(right => (
                  <View key={String(right)} style={StyleSheet.absoluteFill}>
                    <View style={[styles.arm, { backgroundColor: C.textDim, left: right ? 32 : 12,
                      transform: [{ rotate: right ? '-15deg' : '15deg' }] }]} />
                    <View style={[styles.leg, { backgroundColor: C.textDim, left: right ? 24 : 16,
                      transform: [{ rotate: right ? '-5deg' : '5deg' }] }]} />
                  </View>
                ))}
                {spots.map(({ x, y }) => (
                  <View key={`${x}-${y}`} style={[styles.spot, { left: x - 4, top: y - 4, backgroundColor: C.primary }]} />
                ))}
              </View>
            )}
            <Text style={[styles.label, { color: active ? C.text : C.textMuted }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: { width: '31.5%', minHeight: 56, padding: 6, justifyContent: 'center', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 10 },
  label: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  figure: { width: 48, height: 66 },
  head: { position: 'absolute', top: 1, left: 20, width: 8, height: 11, borderRadius: 7, opacity: 0.56 },
  torso: { position: 'absolute', top: 13, left: 15, width: 18, height: 28, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 5, borderBottomRightRadius: 5, opacity: 0.44 },
  arm: { position: 'absolute', top: 15, width: 4, height: 24, borderRadius: 3, opacity: 0.46 },
  leg: { position: 'absolute', top: 36, width: 8, height: 29, borderRadius: 4, opacity: 0.46 },
  spot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, opacity: 0.95 },
});
