import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../../theme/useColors';

export default function ChoiceDisclosure<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string;
  value?: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const C = useColors();
  const [open, setOpen] = useState(false);
  const selected = options.find(option => option.value === value);
  return (
    <View style={styles.field}>
      <Text style={{ color: C.text, fontWeight: '700' }}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityValue={{ text: selected?.label ?? 'Choose an option' }}
        accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => setOpen(current => !current)}
        style={[styles.trigger, { backgroundColor: C.primaryDim, borderColor: open ? C.primary : C.border }]}>
        <Text style={[styles.copy, { color: C.text }]}>{selected?.label ?? 'Choose an option'}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} color={C.text} size={17} />
      </Pressable>
      {open && <View style={[styles.options, { backgroundColor: C.cardAlt, borderColor: C.border }]}>
        {options.map(option => <Pressable key={option.value} accessibilityRole="button"
          accessibilityState={{ selected: option.value === value }} onPress={() => { onChange(option.value); setOpen(false); }}
          style={[styles.option, { borderColor: C.separator, backgroundColor: option.value === value ? C.primaryDim : C.cardAlt }]}>
          <Text style={[styles.copy, { color: C.text }]}>{option.label}</Text>
          {option.value === value ? <Ionicons name="checkmark" size={17} color={C.text} /> : null}
        </Pressable>)}
      </View>}
    </View>
  );
}
const styles = StyleSheet.create({
  field: { gap: 7, width: '100%' },
  trigger: { minHeight: 48, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  copy: { flex: 1, fontSize: 15, fontWeight: '600' },
  options: { borderWidth: 1, borderRadius: 10, overflow: 'hidden' },
  option: { minHeight: 44, paddingHorizontal: 13, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center' },
});
