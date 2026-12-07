import ProFeatureGate from '../../../src/components/subscription/ProFeatureGate';
import { assertProAccess, requireProAccess } from '../../../src/lib/pro-access';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import Button from '../../../src/components/ui/Button';
import { playNavigationHaptic } from '../../../src/components/layout/PageMotion';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../../src/lib/localDataOwner';
// ─── Run Creator ──────────────────────────────────────────────────────────────
//
// Builds a custom run (fartlek, tempo, intervals, long run + strides) and
// estimates total duration before the user starts.

import { useCallback, useEffect, useState, useMemo, useRef } from 'react';
import {
  Alert, BackHandler, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { BottomSheet, Host, RNHostView } from '@expo/ui';

import { MultiColumnPickerContent } from '../../../src/components/ui/MultiColumnPickerSheet';
import { useThemeMode } from '../../../src/store/themeStore';
import { useOnboardingStore }    from '../../../src/store/onboardingStore';
import { useProfileStore }       from '../../../src/store/profileStore';
import { useCustomWorkoutStore } from '../../../src/store/customWorkoutStore';
import type { CustomRunBuilderType, CustomRunDistanceUnit, CustomRunPaceUnit, CustomRunParameters, CustomRunSegment } from '../../../src/types/customWorkout';

import {
  estimateEasyPaceSecPerMi,
  estimateFartlek,
  estimateTempo,
  estimateIntervals,
  estimateLongRunStrides,
  type DurationEstimate,
} from '../../../src/utils/hydrationEngine';
import { buildNorwegian4x4Segments, NORWEGIAN_4X4_TEMPLATE } from '../../../src/utils/advancedIntervals';
import { customRunSegmentPaceGuide, formatCustomRunSegmentTarget, groupCustomRunPhases } from '../../../src/utils/customRunWorkout';
import { todayDateKey } from '../../../src/types/checkin';
import { useColors } from '../../../src/theme/useColors';

import { colors }                       from '../../../src/theme/colors';
import { spacing }                      from '../../../src/theme/spacing';
import { FontSize, FontWeight, Radius } from '../../../src/theme/tokens';

// ─── Types ────────────────────────────────────────────────────────────────────

type RunType = CustomRunBuilderType;
type BuilderStep = 'browse' | 'configure' | 'segments' | 'review';
type ReviewAction = 'library' | 'today' | 'setup';
type SegmentEdit = { segment: CustomRunSegment; isNew: boolean };

const SEGMENT_PHASES = {
  warmup: { label: 'Warm-up', tone: 0 },
  run: { label: 'Work', tone: 1 },
  recovery: { label: 'Recovery', tone: 3 },
  cooldown: { label: 'Cool-down', tone: 2 },
} satisfies Record<CustomRunSegment['kind'], { label: string; tone: number }>;
const SEGMENT_KINDS = ['warmup', 'run', 'recovery', 'cooldown'] as const;
const SEGMENT_TARGETS = ['time', 'distance'] as const;
const HEART_RATE_ZONES = [1, 2, 3, 4, 5] as const;

const RUN_TYPES: { key: RunType; label: string; detail: string; phases: readonly number[] }[] = [
  { key: 'fartlek', label: 'Fartlek', detail: 'Easy start · surges by feel', phases: [0, 1, 0, 1] },
  { key: 'tempo', label: 'Tempo', detail: 'Warm-up · steady effort · cool-down', phases: [0, 1, 2] },
  { key: 'intervals', label: 'Intervals', detail: 'Hard reps · timed recovery', phases: [0, 1, 0, 1, 2] },
  { key: 'norwegian_4x4', label: 'Norwegian 4×4', detail: 'Advanced · 4 min hard / 3 min easy', phases: [0, 1, 3, 1, 3, 1, 3, 1, 2] },
  { key: 'long_run_strides', label: 'Long Run + Strides', detail: 'Aerobic run · short strides', phases: [0, 1, 0, 1] },
  { key: 'custom_segments', label: 'Custom', detail: 'Build your own segments', phases: [] },
];

const REVIEW_ACTIONS: { key: ReviewAction; label: string; detail: string }[] = [
  { key: 'library', label: 'Save to library', detail: 'Keep this workout for later' },
  { key: 'today', label: 'Use today', detail: 'Save and select it for today' },
  { key: 'setup', label: 'Review before starting', detail: 'Save and open Run Setup' },
];

const DEFAULT_SEGMENTS: CustomRunSegment[] = [
  { id: 'seg_warmup', label: 'Warmup', kind: 'warmup', target: 'time', durationMinutes: 10, targetHrZone: 2 },
  { id: 'seg_work', label: 'Stride', kind: 'run', target: 'distance', distanceMiles: 0.13, distanceUnit: 'm', targetPaceSecPerMile: 660, targetPaceUnit: 'mi', targetHrZone: 4 },
  { id: 'seg_recover', label: 'Recover', kind: 'recovery', target: 'time', durationMinutes: 2, targetHrZone: 2 },
  { id: 'seg_cooldown', label: 'Cooldown', kind: 'cooldown', target: 'time', durationMinutes: 8, targetHrZone: 1 },
];

const DISTANCE_UNITS: CustomRunDistanceUnit[] = ['mi', 'km', 'm'];
const PACE_UNITS: CustomRunPaceUnit[] = ['mi', 'km'];
const PACE_MINUTES = Array.from({ length: 28 }, (_, index) => index + 3);
const PACE_SECONDS = Array.from({ length: 60 }, (_, index) => index);

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function distanceToMiles(value: number, unit: CustomRunDistanceUnit): number {
  if (unit === 'm') return value / 1609.344;
  if (unit === 'km') return value / 1.609344;
  return value;
}

function milesToDistance(valueMiles: number | undefined, unit: CustomRunDistanceUnit): number {
  const miles = valueMiles ?? 0;
  if (unit === 'm') return miles * 1609.344;
  if (unit === 'km') return miles * 1.609344;
  return miles;
}

function distanceDisplayValue(valueMiles: number | undefined, unit: CustomRunDistanceUnit): string {
  if (!Number.isFinite(valueMiles) || !valueMiles) return '';
  const value = milesToDistance(valueMiles, unit);
  if (unit === 'm') return String(Math.round(value));
  const rounded = unit === 'km' ? Math.round(value * 100) / 100 : Math.round(value * 1000) / 1000;
  return String(rounded).replace(/\.0+$/, '');
}

function normalizeDistanceInput(value: string): string {
  return value.replace(/,/g, '.').replace(/[^\d.]/g, '').replace(/^(\d*\.\d*).*$/, '$1');
}

function paceSecondsForUnit(secPerMile: number | undefined, unit: CustomRunPaceUnit): number {
  const seconds = secPerMile ?? 660;
  return unit === 'km' ? Math.round(seconds / 1.609344) : Math.round(seconds);
}

function paceSecondsPerMileFromUnit(minutes: number, seconds: number, unit: CustomRunPaceUnit): number {
  const secPerUnit = minutes * 60 + seconds;
  return unit === 'km' ? Math.round(secPerUnit * 1.609344) : secPerUnit;
}

function formatPaceForUnit(secPerMile: number | undefined, unit: CustomRunPaceUnit): string {
  if (!secPerMile) return '--:--';
  const secPerUnit = paceSecondsForUnit(secPerMile, unit);
  return `${Math.floor(secPerUnit / 60)}:${String(secPerUnit % 60).padStart(2, '0')}`;
}

function formatDistanceForUnit(valueMiles: number | undefined, unit: CustomRunDistanceUnit = 'mi'): string {
  if (!valueMiles) return '0 mi';
  if (unit === 'm') return `${Math.round(valueMiles * 1609.344)} m`;
  if (unit === 'km') {
    const km = valueMiles * 1.609344;
    return `${km.toFixed(km >= 1 ? 1 : 2)} km`;
  }
  if (valueMiles < 0.2) return `${Math.round(valueMiles * 1609.344)} m`;
  return `${valueMiles.toFixed(valueMiles >= 1 ? 1 : 2)} mi`;
}

function customSegmentEstimate(segments: CustomRunSegment[], fallbackPaceSecPerMi: number): DurationEstimate {
  const estimated = segments.map(segment => {
    const pace = segment.targetPaceSecPerMile ?? fallbackPaceSecPerMi;
    const distanceMi = segment.target === 'distance'
      ? segment.distanceMiles ?? 0
      : ((segment.durationMinutes ?? 0) * 60) / pace;
    const durationMin = segment.target === 'time'
      ? segment.durationMinutes ?? 0
      : ((segment.distanceMiles ?? 0) * pace) / 60;
    const paceUnit = segment.targetPaceUnit ?? 'mi';
    const paceTarget = segment.targetPaceSecPerMile
      ? `${formatPaceForUnit(segment.targetPaceSecPerMile, paceUnit)} /${paceUnit}`
      : segment.targetHrZone
        ? `Zone ${segment.targetHrZone}`
        : 'By feel';
    return {
      label: `${segment.label}${segment.target === 'distance' ? ` · ${formatDistanceForUnit(segment.distanceMiles, segment.distanceUnit)}` : ''}${segment.targetHrZone ? ` · Z${segment.targetHrZone}` : ''}`,
      paceTarget,
      durationMin,
      distanceMi,
    };
  });
  return {
    estimatedMin: Math.max(1, Math.round(estimated.reduce((sum, segment) => sum + segment.durationMin, 0))),
    estimatedMi: round2(estimated.reduce((sum, segment) => sum + segment.distanceMi, 0)),
    segments: estimated,
  };
}

function presetSegmentsForRunType(
  runType: Exclude<RunType, 'custom_segments'>,
  params: CustomRunParameters,
  easyPaceSecPerMi: number,
): CustomRunSegment[] {
  if (runType === 'norwegian_4x4') return buildNorwegian4x4Segments();
  const easy = Math.round(easyPaceSecPerMi);
  const tempo = Math.round(easyPaceSecPerMi * 0.85);
  const interval = Math.round(easyPaceSecPerMi * 0.78);
  const stride = Math.round(easyPaceSecPerMi * 0.68);
  if (runType === 'fartlek') {
    const workBlocks = Math.max(2, Math.min(8, Math.floor(params.fartlekMin / 6)));
    const remaining = Math.max(0, params.fartlekMin - 10);
    const hardMin = Math.max(1, Math.round((remaining / workBlocks) * 0.42));
    const easyMin = Math.max(1, Math.round((remaining / workBlocks) - hardMin));
    const segments: CustomRunSegment[] = [
      { id: 'fartlek_warmup', label: 'Warmup', kind: 'warmup', target: 'time', durationMinutes: 10, targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 2 },
    ];
    for (let i = 0; i < workBlocks; i += 1) {
      segments.push(
        { id: `fartlek_surge_${i + 1}`, label: `Surge ${i + 1}`, kind: 'run', target: 'time', durationMinutes: hardMin, targetPaceSecPerMile: interval, targetPaceUnit: 'mi', targetHrZone: 4 },
        { id: `fartlek_float_${i + 1}`, label: `Float ${i + 1}`, kind: 'recovery', target: 'time', durationMinutes: easyMin, targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 2 },
      );
    }
    return segments;
  }
  if (runType === 'tempo') {
    return [
      { id: 'tempo_warmup', label: 'Warmup', kind: 'warmup', target: 'distance', distanceMiles: params.warmupMi, distanceUnit: 'mi', targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 2 },
      { id: 'tempo_main', label: 'Tempo', kind: 'run', target: 'distance', distanceMiles: params.tempoMi, distanceUnit: 'mi', targetPaceSecPerMile: tempo, targetPaceUnit: 'mi', targetHrZone: 4 },
      { id: 'tempo_cooldown', label: 'Cooldown', kind: 'cooldown', target: 'distance', distanceMiles: params.cooldownMi, distanceUnit: 'mi', targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 1 },
    ];
  }
  if (runType === 'intervals') {
    const segments: CustomRunSegment[] = [
      { id: 'interval_warmup', label: 'Warmup', kind: 'warmup', target: 'distance', distanceMiles: params.ivWarmupMi, distanceUnit: 'mi', targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 2 },
    ];
    for (let i = 0; i < params.ivReps; i += 1) {
      segments.push(
        { id: `interval_work_${i + 1}`, label: `Rep ${i + 1}`, kind: 'run', target: 'distance', distanceMiles: params.ivWorkMi, distanceUnit: 'mi', targetPaceSecPerMile: interval, targetPaceUnit: 'mi', targetHrZone: 5 },
        { id: `interval_rest_${i + 1}`, label: `Recover ${i + 1}`, kind: 'recovery', target: 'time', durationMinutes: params.ivRestMin, targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 2 },
      );
    }
    segments.push({ id: 'interval_cooldown', label: 'Cooldown', kind: 'cooldown', target: 'distance', distanceMiles: params.ivCooldownMi, distanceUnit: 'mi', targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 1 });
    return segments;
  }
  const strideDistance = Math.min(0.08, params.lrDistanceMi / Math.max(20, params.lrStrides * 6));
  const easyDistance = Math.max(0.1, params.lrDistanceMi - strideDistance * params.lrStrides);
  const segments: CustomRunSegment[] = [
    { id: 'long_base', label: 'Easy Long Run', kind: 'run', target: 'distance', distanceMiles: round2(easyDistance), distanceUnit: 'mi', targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 2 },
  ];
  for (let i = 0; i < params.lrStrides; i += 1) {
    segments.push(
      { id: `long_stride_${i + 1}`, label: `Stride ${i + 1}`, kind: 'run', target: 'distance', distanceMiles: round2(strideDistance), distanceUnit: 'mi', targetPaceSecPerMile: stride, targetPaceUnit: 'mi', targetHrZone: 4 },
      { id: `long_recover_${i + 1}`, label: `Recover ${i + 1}`, kind: 'recovery', target: 'time', durationMinutes: 1, targetPaceSecPerMile: easy, targetPaceUnit: 'mi', targetHrZone: 2 },
    );
  }
  return segments;
}

// ─── Stepper component ────────────────────────────────────────────────────────

function Stepper({
  label, sub, value, unit, min, step, onDecrement, onIncrement,
}: {
  label: string; sub?: string; value: number; unit: string;
  min?: number; step?: number;
  onDecrement: () => void; onIncrement: () => void;
}) {
  const s = step ?? 1;
  return (
    <View style={st.stepRow}>
      <View style={{ flex: 1 }}>
        <Text style={st.stepLabel}>{label}</Text>
        {sub ? <Text style={st.stepSub}>{sub}</Text> : null}
      </View>
      <View style={st.stepControls}>
        <TouchableOpacity style={st.stepBtn} onPress={onDecrement}
          disabled={min !== undefined && value <= min}>
          <Ionicons name="remove" size={16} color={colors.text} />
        </TouchableOpacity>
        <Text style={st.stepVal}>{value}<Text style={st.stepUnit}> {unit}</Text></Text>
        <TouchableOpacity style={st.stepBtn} onPress={onIncrement}>
          <Ionicons name="add" size={16} color={colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function SegmentChoices<T extends string | number>({
  label, options, selected, format, onSelect,
}: {
  label: string; options: readonly T[]; selected?: T; format: (value: T) => string; onSelect: (value: T) => void;
}) {
  const C = useColors();
  return (
    <View style={st.fieldGroup}>
      <Text style={[st.fieldLabel, { color: C.textMuted }]}>{label}</Text>
      <View style={st.segmentChipRow}>
        {options.map(option => {
          const active = selected === option;
          return (
            <Pressable key={option} onPress={() => onSelect(option)}
              accessibilityRole="button" accessibilityState={{ selected: active }}
              style={[st.segmentChip, { backgroundColor: active ? C.primaryDim : C.card, borderColor: active ? C.primary : C.border }]}>
              <Text style={[st.segmentChipText, { color: active ? C.primary : C.text }]}>{format(option)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function SegmentEditorForm({
  edit, onApply, onClose, onRemove,
}: {
  edit: SegmentEdit;
  onApply: (segment: CustomRunSegment) => void;
  onClose: () => void;
  onRemove?: () => void;
}) {
  const C = useColors();
  const [draft, setDraft] = useState(edit.segment);
  const [timeInput, setTimeInput] = useState(String(draft.durationMinutes ?? ''));
  const distanceUnit = draft.distanceUnit ?? 'mi';
  const [distanceInput, setDistanceInput] = useState(() => distanceDisplayValue(draft.distanceMiles, distanceUnit));
  const [pickingPace, setPickingPace] = useState(false);
  const [error, setError] = useState<string>();
  const paceUnit = draft.targetPaceUnit ?? 'mi';
  const selectedSeconds = paceSecondsForUnit(draft.targetPaceSecPerMile, paceUnit);
  const inputStyle = [st.nameInput, { color: C.text, backgroundColor: C.bg, borderColor: C.border }];

  function update(patch: Partial<CustomRunSegment>) {
    setDraft(previous => ({ ...previous, ...patch }));
    setError(undefined);
  }

  function apply() {
    if (!draft.label.trim()) { setError('Enter a name for this segment.'); return; }
    if (!hasSegmentTarget(draft)) {
      setError(draft.target === 'time' ? 'Enter a time greater than zero.' : 'Enter a distance greater than zero.');
      return;
    }
    Keyboard.dismiss();
    onApply({ ...draft, label: draft.label.trim() });
  }

  return (
    <View style={st.segmentSheet}>
      <View style={st.segmentSheetHeader}>
        <Text accessibilityRole="header" style={[st.sheetTitle, { color: C.text }]}>
          {pickingPace ? 'Target pace' : edit.isNew ? 'Add segment' : `Edit ${edit.segment.label}`}
        </Text>
        <Button label="Close without applying" icon="close" size="icon" variant="tertiary" onPress={onClose} />
      </View>
      {pickingPace ? (
        <MultiColumnPickerContent<number | CustomRunPaceUnit>
          columns={[
            { key: 'minutes', title: 'Minutes', values: PACE_MINUTES, selectedValue: Math.max(3, Math.min(30, Math.floor(selectedSeconds / 60))), formatValue: value => String(value) },
            { key: 'seconds', title: 'Seconds', values: PACE_SECONDS, selectedValue: selectedSeconds % 60, formatValue: value => String(value).padStart(2, '0') },
            { key: 'unit', title: 'Unit', values: PACE_UNITS, selectedValue: paceUnit, formatValue: value => `/${value}` },
          ]}
          onClose={() => setPickingPace(false)}
          onConfirm={values => {
            const unit = values.unit as CustomRunPaceUnit;
            update({
              targetPaceUnit: unit,
              targetPaceSecPerMile: paceSecondsPerMileFromUnit(Number(values.minutes), Number(values.seconds), unit),
            });
            setPickingPace(false);
          }}
        />
      ) : (
        <ScrollView contentContainerStyle={st.sheetContent} keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
          <View style={st.fieldGroup}>
            <Text style={[st.fieldLabel, { color: C.textMuted }]}>Segment name</Text>
            <TextInput accessibilityLabel="Segment name" style={inputStyle} value={draft.label}
              placeholder="Segment name" placeholderTextColor={C.textSubtle}
              maxLength={28} returnKeyType="done" onChangeText={label => update({ label })} />
          </View>
          <SegmentChoices label="Phase" options={SEGMENT_KINDS} selected={draft.kind}
            format={kind => SEGMENT_PHASES[kind].label} onSelect={kind => update({ kind })} />
          <SegmentChoices label="Target" options={SEGMENT_TARGETS} selected={draft.target}
            format={target => target === 'time' ? 'Time' : 'Distance'} onSelect={target => update({ target })} />
          {draft.target === 'time' ? (
            <View style={st.fieldGroup}>
              <Text style={[st.fieldLabel, { color: C.textMuted }]}>Time in minutes</Text>
              <TextInput accessibilityLabel="Time in minutes" style={inputStyle} keyboardType="decimal-pad" value={timeInput}
                onChangeText={value => {
                  const text = normalizeDistanceInput(value);
                  setTimeInput(text);
                  update({ durationMinutes: text && Number.isFinite(Number(text)) ? Number(text) : undefined });
                }} />
            </View>
          ) : (
            <>
              <View style={st.fieldGroup}>
                <Text style={[st.fieldLabel, { color: C.textMuted }]}>Distance ({distanceUnit})</Text>
                <TextInput accessibilityLabel={`Target distance in ${distanceUnit}`} style={inputStyle} keyboardType="decimal-pad"
                  value={distanceInput} onChangeText={value => {
                    const text = normalizeDistanceInput(value);
                    setDistanceInput(text);
                    update({ distanceUnit, distanceMiles: text && Number.isFinite(Number(text)) ? distanceToMiles(Number(text), distanceUnit) : undefined });
                  }} />
              </View>
              <SegmentChoices label="Distance unit" options={DISTANCE_UNITS} selected={distanceUnit} format={unit => unit}
                onSelect={unit => {
                  setDistanceInput(distanceDisplayValue(draft.distanceMiles, unit));
                  update({ distanceUnit: unit });
                }} />
            </>
          )}
          <BuilderRow label="Target pace" detail={draft.targetPaceSecPerMile ? customRunSegmentPaceGuide(draft) : 'Optional'}
            onPress={() => { Keyboard.dismiss(); setPickingPace(true); }} />
          {draft.targetPaceSecPerMile ? <Button label="Clear pace" variant="tertiary" size="sm"
            onPress={() => update({ targetPaceSecPerMile: undefined })} /> : null}
          <SegmentChoices label="Heart-rate zone (optional)" options={HEART_RATE_ZONES} selected={draft.targetHrZone}
            format={zone => `Z${zone}`} onSelect={zone => update({ targetHrZone: draft.targetHrZone === zone ? undefined : zone })} />
          {error ? <Text accessibilityRole="alert" style={[st.rowDetail, { color: C.danger }]}>{error}</Text> : null}
          <Button label="Apply segment" onPress={apply} />
          {onRemove ? <Button label="Remove segment" variant="tertiary" onPress={onRemove} /> : null}
        </ScrollView>
      )}
    </View>
  );
}

function hasSegmentTarget(segment: CustomRunSegment) {
  const value = segment.target === 'time' ? segment.durationMinutes : segment.distanceMiles;
  return Number.isFinite(value) && (value ?? 0) > 0;
}

function segmentSummary(segment: CustomRunSegment) {
  const target = hasSegmentTarget(segment) ? formatCustomRunSegmentTarget(segment) : 'Target needed';
  const pace = customRunSegmentPaceGuide(segment);
  return [target, pace, segment.targetPaceSecPerMile && segment.targetHrZone ? `Z${segment.targetHrZone}` : null]
    .filter(Boolean).join(' · ');
}

function PhaseStrip({ phases }: { phases: readonly number[] }) {
  const C = useColors();
  const tones = [C.positive, C.primary, C.accent, C.textDim];
  return (
    <View style={st.phaseStrip} accessible={false} importantForAccessibility="no-hide-descendants">
      {phases.map((phase, index) => (
        <View key={index} style={[st.phaseBlock, { backgroundColor: tones[phase] }]} />
      ))}
    </View>
  );
}

function BuilderRow({
  label, detail, phases, onPress, disabled = false,
}: { label: string; detail: string; phases?: readonly number[]; onPress: () => void; disabled?: boolean }) {
  const C = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }}
      onPress={onPress} disabled={disabled}
      style={({ pressed }) => [st.builderRow, {
        borderBottomColor: C.border,
        backgroundColor: pressed ? C.cardAlt : C.bg,
      }, disabled && { opacity: 0.55 }]}>
      <View style={st.rowCopy}>
        <Text style={[st.rowTitle, { color: C.text }]}>{label}</Text>
        <Text style={[st.rowDetail, { color: C.textMuted }]}>{detail}</Text>
      </View>
      {phases?.length ? <View style={st.rowPhase}><PhaseStrip phases={phases} /></View> : null}
      <Ionicons name="chevron-forward" size={16} color={C.textMuted} />
    </Pressable>
  );
}

function RunCreatorScreenContent() {
  const router = useRouter();
  const C = useColors();
  const mode = useThemeMode();
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const weeklyMileage = useOnboardingStore(s => s.data.weeklyMileage);
  const profile = useProfileStore(s => s.getActiveProfile());
  const editingRun = useCustomWorkoutStore(s => editId ? s.customRuns.find(run => run.id === editId) : undefined);
  const saveAlive = useRef(true);
  const savePending = useRef(false);
  const savedRunId = useRef<string | undefined>(editId);
  const initializedEditId = useRef<string | undefined>(undefined);
  const [step, setStep] = useState<BuilderStep>(editId ? 'configure' : 'browse');
  const [editingSegment, setEditingSegment] = useState<SegmentEdit | null>(null);
  const [reviewFromTimeline, setReviewFromTimeline] = useState(false);
  const [savingAction, setSavingAction] = useState<ReviewAction | null>(null);
  const [confirmation, setConfirmation] = useState<'library' | 'today' | null>(null);
  useEffect(() => { saveAlive.current = true; return () => { saveAlive.current = false; }; }, []);

  function move(next: BuilderStep) {
    if (next !== step) playNavigationHaptic();
    setStep(next);
  }

  const goBack = useCallback(() => {
    if (savePending.current) return;
    if (step === 'review') setStep(reviewFromTimeline ? 'segments' : 'configure');
    else if (step === 'segments' || (step === 'browse' && editId)) setStep('configure');
    else if (step === 'configure' && !editId) setStep('browse');
    else { router.back(); return; }
    playNavigationHaptic();
  }, [editId, reviewFromTimeline, router, step]);

  useFocusEffect(useCallback(() => {
    if ((step === 'browse' && !editId) || (step === 'configure' && editId && !savingAction)) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [editId, goBack, savingAction, step]));

  // Resolve easy pace
  const easyPaceSecPerMi = useMemo(() => {
    const calibration = profile?.calibration;
    if (calibration?.paceZones) {
      const easyZone = Object.values(calibration.paceZones).find(z =>
        z.label.toLowerCase().includes('easy'),
      );
      if (easyZone) return easyZone.maxSecPerMi;
    }
    return estimateEasyPaceSecPerMi(weeklyMileage);
  }, [profile, weeklyMileage]);

  const [runType, setRunType] = useState<RunType>('tempo');

  // Fartlek state
  const [fartlekMin, setFartlekMin] = useState(30);

  // Tempo state
  const [warmupMi,   setWarmupMi]   = useState(1);
  const [tempoMi,    setTempoMi]    = useState(3);
  const [cooldownMi, setCooldownMi] = useState(1);

  // Interval state
  const [ivWarmupMi,   setIvWarmupMi]   = useState(1);
  const [ivReps,       setIvReps]       = useState(5);
  const [ivWorkMi,     setIvWorkMi]     = useState(0.5);
  const [ivRestMin,    setIvRestMin]    = useState(2);
  const [ivCooldownMi, setIvCooldownMi] = useState(1);

  // Long run state
  const [lrDistanceMi, setLrDistanceMi] = useState(10);
  const [lrStrides,    setLrStrides]    = useState(4);

  const [structuredSegments, setStructuredSegments] = useState<CustomRunSegment[]>(DEFAULT_SEGMENTS);
  const [customName, setCustomName] = useState('');

  useEffect(() => {
    if (!editingRun || initializedEditId.current === editingRun.id) return;
    initializedEditId.current = editingRun.id;
    savedRunId.current = editingRun.id;
    setRunType(editingRun.runType);
    setCustomName(editingRun.name);
    setFartlekMin(editingRun.parameters.fartlekMin);
    setWarmupMi(editingRun.parameters.warmupMi);
    setTempoMi(editingRun.parameters.tempoMi);
    setCooldownMi(editingRun.parameters.cooldownMi);
    setIvWarmupMi(editingRun.parameters.ivWarmupMi);
    setIvReps(editingRun.parameters.ivReps);
    setIvWorkMi(editingRun.parameters.ivWorkMi);
    setIvRestMin(editingRun.parameters.ivRestMin);
    setIvCooldownMi(editingRun.parameters.ivCooldownMi);
    setLrDistanceMi(editingRun.parameters.lrDistanceMi);
    setLrStrides(editingRun.parameters.lrStrides);
    setStructuredSegments(editingRun.structuredSegments?.length ? editingRun.structuredSegments : DEFAULT_SEGMENTS);
  }, [editingRun]);

  const estimate: DurationEstimate = useMemo(() => {
    switch (runType) {
      case 'fartlek':
        return estimateFartlek({ totalMin: fartlekMin }, easyPaceSecPerMi);
      case 'tempo':
        return estimateTempo({ warmupMi, tempoMi, cooldownMi }, easyPaceSecPerMi);
      case 'intervals':
        return estimateIntervals(
          { warmupMi: ivWarmupMi, reps: ivReps, workMi: ivWorkMi, restMin: ivRestMin, cooldownMi: ivCooldownMi },
          easyPaceSecPerMi,
        );
      case 'norwegian_4x4':
        return customSegmentEstimate(buildNorwegian4x4Segments(), easyPaceSecPerMi);
      case 'long_run_strides':
        return estimateLongRunStrides({ distanceMi: lrDistanceMi, strides: lrStrides }, easyPaceSecPerMi);
      case 'custom_segments':
        return customSegmentEstimate(structuredSegments, easyPaceSecPerMi);
    }
  }, [
    runType, fartlekMin, warmupMi, tempoMi, cooldownMi,
    ivWarmupMi, ivReps, ivWorkMi, ivRestMin, ivCooldownMi,
    lrDistanceMi, lrStrides, structuredSegments, easyPaceSecPerMi,
  ]);

  const runTypeLabel: Record<RunType, string> = {
    fartlek:          'Fartlek',
    tempo:            'Tempo Run',
    intervals:        'Interval Workout',
    norwegian_4x4: NORWEGIAN_4X4_TEMPLATE.title,
    long_run_strides: 'Long Run + Strides',
    custom_segments:  'Custom Workout',
  };

  const parameters: CustomRunParameters = {
    fartlekMin, warmupMi, tempoMi, cooldownMi, ivWarmupMi, ivReps, ivWorkMi,
    ivRestMin, ivCooldownMi, lrDistanceMi, lrStrides,
  };
  const workoutName = customName.trim() || runTypeLabel[runType];
  const outline = estimate.segments.filter(segment => segment.durationMin > 0 || segment.distanceMi > 0);
  const preset = RUN_TYPES.find(item => item.key === runType);
  const phases = runType === 'custom_segments'
    ? structuredSegments.map(segment => SEGMENT_PHASES[segment.kind].tone)
    : preset?.phases ?? [];
  const reviewSegments = step === 'review'
    ? runType === 'custom_segments' ? structuredSegments : presetSegmentsForRunType(runType, parameters, easyPaceSecPerMi)
    : [];
  const reviewPhases = groupCustomRunPhases(reviewSegments);
  const reviewEstimate = reviewSegments.length ? customSegmentEstimate(reviewSegments, easyPaceSecPerMi) : estimate;

  function openSegment(segment: CustomRunSegment, isNew = false) {
    playNavigationHaptic();
    setEditingSegment({ segment, isNew });
  }

  function closeSegment() {
    Keyboard.dismiss();
    setEditingSegment(null);
  }

  function addSegment() {
    openSegment({
      id: `seg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `Segment ${structuredSegments.length + 1}`,
      kind: 'run',
      target: 'time',
      durationMinutes: 5,
      distanceUnit: 'mi',
      targetPaceUnit: 'mi',
      targetHrZone: 2,
    }, true);
  }

  function commitSegmentEdits(segments: CustomRunSegment[]) {
    setStructuredSegments(segments);
    setCustomName(current => {
      const name = current.trim() || runTypeLabel[runType];
      return runType === 'norwegian_4x4' && name === NORWEGIAN_4X4_TEMPLATE.title ? `${name} (edited)` : name;
    });
    setRunType('custom_segments');
    closeSegment();
    playNavigationHaptic();
  }

  function validateSegments() {
    if (runType !== 'custom_segments') return true;
    const invalid = structuredSegments.find(segment => !segment.label.trim() || !hasSegmentTarget(segment));
    if (!invalid) return true;
    setStep('segments');
    openSegment(invalid);
    return false;
  }

  function reviewWorkout() {
    if (!validateSegments()) return;
    setReviewFromTimeline(step === 'segments');
    setConfirmation(null);
    move('review');
  }

  async function authorizeSave(action: ReviewAction) {
    if (savePending.current || !validateSegments()) return;
    const lease = captureOwnerLease(true);
    if (!lease) {
      Alert.alert('StrideOS Pro', 'Sign in online to save custom workouts.');
      return;
    }
    savePending.current = true;
    setSavingAction(action);
    setConfirmation(null);
    try {
      await requireProAccess('custom-workouts');
      if (!saveAlive.current || !ownerLeaseIsCurrent(lease, true)) return;
      assertProAccess('custom-workouts');
      const store = useCustomWorkoutStore.getState();
      if (savedRunId.current && !store.customRuns.some(run => run.id === savedRunId.current)) {
        Alert.alert('Workout unavailable', 'This workout was removed from your library.');
        return;
      }
      const id = store.saveCustomRun({
        name: workoutName,
        runType,
        durationMinutes: reviewEstimate.estimatedMin,
        distanceMiles: reviewEstimate.estimatedMi,
        segmentSummary: outline.map(segment => segment.label).join(' · '),
        parameters,
        structuredSegments: reviewSegments,
      }, savedRunId.current);
      savedRunId.current = id;
      if (action === 'today') store.selectCustomRunToday(id, todayDateKey());
      if (action === 'setup') {
        router.push({ pathname: '/(tabs)/training', params: { tab: 'active', customRunId: id } });
      } else {
        playNavigationHaptic();
        setConfirmation(action);
      }
    } catch (error) {
      if (saveAlive.current && ownerLeaseIsCurrent(lease, true)) {
        Alert.alert('Could not save workout', error instanceof Error ? error.message : 'Try again in a moment.');
      }
    } finally {
      savePending.current = false;
      if (saveAlive.current) setSavingAction(null);
    }
  }

  // Expands a preset into the full segment editor so every warmup, rep, and
  // cooldown can be set by time or distance (m/km/mi) with its own pace.
  function customizePresetSegments() {
    if (runType === 'custom_segments') return;
    const expanded = presetSegmentsForRunType(runType, parameters, easyPaceSecPerMi);
    const stamp = Date.now();
    setStructuredSegments(expanded.map((segment, index) => ({ ...segment, id: `${segment.id}_${stamp}_${index}` })));
  }

  const heading = step === 'browse' ? 'Build a Run'
    : step === 'configure' ? (preset?.label ?? 'Configure run')
    : step === 'segments' ? 'Edit segments' : 'Review and save';

  return (
    <SafeAreaView style={[st.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader title={heading} eyebrow={step === 'browse' ? 'RUNNING' : 'BUILD A RUN'} onBack={goBack} />
      <Animated.View key={step} style={st.flowFrame} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}>
        <ScrollView contentContainerStyle={st.scroll} showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="never" automaticallyAdjustKeyboardInsets>
          {step === 'browse' ? (
            <View style={st.builderStack}>
              <Text style={[st.rowDetail, { color: C.textMuted }]}>Choose a workout type</Text>
              {RUN_TYPES.map(type => (
                <BuilderRow key={type.key} label={type.label} detail={type.detail} phases={type.phases}
                  onPress={() => { setRunType(type.key); move('configure'); }} />
              ))}
            </View>
          ) : null}
          {step === 'configure' ? (
            <View style={st.builderStack}>
              <Text style={[st.rowTitle, { color: C.text }]}>Workout name</Text>
              <TextInput
                style={[st.nameInput, { color: C.text, backgroundColor: C.card, borderColor: C.border }]}
                accessibilityLabel="Workout name" value={customName} onChangeText={setCustomName}
                placeholder={runTypeLabel[runType]} placeholderTextColor={C.textSubtle}
                selectionColor={C.primary} cursorColor={C.primary} maxLength={60} returnKeyType="done"
              />
              <PhaseStrip phases={phases} />
              {runType === 'custom_segments' ? (
                <Text style={[st.rowDetail, { color: C.textMuted }]}>{structuredSegments.length} segments</Text>
              ) : (
                <View style={[st.card, { backgroundColor: C.card }]}>
                  {runType === 'fartlek' && (
                    <Stepper
                      label="Total Duration" sub="You control the surges"
                      value={fartlekMin} unit="min" min={10} step={5}
                      onDecrement={() => setFartlekMin(v => Math.max(10, v - 5))}
                      onIncrement={() => setFartlekMin(v => v + 5)}
                    />
                  )}

                  {runType === 'tempo' && (
                    <>
                      <Stepper label="Warmup" value={warmupMi} unit="mi" min={0.1} step={0.1}
                        onDecrement={() => setWarmupMi(v => Math.max(0.1, Math.round((v - 0.1) * 10) / 10))}
                        onIncrement={() => setWarmupMi(v => Math.round((v + 0.1) * 10) / 10)}
                      />
                      <View style={st.divider} />
                      <Stepper label="Tempo Segment" sub="Comfortably hard effort"
                        value={tempoMi} unit="mi" min={0.1} step={0.1}
                        onDecrement={() => setTempoMi(v => Math.max(0.1, Math.round((v - 0.1) * 10) / 10))}
                        onIncrement={() => setTempoMi(v => Math.round((v + 0.1) * 10) / 10)}
                      />
                      <View style={st.divider} />
                      <Stepper label="Cooldown" value={cooldownMi} unit="mi" min={0.1} step={0.1}
                        onDecrement={() => setCooldownMi(v => Math.max(0.1, Math.round((v - 0.1) * 10) / 10))}
                        onIncrement={() => setCooldownMi(v => Math.round((v + 0.1) * 10) / 10)}
                      />
                    </>
                  )}

                  {runType === 'intervals' && (
                    <>
                      <Stepper label="Warmup" value={ivWarmupMi} unit="mi" min={0.1} step={0.1}
                        onDecrement={() => setIvWarmupMi(v => Math.max(0.1, Math.round((v - 0.1) * 10) / 10))}
                        onIncrement={() => setIvWarmupMi(v => Math.round((v + 0.1) * 10) / 10)}
                      />
                      <View style={st.divider} />
                      <Stepper label="Reps" value={ivReps} unit="reps" min={1}
                        onDecrement={() => setIvReps(v => Math.max(1, v - 1))}
                        onIncrement={() => setIvReps(v => v + 1)}
                      />
                      <View style={st.divider} />
                      <Stepper label="Work Distance" sub="Per rep" value={ivWorkMi} unit="mi" min={0.1} step={0.1}
                        onDecrement={() => setIvWorkMi(v => Math.max(0.1, Math.round((v - 0.1) * 10) / 10))}
                        onIncrement={() => setIvWorkMi(v => Math.round((v + 0.1) * 10) / 10)}
                      />
                      <View style={st.divider} />
                      <Stepper label="Rest Between Reps" value={ivRestMin} unit="min" min={1}
                        onDecrement={() => setIvRestMin(v => Math.max(1, v - 1))}
                        onIncrement={() => setIvRestMin(v => v + 1)}
                      />
                      <View style={st.divider} />
                      <Stepper label="Cooldown" value={ivCooldownMi} unit="mi" min={0.1} step={0.1}
                        onDecrement={() => setIvCooldownMi(v => Math.max(0.1, Math.round((v - 0.1) * 10) / 10))}
                        onIncrement={() => setIvCooldownMi(v => Math.round((v + 0.1) * 10) / 10)}
                      />
                    </>
                  )}

                  {runType === 'norwegian_4x4' && (
                    <View style={st.builderStack}>
                      <Text style={[st.rowTitle, { color: C.text }]}>
                        {NORWEGIAN_4X4_TEMPLATE.workIntervals} × {NORWEGIAN_4X4_TEMPLATE.workDurationMinutes} min controlled hard
                      </Text>
                      <Text style={[st.rowDetail, { color: C.textMuted }]}>
                        {NORWEGIAN_4X4_TEMPLATE.recoveryDurationMinutes} min easy between reps
                      </Text>
                      <Text style={[st.rowDetail, { color: C.textMuted }]}>
                        {NORWEGIAN_4X4_TEMPLATE.warmupDurationMinutes} min warm-up · {NORWEGIAN_4X4_TEMPLATE.cooldownDurationMinutes} min cool-down
                      </Text>
                    </View>
                  )}

                  {runType === 'long_run_strides' && (
                    <>
                      <Stepper label="Total Distance" value={lrDistanceMi} unit="mi" min={1} step={0.1}
                        onDecrement={() => setLrDistanceMi(v => Math.max(1, Math.round((v - 0.1) * 10) / 10))}
                        onIncrement={() => setLrDistanceMi(v => Math.round((v + 0.1) * 10) / 10)}
                      />
                      <View style={st.divider} />
                      <Stepper label="Strides" sub="20s hard, 45s recovery each"
                        value={lrStrides} unit="strides" min={2}
                        onDecrement={() => setLrStrides(v => Math.max(2, v - 1))}
                        onIncrement={() => setLrStrides(v => Math.min(10, v + 1))}
                      />
                    </>
                  )}
                </View>
              )}
              <Button label="Edit segments" variant="secondary" trailingIcon="chevron-forward"
                onPress={() => {
                  if (runType !== 'custom_segments') customizePresetSegments();
                  move('segments');
                }} />
              <Button label="Review workout" onPress={reviewWorkout} />
              {editId ? <Button label="Change workout type" variant="tertiary" onPress={() => move('browse')} /> : null}
            </View>
          ) : null}
          {step === 'segments' ? (
            <View style={st.builderStack}>
              <Text style={[st.rowDetail, { color: C.textMuted }]}>{workoutName}</Text>
              <View>
                {structuredSegments.map(segment => (
                  <BuilderRow key={segment.id} label={segment.label.trim() || 'Untitled segment'}
                    detail={`${SEGMENT_PHASES[segment.kind].label} · ${segmentSummary(segment)}`}
                    onPress={() => openSegment(segment)} />
                ))}
              </View>
              <Button label="Add segment" icon="add" variant="secondary" onPress={addSegment} />
              <Button label="Review run" onPress={reviewWorkout} />
            </View>
          ) : null}
          {step === 'review' ? (
            <View style={st.builderStack}>
              <Text style={[st.rowTitle, { color: C.text }]}>{workoutName}</Text>
              <Text style={[st.rowDetail, { color: C.textMuted }]}>About {reviewEstimate.estimatedMin} min · {reviewEstimate.estimatedMi} mi</Text>
              <PhaseStrip phases={reviewPhases.map(phase => SEGMENT_PHASES[phase.kind].tone)} />
              {reviewPhases.map(phase => (
                <View key={phase.segments[0]?.id} style={st.reviewPhase}>
                  <Text accessibilityRole="header" style={[st.fieldLabel, { color: C.textMuted }]}>
                    {SEGMENT_PHASES[phase.kind].label}
                  </Text>
                  {phase.segments.map(segment => (
                    <View key={segment.id} style={[st.reviewSegment, { borderBottomColor: C.border }]}>
                      <Text style={[st.rowTitle, { color: C.text }]}>{segment.label}</Text>
                      <Text style={[st.rowDetail, { color: C.textMuted }]}>{segmentSummary(segment)}</Text>
                    </View>
                  ))}
                </View>
              ))}
              <View style={st.reviewActions}>
                {REVIEW_ACTIONS.map(action => (
                  <BuilderRow key={action.key} label={savingAction === action.key ? 'Saving…' : action.label}
                    detail={action.detail} disabled={savingAction !== null}
                    onPress={() => { void authorizeSave(action.key); }} />
                ))}
              </View>
              {confirmation ? (
                <View style={st.builderStack}>
                  <Text accessibilityLiveRegion="polite" style={[st.confirmation, { color: C.positive }]}>
                    {confirmation === 'today' ? 'Saved and selected for today' : 'Saved under Running → Plan → Saved Custom Runs'}
                  </Text>
                  <Button label="Open Running Plan" variant="secondary" onPress={() =>
                    router.push({ pathname: '/(tabs)/training', params: { tab: 'plan' } })} />
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </Animated.View>
      <Host colorScheme={mode} seedColor={C.primary}>
        <BottomSheet isPresented={editingSegment !== null} onDismiss={closeSegment}
          containerColor={C.card} snapPoints={[{ fraction: 0.86 }]} contentPadding={{ top: 10, left: 16, right: 16 }}
          testID="run-segment-editor">
          <RNHostView>
            <View style={st.segmentSheet}>
              {editingSegment ? (
                <SegmentEditorForm key={editingSegment.segment.id} edit={editingSegment} onClose={closeSegment}
                  onApply={segment => commitSegmentEdits(editingSegment.isNew
                    ? [...structuredSegments, segment]
                    : structuredSegments.map(item => item.id === segment.id ? segment : item))}
                  onRemove={!editingSegment.isNew && structuredSegments.length > 1
                    ? () => commitSegmentEdits(structuredSegments.filter(segment => segment.id !== editingSegment.segment.id))
                    : undefined} />
              ) : null}
            </View>
          </RNHostView>
        </BottomSheet>
      </Host>
    </SafeAreaView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const st = StyleSheet.create({
  safe: {
    flex:            1,
    backgroundColor: colors.bg,
  },
  flowFrame: { flex: 1 },
  scroll: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.screenPadBottom },
  builderStack: { gap: 12 },
  builderRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 9 },
  rowCopy: { flex: 1, minWidth: 0, gap: 3 },
  rowTitle: { fontSize: FontSize.base, fontWeight: FontWeight.bold },
  rowDetail: { fontSize: FontSize.sm, flexShrink: 1 },
  rowPhase: { width: 42, flexShrink: 0 },
  phaseStrip: { flexDirection: 'row', gap: 3, height: 8, borderRadius: 4, overflow: 'hidden' },
  phaseBlock: { flex: 1 },
  reviewActions: { marginTop: 8 },
  confirmation: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  card: {
    backgroundColor: colors.card,
    borderRadius:    Radius.md,
    padding:         spacing.lg,
    marginBottom:    spacing.cardGap,
  },
  nameInput: {
    color:             colors.text,
    backgroundColor:   colors.bg,
    borderRadius:      Radius.sm,
    borderWidth:       1,
    borderColor:       colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical:   spacing.sm,
    minHeight:          44,
    fontSize:          FontSize.base,
  },
  divider: {
    height:          1,
    backgroundColor: colors.border,
    marginVertical:  spacing.md,
  },
  segmentSheet: { flex: 1, minWidth: 0 },
  segmentSheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  sheetTitle: { flex: 1, fontFamily: 'CormorantGaramond_700Bold', fontSize: 28 },
  sheetContent: { gap: 14, paddingBottom: 24 },
  fieldGroup: { gap: 6 },
  fieldLabel: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  segmentChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segmentChip: { borderWidth: 1, borderRadius: 999, minHeight: 44,
    justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6 },
  segmentChipText: { fontSize: FontSize.sm, fontWeight: FontWeight.bold },
  reviewPhase: { gap: 4, paddingTop: 6 },
  reviewSegment: { minHeight: 54, justifyContent: 'center', gap: 3,
    borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  stepRow: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
  },
  stepLabel: {
    color:      colors.text,
    fontSize:   FontSize.base,
    fontWeight: FontWeight.medium,
  },
  stepSub: {
    color:    colors.textMuted,
    fontSize: FontSize.xs,
    marginTop: 1,
  },
  stepControls: {
    flexDirection: 'row',
    alignItems:    'center',
    gap:           spacing.sm,
  },
  stepBtn: {
    width:           30,
    height:          30,
    borderRadius:    15,
    backgroundColor: colors.border,
    alignItems:      'center',
    justifyContent:  'center',
  },
  stepVal: {
    color:      colors.text,
    fontSize:   FontSize.base,
    fontWeight: FontWeight.bold,
    minWidth:   48,
    textAlign:  'center',
  },
  stepUnit: {
    color:      colors.textMuted,
    fontWeight: '400',
    fontSize:   FontSize.xs,
  },
});

export default function RunCreatorScreen() {
  return <ProFeatureGate feature="custom-workouts" title="Custom running workouts"><RunCreatorScreenContent /></ProFeatureGate>;
}
