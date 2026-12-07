import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button as NativeButton, Column, Host } from '@expo/ui';
import { impactAsync, ImpactFeedbackStyle } from 'expo-haptics';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useColors } from '../../theme/useColors';
import { useThemeMode } from '../../store/themeStore';
import { useSettingsStore } from '../../store/settingsStore';
import { displayLabel } from '../../utils/displayLabels';
import { copyWorkoutLibraryFilters, emptyWorkoutLibraryFilters, libraryFilterCount, toggleLibraryFilter, type WorkoutLibraryFilters as Filters } from '../../utils/workoutLibraryFilters';
import Button from '../ui/Button';
import MuscleTargetGrid from './MuscleTargetGrid';

type Option = { value: string; label: string };
type Props = { value: Filters; onApply: (value: Filters) => void; categories: Option[]; muscles: string[]; equipment?: string[]; countMatches?: (draft: Filters) => number };
type Group = 'categories' | 'muscles' | 'equipment' | 'time';
const GROUPS = [
  { key: 'categories', label: 'Categories', hint: 'Match any selected category.' },
  { key: 'muscles', label: 'Muscles', hint: 'Match every selected muscle or area.' },
  { key: 'equipment', label: 'Equipment', hint: 'Uses every selected item. A workout may need other equipment too.' },
  { key: 'time', label: 'Time', hint: 'Show workouts at or below this time.' },
] as const;
const MAX_MINUTES = [10, 15, 20, 30, 45, 60, 90];

function playSelectionFeedback() {
  if (useSettingsStore.getState().workoutHapticsEnabled) void impactAsync(ImpactFeedbackStyle.Light).catch(() => undefined);
}

/** Draft choices never change results until Apply; closing without Apply discards them. */
export default function WorkoutLibraryFilters({ value, onApply, categories, muscles, equipment = [], countMatches }: Props) {
  const C = useColors();
  const { height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<Group>('categories');
  const [draft, setDraft] = useState(() => copyWorkoutLibraryFilters(value));
  const [panelHeight, setPanelHeight] = useState(0);
  const visibleHeight = useSharedValue(0);
  useEffect(() => {
    const target = open ? panelHeight : 0;
    visibleHeight.value = reduceMotion ? target : withTiming(target, {
      duration: open ? 480 : 260,
      easing: Easing.out(Easing.cubic),
    });
  }, [open, panelHeight, reduceMotion, visibleHeight]);
  const revealStyle = useAnimatedStyle(() => ({ height: visibleHeight.value }));

  const groups = GROUPS.filter(item => item.key !== 'equipment' || equipment.length > 0);
  const optionsHeight = Math.max(92, Math.min(176, Math.round(height * 0.2)));
  const appliedCount = libraryFilterCount(value);
  const filterLabel = appliedCount ? `Filters · ${appliedCount} applied` : 'Filters';
  const choiceData = {
    categories,
    muscles: muscles.map(option => ({ value: option, label: displayLabel(option) })),
    equipment: equipment.map(option => ({ value: option, label: displayLabel(option) })),
  };
  const activeGroup = groups.find(item => item.key === group) ?? groups[0]!;
  const activeKey = activeGroup.key;
  const matchCount = open ? countMatches?.(draft) : undefined;

  function togglePanel() {
    if (!open) {
      setDraft(copyWorkoutLibraryFilters(value));
      setGroup('categories');
    }
    setOpen(!open);
  }

  function toggleChoice(key: Exclude<Group, 'time'>, option: string) {
    const checked = !draft[key].includes(option);
    if (checked) playSelectionFeedback();
    setDraft(current => ({ ...current, [key]: toggleLibraryFilter(current[key], option, checked) }));
  }

  function chooseDuration(minutes: number | null) {
    if (minutes === draft.maxMinutes) return;
    playSelectionFeedback();
    setDraft(current => ({ ...current, maxMinutes: minutes }));
  }

  function renderChoice(id: string, label: string, checked: boolean, onPress: () => void) {
    return <Pressable key={id} testID={id} accessibilityRole={activeKey === 'time' ? 'radio' : 'checkbox'}
      accessibilityLabel={label} accessibilityState={{ checked }} onPress={onPress}
      style={[styles.chip, { borderColor: checked ? C.primary : C.border, backgroundColor: checked ? C.primaryDim : C.cardAlt }]}>
      {checked && <Ionicons name="checkmark" size={14} color={C.primary} />}
      <Text style={[styles.chipText, { color: checked ? C.text : C.textMuted }]}>{label}</Text>
    </Pressable>;
  }

  return <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={filterLabel} accessibilityState={{ expanded: open }}
      accessibilityHint={open ? 'Closes filters and discards unapplied choices.' : undefined}
      testID="library-filter-toggle" onPress={togglePanel} style={styles.header}>
      <View style={styles.headerLabel}>
        <Ionicons name="options-outline" size={18} color={C.primary} />
        <Text style={[styles.title, { color: C.primary }]}>{filterLabel}</Text>
      </View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.textMuted} />
    </Pressable>
    <Animated.View pointerEvents={open ? 'auto' : 'none'} accessibilityElementsHidden={!open}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      style={[styles.clip, revealStyle]}>
      <View style={styles.content} onLayout={event => setPanelHeight(event.nativeEvent.layout.height)}>
        <View style={styles.groups} accessibilityRole="tablist">
          {groups.map(item => {
            const count = item.key === 'time' ? Number(draft.maxMinutes != null) : draft[item.key].length;
            const selected = activeKey === item.key;
            return <Pressable key={item.key} testID={`library-group-${item.key}`} accessibilityRole="tab"
              accessibilityState={{ selected }} accessibilityLabel={count ? `${item.label}, ${count} selected` : item.label}
              onPress={() => setGroup(item.key)} style={[styles.group, { backgroundColor: selected ? C.primaryDim : C.cardAlt }]}>
              <Text style={[styles.groupLabel, { color: selected ? C.text : C.textMuted }]}>{item.label}{count ? ` · ${count}` : ''}</Text>
            </Pressable>;
          })}
        </View>
        <Text style={[styles.hint, { color: C.textMuted }]}>{activeGroup.hint}</Text>
        <ScrollView key={activeKey} testID="library-filter-options" nestedScrollEnabled
          style={[styles.options, { maxHeight: optionsHeight }]} contentContainerStyle={styles.choices}>
          {activeKey === 'time' ? <>
            {renderChoice('library-max-any', 'Any duration', draft.maxMinutes == null, () => chooseDuration(null))}
            {MAX_MINUTES.map(minutes => renderChoice(`library-max-${minutes}`, `${minutes} min or less`, draft.maxMinutes === minutes, () => chooseDuration(minutes)))}
          </> : activeKey === 'muscles' ? (
            <MuscleTargetGrid options={choiceData.muscles} selected={draft.muscles} multiple
              onSelect={option => toggleChoice('muscles', option)} testIdPrefix="library-muscles-" />
          ) : choiceData[activeKey].map(option => renderChoice(`library-${activeKey}-${option.value}`, option.label,
            draft[activeKey].includes(option.value), () => toggleChoice(activeKey, option.value)))}
        </ScrollView>
        <View style={[styles.actions, { borderTopColor: C.border }]}>
          <Button label="Clear choices" size="sm" variant="tertiary" onPress={() => setDraft(emptyWorkoutLibraryFilters())} />
          <Button label={matchCount === undefined ? 'Apply filters' : `Show ${matchCount} ${matchCount === 1 ? 'workout' : 'workouts'}`} size="sm" style={styles.apply} onPress={() => {
            onApply(copyWorkoutLibraryFilters(draft)); setOpen(false);
          }} />
        </View>
      </View>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  card: { marginBottom: 12, borderWidth: 1, borderRadius: 14 },
  header: { minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  headerLabel: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flexShrink: 1, fontSize: 15, fontWeight: '700' },
  clip: { overflow: 'hidden' },
  content: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 12, paddingBottom: 12, gap: 8 },
  groups: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  group: { minHeight: 44, maxWidth: '100%', borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, paddingVertical: 5 },
  groupLabel: { fontSize: 13, fontWeight: '700' },
  hint: { fontSize: 12, lineHeight: 16 },
  options: { flexGrow: 0 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 6, rowGap: 6, paddingBottom: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', minHeight: 44, maxWidth: '100%', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderRadius: 9 },
  chipText: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, paddingTop: 8, gap: 6 },
  apply: { flexGrow: 1 },
});

export function LibraryViewSelector({ value, onChange, recommendedCount, allLabel }: {
  value: 'recommended' | 'all'; onChange: (value: 'recommended' | 'all') => void; recommendedCount: number; allLabel: string;
}) {
  const C = useColors();
  const mode = useThemeMode();
  return <View style={{ marginBottom: 12 }}>
    <Host matchContents={{ vertical: true }} colorScheme={mode} seedColor={C.primary} ignoreSafeArea="all" style={{ width: '100%' }}>
      <Column spacing={8}>
        <NativeButton label={`Recommended for you (${recommendedCount})${value === 'recommended' ? ' · selected' : ''}`} variant={value === 'recommended' ? 'filled' : 'outlined'} onPress={() => onChange('recommended')} />
        <NativeButton label={`${allLabel}${value === 'all' ? ' · selected' : ''}`} variant={value === 'all' ? 'filled' : 'outlined'} onPress={() => onChange('all')} />
      </Column>
    </Host>
  </View>;
}
