import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../../theme/useColors';
import { generateSetId, type ActiveStrengthExercise, type ActiveSetEntry } from '../../utils/strengthSession';
import { formatPrescriptionWithSets } from '../../utils/prescriptionFormat';
import Button from '../ui/Button';
import DisclosureBody from '../ui/DisclosureBody';
import CustomExercisePicker from './CustomExercisePicker';

export default function StrengthWorkoutDraft({ name, onNameChange, exercises, onAdd, onUpdate, onRemove, unit, busy }: {
  name: string;
  onNameChange: (name: string) => void;
  exercises: readonly ActiveStrengthExercise[];
  onAdd: ComponentProps<typeof CustomExercisePicker>['onAdd'];
  onUpdate: (exercise: ActiveStrengthExercise) => void;
  onRemove: (id: string) => void;
  unit: 'lb' | 'kg';
  busy: boolean;
}) {
  const C = useColors();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  return (
    <View style={styles.stack}>
      <View style={styles.field}>
        <Text style={[styles.label, { color: C.textMuted }]}>Workout name</Text>
        <TextInput value={name} onChangeText={onNameChange} editable={!busy} maxLength={80}
          accessibilityLabel="Workout name" placeholder="e.g. Full body strength" placeholderTextColor={C.textDim}
          returnKeyType="done" style={[styles.input, { color: C.text, borderColor: C.border, backgroundColor: C.card }]} />
      </View>
      {exercises.length > 0 && <View style={[styles.card, { borderColor: C.border, backgroundColor: C.card }]}>
        {exercises.map(exercise => {
          const open = expanded === exercise.id;
          const sets = exercise.setEntries.length;
          const first = exercise.setEntries[0];
          const prescription = formatPrescriptionWithSets(sets, exercise.repScheme,
            first?.reps == null ? undefined : first.reps + ' reps');
          return (
            <View key={exercise.id} style={[styles.exercise, { borderBottomColor: C.separator }]}>
              <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setExpanded(open ? undefined : exercise.id)}
                style={styles.exerciseTitle}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={[styles.name, { color: C.text }]}>{exercise.name}</Text>
                  <Text style={[styles.label, { color: C.textMuted }]}>{prescription || sets + (sets === 1 ? ' set' : ' sets')}</Text>
                </View>
                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={C.textMuted} />
              </Pressable>
              <DisclosureBody open={open} style={styles.stack}>
                <View style={styles.setLine}>
                  <Text style={[styles.name, { color: C.text }]}>{sets} {sets === 1 ? 'set' : 'sets'}</Text>
                  <Button label="−" accessibilityLabel={'Remove a set from ' + exercise.name} size="sm" variant="secondary"
                    disabled={busy || sets <= 1} onPress={() => onUpdate({ ...exercise, sets: sets - 1, setEntries: exercise.setEntries.slice(0, -1) })} />
                  <Button label="+" accessibilityLabel={'Add a set to ' + exercise.name} size="sm" variant="secondary"
                    disabled={busy} onPress={() => onUpdate({
                      ...exercise, sets: sets + 1,
                      setEntries: [...exercise.setEntries, { ...first, id: generateSetId(), completed: false }],
                    })} />
                </View>
                <View style={styles.fields}>
                  {([
                    { name: 'Reps', key: 'reps', decimal: false },
                    { name: 'Weight (' + unit + ')', key: 'weight', decimal: true },
                    { name: 'Rest (sec)', key: 'restSeconds', decimal: false },
                  ] as const).map(field => {
                    const value = first?.[field.key];
                    function apply(text: string) {
                      const normalized = text.replace(',', '.');
                      if (!(field.decimal ? /^\d*(\.\d*)?$/ : /^\d*$/).test(normalized)) return;
                      const number = normalized === '' || normalized === '.' ? undefined : Number(normalized);
                      if (number != null && (!Number.isFinite(number) || field.key === 'restSeconds' && number > 600)) return;
                      const patch: Partial<ActiveSetEntry> = { [field.key]: number };
                      if (field.key === 'weight') patch.weightUnit = number == null ? undefined : unit;
                      onUpdate({ ...exercise, reps: field.key === 'reps' ? String(number ?? '') : exercise.reps,
                        setEntries: exercise.setEntries.map(set => ({ ...set, ...patch })) });
                    }
                    return <DraftNumber key={field.key} label={field.name} value={value} decimal={field.decimal} busy={busy} onChange={apply} />;
                  })}
                </View>
                <Button label="Remove exercise" accessibilityLabel={'Remove ' + exercise.name} size="sm" variant="tertiary"
                  disabled={busy} onPress={() => onRemove(exercise.id)} />
              </DisclosureBody>
            </View>
          );
        })}
      </View>}
      <Button label={pickerOpen ? 'Close exercise library' : 'Add exercise'} onPress={() => setPickerOpen(open => !open)}
        variant="secondary" disabled={busy} />
      <DisclosureBody open={pickerOpen} style={[styles.picker, { borderColor: C.border, backgroundColor: C.card }]}>
        <CustomExercisePicker disabled={busy} onAdd={exercise => { onAdd(exercise); setPickerOpen(false); }} />
      </DisclosureBody>
    </View>
  );
}

function DraftNumber({ label, value, decimal, busy, onChange }: {
  label: string; value?: number; decimal: boolean; busy: boolean; onChange: (text: string) => void;
}) {
  const C = useColors();
  const [input, setInput] = useState(value == null ? '' : String(value));
  return <View style={styles.numberField}>
    <Text style={[styles.label, { color: C.textMuted }]}>{label}</Text>
    <TextInput accessibilityLabel={label} value={input} editable={!busy} maxLength={6}
      keyboardType={decimal ? 'decimal-pad' : 'number-pad'} placeholder="—" placeholderTextColor={C.textDim}
      onChangeText={text => {
        if (!(decimal ? /^\d*([.,]\d*)?$/ : /^\d*$/).test(text)) return;
        if (label === 'Rest (sec)' && Number(text) > 600) return;
        setInput(text);
        onChange(text);
      }}
      style={[styles.input, { color: C.text, borderColor: C.border }]} />
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  field: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  label: { fontSize: 13, fontWeight: '600' },
  name: { fontSize: 16, fontWeight: '700' },
  card: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14 },
  exercise: { borderBottomWidth: StyleSheet.hairlineWidth },
  exerciseTitle: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  setLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  numberField: { flex: 1, minWidth: 80, gap: 4 },
  picker: { borderWidth: 1, borderRadius: 14, padding: 14 },
});
