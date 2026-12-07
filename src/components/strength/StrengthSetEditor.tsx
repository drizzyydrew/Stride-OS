import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import Animated, { ZoomIn, ReduceMotion } from 'react-native-reanimated';
import { useActiveStrengthSessionStore } from '../../store/activeStrengthSessionStore';
import { useSettingsStore } from '../../store/settingsStore';
import { strengthWeightForDisplay } from '../../utils/strengthDesign';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { ActiveSetEntry, BandLevel, EquipmentType } from '../../utils/strengthSession';
import { useColors } from '../../theme/useColors';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../lib/localDataOwner';

const BAND_LEVELS: BandLevel[] = ['extra_light', 'light', 'medium', 'heavy', 'extra_heavy', 'custom'];

function nextBandLevel(current: BandLevel | undefined): BandLevel {
  const index = current ? BAND_LEVELS.indexOf(current) : -1;
  return BAND_LEVELS[(index + 1) % BAND_LEVELS.length] ?? 'light';
}

function bandLabel(level: BandLevel | undefined): string {
  if (!level) return 'Band';
  return level.replace('_', ' ').replace(/\b\w/g, character => character.toUpperCase());
}

function numericValue(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const normalized = value.trim().replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(normalized)) return undefined;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export function playStrengthStepHaptic() {
  if (useSettingsStore.getState().workoutHapticsEnabled) void impactAsync(ImpactFeedbackStyle.Light).catch(() => undefined);
}

export default function StrengthSetEditor({
  sets,
  equipmentType,
  workoutId,
  exerciseId,
  targetRpe,
  weightUnit,
  onAdd,
  onDuplicate,
  onRemove,
  onEdit,
  onToggleWarmup,
  onToggleCompleted,
}: {
  sets: ActiveSetEntry[];
  equipmentType?: EquipmentType;
  workoutId: string;
  exerciseId: string;
  targetRpe?: number;
  weightUnit: 'lb' | 'kg';
  onAdd: () => void;
  onDuplicate: (setId: string) => void;
  onRemove: (setId: string) => void;
  onEdit: (setId: string, patch: Partial<Omit<ActiveSetEntry, 'id'>>) => void;
  onToggleWarmup: (setId: string) => void;
  onToggleCompleted: (setId: string) => void;
}) {
  const C = useColors();
  const nextSetId = sets.find(set => !set.completed)?.id;

  function logSet(set: ActiveSetEntry) {
    const lease = captureOwnerLease();
    if (!lease || !ownerLeaseIsCurrent(lease)) return;
    const state = useActiveStrengthSessionStore.getState();
    if (state.session?.workoutInstanceId !== workoutId || state.session.status !== 'active' || state.completionRequestedAt) return;
    const exercise = state.session.exercises.find(item => item.id === exerciseId);
    const current = exercise?.setEntries.find(entry => entry.id === set.id);
    if (!current) return;
    const step = state.getStrengthStep();
    if (!current.completed && step?.exerciseId === exerciseId && step.setId === set.id) {
      if (state.applyStrengthStep({ workoutInstanceId: workoutId, exerciseId, setId: set.id,
        action: 'next', restEnabled: useSettingsStore.getState().strengthRestTimerEnabled })) playStrengthStepHaptic();
      return;
    }
    if (!current.completed && state.restTimer && state.restTimer.endsAt > Date.now()) return;
    onToggleCompleted(set.id);
    if (current.completed) {
      state.uncompleteExercise(exerciseId);
      if (state.restTimer?.setId === set.id) state.clearRestTimer();
      return;
    }
    const confirmed = useActiveStrengthSessionStore.getState().session?.exercises
      .find(item => item.id === exerciseId)?.setEntries.find(entry => entry.id === set.id)?.completed;
    if (!confirmed) return;
    const restSeconds = current.restSeconds ?? exercise?.plannedRestSeconds;
    if (restSeconds && !current.isWarmup && useSettingsStore.getState().strengthRestTimerEnabled) {
      state.startRestTimer(exerciseId, set.id, restSeconds);
    }
    playStrengthStepHaptic();
  }
  const isBand = equipmentType === 'resistance_band';

  return (
    <View style={styles.wrap}>
      <View style={styles.legend}>
        <Text style={[styles.legendText, { color: C.textDim }]}>SET</Text>
        <Text style={[styles.legendText, { color: C.textDim }]}>REPS</Text>
        <Text style={[styles.legendText, { color: C.textDim }]}>{isBand ? 'BAND' : weightUnit.toUpperCase()}</Text>
        <Text style={[styles.legendText, { color: C.textDim }]}>RPE</Text>
        <Text style={[styles.legendText, { color: C.textDim }]}>HOLD</Text>
      </View>
      {targetRpe != null && <Text style={[styles.help, { color: C.textMuted, marginBottom: 4 }]}>
        The gray RPE is your target. Enter how hard the set actually felt.
      </Text>}
      {sets.map((set, index) => {
        const displayedWeight = strengthWeightForDisplay(set.weight, set.weightUnit, undefined, weightUnit);
        return (
          <View
            key={set.id}
            style={[styles.row, {
              borderColor: set.completed ? C.positive : nextSetId === set.id ? C.accentPrimary : C.border,
              backgroundColor: set.isWarmup ? C.cardAlt : C.bg,
            }]}
          >
            <Text style={[styles.index, { color: C.textDim }]}>{set.isWarmup ? 'W' : index + 1}</Text>
            <TextInput
              value={set.reps == null ? '' : String(set.reps)}
              onChangeText={value => onEdit(set.id, { reps: numericValue(value) })}
              placeholder="—"
              placeholderTextColor={C.textDim}
              keyboardType="number-pad"
              accessibilityLabel={`Set ${index + 1} repetitions`}
              style={[styles.input, { color: C.text, borderColor: C.border }]}
            />
            {isBand ? (
              <TouchableOpacity
                onPress={() => onEdit(set.id, { bandLevel: nextBandLevel(set.bandLevel) })}
                style={[styles.bandButton, { borderColor: C.border }]}
                accessibilityLabel={`Set ${index + 1} band level ${bandLabel(set.bandLevel)}`}
              >
                <Text numberOfLines={1} style={[styles.bandText, { color: C.text }]}>{bandLabel(set.bandLevel)}</Text>
              </TouchableOpacity>
            ) : (
              <TextInput
                key={weightUnit}
                defaultValue={displayedWeight == null ? '' : String(displayedWeight)}
                onChangeText={value => onEdit(set.id, { weight: numericValue(value), weightUnit })}
                placeholder="—"
                placeholderTextColor={C.textDim}
                keyboardType="decimal-pad"
                accessibilityLabel={`Set ${index + 1} weight in ${weightUnit}`}
                style={[styles.input, { color: C.text, borderColor: C.border }]}
              />
            )}
            <TextInput
              value={set.rpe == null ? '' : String(set.rpe)}
              onChangeText={value => {
                const parsed = numericValue(value);
                onEdit(set.id, { rpe: parsed == null ? undefined : Math.max(1, Math.min(10, Math.round(parsed))) });
              }}
              placeholder={set.isWarmup || targetRpe == null ? '—' : String(targetRpe)}
              placeholderTextColor={C.textDim}
              keyboardType="number-pad"
              accessibilityLabel={`Set ${index + 1} actual RPE`}
              style={[styles.input, { color: C.text, borderColor: C.border }]}
            />
            <TextInput
              value={set.holdSeconds == null ? '' : String(set.holdSeconds)}
              onChangeText={value => onEdit(set.id, { holdSeconds: numericValue(value) })}
              placeholder="sec"
              placeholderTextColor={C.textDim}
              keyboardType="number-pad"
              accessibilityLabel={`Set ${index + 1} hold seconds`}
              style={[styles.input, { color: C.text, borderColor: C.border }]}
            />
            {set.previousPerformance?<Text style={[styles.help,{color:C.textMuted,width:'100%'}]}>Last time: {set.previousPerformance.reps??'—'} reps{set.previousPerformance.weight!=null?` · ${set.previousPerformance.weight} ${set.previousPerformance.weightUnit??'unit not recorded'}`:''}{set.previousPerformance.rpe!=null?` · RPE ${set.previousPerformance.rpe}`:''}. </Text>:null}
            {set.dropSetGroupId?<Text style={[styles.help,{color:C.primary,width:'100%'}]}>Drop-set stage {sets.filter(item=>item.dropSetGroupId===set.dropSetGroupId).findIndex(item=>item.id===set.id)+1}. Enter a suitable lower load for the next stage; complete each stage you actually do.</Text>:null}
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => onToggleWarmup(set.id)} hitSlop={5} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}} accessibilityLabel="Toggle warm-up set">
                <View style={{flexDirection:'row',alignItems:'center',gap:4,minHeight:44}}><Ionicons name="flame-outline" size={17} color={set.isWarmup ? C.warning : C.textDim} /><Text style={{fontSize:12,color:set.isWarmup?C.warning:C.textMuted}}>Warm-up{set.isWarmup?' on':''}</Text></View>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onDuplicate(set.id)} hitSlop={5} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}} accessibilityLabel="Duplicate set">
                <Ionicons name="copy-outline" size={17} color={C.textDim} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onRemove(set.id)} hitSlop={5} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}} accessibilityLabel="Remove set">
                <Ionicons name="trash-outline" size={17} color={C.critical} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => logSet(set)} hitSlop={5} style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}}
                accessibilityRole="button" accessibilityState={{ selected: set.completed }}
                accessibilityLabel={set.completed ? 'Undo completed set ' + (index + 1) : 'Log set ' + (index + 1)}>
                {set.completed ? (
                  <Animated.View entering={ZoomIn.duration(155).reduceMotion(ReduceMotion.System)}>
                    <Ionicons name="checkmark-circle" size={23} color={C.positive} accessible={false} />
                  </Animated.View>
                ) : <Ionicons name="ellipse-outline" size={23} color={C.textDim} accessible={false} />}
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
      <TouchableOpacity
        style={[styles.addButton, { borderColor: C.border }]}
        onPress={onAdd}
        accessibilityRole="button"
      >
        <Ionicons name="add" size={16} color={C.primary} />
        <Text style={[styles.addText, { color: C.primary }]}>Add Set</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12 },
  legend: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, marginBottom: 4 },
  legendText: { flex: 1, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  row: { borderWidth: 1, borderRadius: 10, padding: 7, marginTop: 6, gap: 5, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  index: { width: 16, fontSize: 11, fontWeight: '900', textAlign: 'center' },
  input: { flex: 1, minWidth: 42, minHeight: 34, borderWidth: 1, borderRadius: 7, paddingHorizontal: 7, fontSize: 11 },
  bandButton: { flex: 1, minWidth: 52, minHeight: 34, borderWidth: 1, borderRadius: 7, paddingHorizontal: 6, justifyContent: 'center' },
  bandText: { fontSize: 9, fontWeight: '700' },
  actions: { width: '100%', flexDirection: 'row', flexWrap:'wrap', justifyContent: 'flex-end', gap: 18, paddingHorizontal: 5, paddingTop: 2 },
  addButton: { minHeight: 38, marginTop: 8, borderRadius: 9, borderWidth: 1, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addText: { fontSize: 12, fontWeight: '800' },
  help: { fontSize: 10, lineHeight: 15, marginTop: 6 },
});
