import { captureOwnerLease } from '../../../src/lib/localDataOwner';
import { deleteCompletedWorkout } from '../../../src/lib/completedWorkoutDeletion';
import { formatHistoryNumber } from '../../../src/utils/historyFormatting';
import { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';
import { Ionicons } from '@expo/vector-icons';
import { Swipeable } from 'react-native-gesture-handler';

import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import Modal from '../../../src/components/ui/RecoverableModal';
import Button from '../../../src/components/ui/Button';
import { todayDateOnly } from '../../../src/utils/dateOnly';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { DEFAULT_HISTORY_SCOPE, HISTORY_DURATIONS, HISTORY_PERIODS, historyMinutes, performedExerciseNames, scopeActivityHistory, type HistoryScope } from '../../../src/utils/activityHistoryScope';

import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import HealthRestoreCard from '../../../src/components/activity/HealthRestoreCard';
import { useActivityStore } from '../../../src/store/activityStore';
import { useRecalculationStore } from '../../../src/store/recalculationStore';
import { runRecalculation } from '../../../src/lib/recalculation';
import { useColors } from '../../../src/theme/useColors';
import type { Activity, ActivityFilter, ActivityType } from '../../../src/types/activity';
import { summarizeActivityLoad } from '../../../src/utils/activityLoad';
import { displayLabel } from '../../../src/utils/displayLabels';

function formatLastUpdated(lastRunAt: number | null): string {
  if (!lastRunAt) return 'Never run';
  const diffMs = Date.now() - lastRunAt;
  if (diffMs < 60_000) return 'Just now';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)} min ago`;
  return new Date(lastRunAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const FILTERS: { key: ActivityFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'running', label: 'Running' },
  { key: 'walking', label: 'Walking' },
  { key: 'cycling', label: 'Cycling' },
  { key: 'swimming', label: 'Swimming' },
  { key: 'hiking', label: 'Hiking' },
  { key: 'skiing', label: 'Skiing' },
  { key: 'strength', label: 'Strength' },
  { key: 'mobility', label: 'Mobility' },
  { key: 'hiit_mixed', label: 'HIIT / Mixed' },
  { key: 'other', label: 'Other' },
];

function iconFor(type: ActivityType): keyof typeof Ionicons.glyphMap {
  if (type === 'running' || type === 'walking' || type === 'hiking') return 'footsteps-outline';
  if (type === 'cycling' || type === 'indoor_cycling') return 'bicycle-outline';
  if (type === 'swimming') return 'water-outline';
  if (type.includes('skiing')) return 'snow-outline';
  if (type === 'strength') return 'barbell-outline';
  if (type === 'mobility') return 'body-outline';
  return 'fitness-outline';
}

type HistoryRow = { kind: 'toolbar' } | { kind: 'empty' } | { kind: 'date'; day: string; time: number } | { kind: 'activity'; activity: Activity };

function metricLine(activity: Activity, metric: boolean): string {
  const duration = formatHistoryNumber(historyMinutes(activity));
  const distance = (activity.metrics.distanceMeters ?? 0) / (metric ? 1000 : 1609.344);
  const details = [`${duration} min`];
  if (distance > 0) details.push(`${formatHistoryNumber(distance)} ${metric ? 'km' : 'mi'}`);
  if (activity.rpe) details.push(`RPE ${formatHistoryNumber(activity.rpe)}`);
  return details.join(' · ');
}

function isMeaningfulActivity(activity: Activity): boolean {
  const durationSeconds = activity.metrics.durationSeconds ?? activity.metrics.elapsedTimeSeconds ?? 0;
  const distanceMeters = activity.metrics.distanceMeters ?? 0;
  const load = activity.trainingLoad.wholeBody ?? 0;
  if (durationSeconds > 60) return true;
  if (distanceMeters > 80) return true;
  if (load > 8) return true;
  if (activity.source === 'tracked' && durationSeconds > 0) return true;
  return Boolean(activity.notes?.trim() || activity.scheduledSessionId);
}

export default function ActivityScreen() {
  const C = useColors();
  const router = useRouter();
  const activities = useActivityStore(state => state.activities);
  const recalculationStatus = useRecalculationStore(state => state.status);
  const recalculationLastRunAt = useRecalculationStore(state => state.lastRunAt);
  const recalculationError = useRecalculationStore(state => state.error);
  const metric = useSettingsStore(state => state.units === 'metric');
  const [scope, setScope] = useState<HistoryScope>(DEFAULT_HISTORY_SCOPE);
  const [draft, setDraft] = useState<HistoryScope | null>(null);
  const [showInsights, setShowInsights] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInput = useRef<TextInput>(null);
  const scrollY = useSharedValue(0);
  const summaryHeight = useSharedValue(1);
  const toolbarWidth = useSharedValue(0);
  const reduced = useReducedMotion();
  const scroll = useAnimatedScrollHandler(event => { scrollY.value = event.contentOffset.y; });
  const forceSearch = searchFocused || searchQuery.length > 0;
  const searchStyle = useAnimatedStyle(() => {
    const end = Math.max(1, summaryHeight.value);
    const width = Math.max(44, toolbarWidth.value - 94);
    if (forceSearch || (reduced && scrollY.value >= end)) return { width };
    if (reduced) return { width: 44 };
    return { width: interpolate(scrollY.value, [Math.max(0, end - 112), end], [44, width], Extrapolation.CLAMP) };
  });
  const meaningful = useMemo(() => activities.filter(isMeaningfulActivity), [activities]);
  const visible = scopeActivityHistory(meaningful, scope, searchQuery, new Date());
  const totals = visible.reduce((sum, activity) => {
    if (activity.activityType === 'running') sum.meters += activity.metrics.distanceMeters ?? 0;
    if (activity.activityType === 'strength') sum.strength += historyMinutes(activity);
    sum.sports.set(activity.activityType, (sum.sports.get(activity.activityType) ?? 0) + 1);
    for (const name of new Set(performedExerciseNames(activity))) sum.exercises.set(name, (sum.exercises.get(name) ?? 0) + 1);
    return sum;
  }, { meters: 0, strength: 0, sports: new Map<ActivityType, number>(), exercises: new Map<string, number>() });
  const days = new Set<string>();
  const rows: HistoryRow[] = [{ kind: 'toolbar' }];
  for (const activity of visible) {
    const day = todayDateOnly(new Date(activity.startTime));
    if (!days.has(day)) {
      days.add(day);
      rows.push({ kind: 'date', day, time: activity.startTime });
    }
    rows.push({ kind: 'activity', activity });
  }
  if (!visible.length) rows.push({ kind: 'empty' });

  function confirmDeleteActivity(activity: Activity) {
    const lease = captureOwnerLease();
    if (!lease) return;
    const performDelete = () => { void deleteCompletedWorkout(activity.id, lease).catch(error => Alert.alert('Deletion not confirmed', error instanceof Error ? error.message : 'Retry deleting this workout.', [{ text: 'Not now', style: 'cancel' }, { text: 'Retry', onPress: performDelete }])); };
    Alert.alert(
      'Delete this activity?',
      'This deletes the entire workout from StrideOS history and its account backup. It does not delete the workout from Apple Health. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Activity',
          style: 'destructive',
          onPress: performDelete,
        },
      ],
    );
  }

  function renderActivityRow(activity: Activity) {
    return (
      <Swipeable
        overshootRight={false}
        renderRightActions={() => (
          <TouchableOpacity
            style={[s.deleteAction, { backgroundColor: C.critical }]}
            onPress={() => confirmDeleteActivity(activity)}
            accessibilityLabel={`Delete ${displayLabel(activity.activityType)} activity`}
          >
            <Ionicons name="trash-outline" size={20} color="#fff" />
            <Text style={s.deleteActionText}>Delete</Text>
          </TouchableOpacity>
        )}
      >
        <TouchableOpacity
          style={[s.activityCard, { backgroundColor: C.card, borderColor: C.border }]}
          onPress={() => router.push({ pathname: '/(tabs)/activity/[activityId]', params: { activityId: activity.id } } as never)}
          onLongPress={() => confirmDeleteActivity(activity)}
          delayLongPress={450}
          accessibilityHint="Double tap to open. Long press for activity actions including delete."
        >
          <View style={[s.activityIcon, { backgroundColor: C.primaryDim }]}>
            <Ionicons name={iconFor(activity.activityType)} size={20} color={C.primary} />
          </View>
          <View style={s.activityCopy}>
            <Text style={[s.activityTitle, { color: C.text }]}>
              {activity.subtype === 'run_walk' ? 'Run / Walk' : displayLabel(activity.activityType)}
            </Text>
            <Text style={[s.activityMeta, { color: C.textMuted }]}>
              {metricLine(activity, metric)}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
        </TouchableOpacity>
      </Swipeable>
    );
  }

  function renderEmptyState() {
    return (
      <View style={[s.empty, { backgroundColor: C.card, borderColor: C.border }]}>
        <Ionicons name="pulse-outline" size={26} color={C.primary} />
        <Text style={[s.activityTitle, { color: C.text }]}>
          {meaningful.length === 0 ? 'No activities yet' : 'No activities in this filter'}
        </Text>
        <Text style={[s.activityMeta, { color: C.textMuted, textAlign: 'center' }]}>
          {meaningful.length === 0
            ? 'Your completed runs, walks, rides, strength sessions, mobility sessions, and other training will appear here.'
            : 'Try another search or filter, or add a completed activity.'}
        </Text>
        <View style={s.emptyActions}>
          <TouchableOpacity
            style={[s.emptyAction, { backgroundColor: C.primary }]}
            onPress={() => router.push('/(tabs)/activity/start' as never)}
          >
            <Text style={[s.actionText, { color: C.onPrimary }]}>Start an Activity</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.emptyAction, { backgroundColor: C.cardAlt, borderColor: C.border }]}
            onPress={() => router.push('/(tabs)/dashboard' as never)}
          >
            <Text style={[s.actionText, { color: C.text }]}>View Today’s Plan</Text>
          </TouchableOpacity>
        </View>
        {meaningful.length === 0 ? <HealthRestoreCard /> : null}
      </View>
    );
  }

  function renderSummary(showAction: boolean) {
    return <View style={[s.loadCard, { backgroundColor: C.card, borderColor: C.border }]}>
      <View style={s.row}>
        <Text style={[s.activityTitle, { color: C.text }]}>{scope.period}</Text>
        {showAction ? <Pressable accessibilityRole="button" onPress={() => setShowInsights(true)} style={s.smallAction}>
          <Text style={[s.link, { color: C.primary }]}>Insights</Text>
        </Pressable> : null}
      </View>
      <Text style={[s.loadValue, { color: C.text }]}>{visible.length} {visible.length === 1 ? 'workout' : 'workouts'}</Text>
      <Text style={[s.body, { color: C.textMuted }]}>
        {formatHistoryNumber(totals.meters / (metric ? 1000 : 1609.344))} {metric ? 'km' : 'mi'} running · {formatHistoryNumber(totals.strength)} min strength
      </Text>
    </View>;
  }

  function renderToolbar() {
    return <View style={[s.toolbar, { backgroundColor: C.bg }]} onLayout={event => {
      toolbarWidth.value = event.nativeEvent.layout.width;
    }}>
      <Animated.View style={[s.searchInput, searchStyle, { backgroundColor: C.card, borderColor: C.border }]}>
        <Pressable style={s.iconButton} accessibilityLabel="Open history search" accessibilityRole="button"
          onPress={() => searchInput.current?.focus()}>
          <Ionicons name="search-outline" size={20} color={C.primary} />
        </Pressable>
        <TextInput ref={searchInput} value={searchQuery} onChangeText={setSearchQuery}
          onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)}
          placeholder="Search workouts or exercises" accessibilityLabel="Search workouts or exercises"
          placeholderTextColor={C.textDim} style={[s.searchText, { color: C.text }]}
          autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing" />
      </Animated.View>
      <Pressable accessibilityRole="button" onPress={() => setDraft(scope)} style={[s.filterButton, { borderColor: C.border }]}>
        <Ionicons name="options-outline" size={18} color={C.primary} /><Text style={[s.link, { color: C.text }]}>Filter</Text>
      </Pressable>
    </View>;
  }

  function renderRow({ item }: { item: HistoryRow }) {
    if (item.kind === 'toolbar') return renderToolbar();
    if (item.kind === 'empty') return renderEmptyState();
    if (item.kind === 'date') return <Text accessibilityRole="header" style={[s.day, { color: C.textMuted }]}>
      {new Date(item.time).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
    </Text>;
    return renderActivityRow(item.activity);
  }

  function renderChoices<T extends string>(title: string, options: { key: T; label: string }[], selected: T, choose: (key: T) => void) {
    return <View style={s.filterSection}>
      <Text accessibilityRole="header" style={[s.activityTitle, { color: C.text }]}>{title}</Text>
      <View style={s.filters}>{options.map(option => (
        <Pressable key={option.key} onPress={() => choose(option.key)} accessibilityRole="button"
          accessibilityState={{ selected: option.key === selected }} style={[s.filter, {
            borderColor: selected === option.key ? C.primary : C.border,
            backgroundColor: selected === option.key ? C.primaryDim : C.card,
          }]}>
          <Text style={[s.filterText, { color: C.text }]}>{option.label}</Text>
        </Pressable>
      ))}</View>
    </View>;
  }

  const insightLoad = showInsights ? summarizeActivityLoad(visible) : null;
  return (
    <SafeAreaView style={[s.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader title="History" onBack={() => router.back()} right={(
        <TouchableOpacity onPress={() => router.push('/(tabs)/activity/manual' as never)} style={s.iconButton} accessibilityLabel="Log activity">
          <Ionicons name="add" size={25} color={C.primary} />
        </TouchableOpacity>
      )} />
      <Animated.FlatList
        data={rows}
        keyExtractor={item => item.kind === 'activity' ? item.activity.id : item.kind === 'date' ? item.day : item.kind}
        renderItem={renderRow}
        ListHeaderComponent={<View onLayout={event => { summaryHeight.value = event.nativeEvent.layout.height; }}>
          {renderSummary(true)}
        <View style={s.actions}>
          <TouchableOpacity
            style={[s.action, { backgroundColor: C.primary }]}
            onPress={() => router.push('/(tabs)/activity/start' as never)}
          >
            <Ionicons name="navigate-outline" size={18} color={C.onPrimary} />
            <Text style={[s.actionText, { color: C.onPrimary }]}>Track Workout</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.action, { backgroundColor: C.card, borderColor: C.border }]}
            onPress={() => router.push('/(tabs)/activity/plans' as never)}
          >
            <Ionicons name="flag-outline" size={18} color={C.primary} />
            <Text style={[s.actionText, { color: C.text }]}>Training Paths</Text>
          </TouchableOpacity>
        </View>


        </View>}
        stickyHeaderIndices={[1]}
        onScroll={scroll}
        scrollEventThrottle={16}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />
      <Modal visible={draft !== null} onRequestClose={() => setDraft(null)}>
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
          <ScreenHeader title="Filter history" />
          {draft ? <>
            {renderChoices('Time range', HISTORY_PERIODS.map(key => ({ key, label: key })), draft.period, period => setDraft({ ...draft, period }))}
            {renderChoices('Activity', FILTERS, draft.sport, sport => setDraft({ ...draft, sport }))}
            {renderChoices('Duration', HISTORY_DURATIONS.map(key => ({ key, label: key })), draft.duration, duration => setDraft({ ...draft, duration }))}
            <Text style={[s.activityTitle, { color: C.text }]}>Exercise performed</Text>
            <TextInput value={draft.exercise} onChangeText={exercise => setDraft({ ...draft, exercise })}
              accessibilityLabel="Exercise performed" placeholder="Exercise name" placeholderTextColor={C.textDim}
              style={[s.exerciseField, { color: C.text, borderColor: C.border, backgroundColor: C.card }]} returnKeyType="done" />
            <Button label="Apply filters" onPress={() => { setScope(draft); setDraft(null); }} />
            <Button label="Reset filters" variant="secondary" onPress={() => setDraft(DEFAULT_HISTORY_SCOPE)} />
          </> : null}
        </ScrollView>
      </Modal>
      <Modal visible={showInsights} onRequestClose={() => setShowInsights(false)}>
        <ScrollView contentContainerStyle={s.content}>
          <ScreenHeader title="Insights" />
          {renderSummary(false)}
          <View style={[s.loadCard, { backgroundColor: C.card, borderColor: C.border }]}>
            <Text style={[s.activityTitle, { color: C.text }]}>Training breakdown</Text>
            <Text style={[s.body, { color: C.textMuted }]}>{days.size} {days.size === 1 ? 'day' : 'days'} trained</Text>
            {[...totals.sports].map(([sport, count]) => <View key={sport} style={s.breakdown}>
              <Text style={[s.body, { color: C.text }]}>{displayLabel(sport)}</Text>
              <Text style={[s.body, { color: C.textMuted }]}>{count} {count === 1 ? 'workout' : 'workouts'}</Text>
            </View>)}
          </View>
          {totals.exercises.size > 0 ? <View style={[s.loadCard, { backgroundColor: C.card, borderColor: C.border }]}>
            <Text style={[s.activityTitle, { color: C.text }]}>Exercises logged</Text>
            {[...totals.exercises].sort((a, b) => b[1] - a[1]).map(([name, count]) => <View key={name} style={s.breakdown}>
              <Text style={[s.body, { color: C.text, flexShrink: 1 }]}>{name}</Text>
              <Text style={[s.body, { color: C.textMuted }]}>{count} {count === 1 ? 'workout' : 'workouts'}</Text>
            </View>)}
          </View> : null}
          {insightLoad ? <>
        <View style={[s.refreshRow, { backgroundColor: C.card, borderColor: C.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[s.refreshLabel, { color: C.textDim }]}>
              {recalculationStatus === 'error' ? 'REFRESH FAILED' : 'ANALYTICS LAST UPDATED'}
            </Text>
            <Text style={[s.refreshValue, { color: recalculationStatus === 'error' ? C.critical : C.text }]}>
              {recalculationStatus === 'running' ? 'Refreshing…' : recalculationStatus === 'error' ? (recalculationError ?? 'Unknown error') : formatLastUpdated(recalculationLastRunAt)}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => runRecalculation('manual_refresh', activities)}
            style={[s.refreshButton, { backgroundColor: C.cardAlt, borderColor: C.border }]}
            accessibilityRole="button"
            accessibilityLabel="Refresh Training Plan"
            accessibilityHint="Recalculates future training guidance from chronologically sorted activity history."
            disabled={recalculationStatus === 'running'}
          >
            <Ionicons name="refresh-outline" size={16} color={C.primary} />
            <Text style={[s.refreshButtonText, { color: C.primary }]}>Refresh Training Plan</Text>
          </TouchableOpacity>
        </View>

        <View style={[s.loadCard, { backgroundColor: C.card, borderColor: C.border }]}>
          <View style={s.row}>
            <View>
              <Text style={[s.cardLabel, { color: C.textDim }]}>WORKOUT LOAD</Text>
              <Text style={[s.loadValue, { color: C.text }]}>{Math.round(insightLoad.wholeBody)}</Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/(tabs)/activity/preferences' as never)}>
              <Text style={[s.link, { color: C.primary }]}>Training preferences</Text>
            </TouchableOpacity>
          </View>
          <View style={s.loadGrid}>
            <Text style={[s.loadSmall, { color: C.textMuted }]}>Running {Math.round(insightLoad.running)}</Text>
            <Text style={[s.loadSmall, { color: C.textMuted }]}>Walking {Math.round(insightLoad.walking)}</Text>
            <Text style={[s.loadSmall, { color: C.textMuted }]}>Cross {Math.round(insightLoad.crossTraining)}</Text>
            <Text style={[s.loadSmall, { color: C.textMuted }]}>Strength {Math.round(insightLoad.strength)}</Text>
          </View>
          <Text style={[s.limitation, { color: C.textMuted }]}>
            Workload is a trend for planning and recovery—not an injury predictor. Cycling or swimming distance is never converted into running mileage.
          </Text>
        </View>


          </> : null}
        </ScrollView>
      </Modal>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 18, paddingBottom: 120 },
  actions: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  refreshRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  refreshLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  refreshValue: { fontSize: 13, fontWeight: '700', marginTop: 3 },
  refreshButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  refreshButtonText: { fontSize: 12, fontWeight: '800' },
  action: { flex: 1, minHeight: 50, borderWidth: 1, borderColor: 'transparent', borderRadius: 14, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: 13, fontWeight: '800' },
  loadCard: { borderWidth: 1, borderRadius: 18, padding: 16, marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  cardLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  loadValue: { fontSize: 42, fontWeight: '900', marginTop: 2 },
  link: { fontSize: 12, fontWeight: '800' },
  loadGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  loadSmall: { fontSize: 12, fontWeight: '700' },
  limitation: { fontSize: 11, lineHeight: 16, marginTop: 10 },
  body: { fontSize: 14, lineHeight: 21, marginTop: 4 },
  smallAction: { minHeight: 44, justifyContent: 'center', marginTop: -12 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, paddingVertical: 8 },
  searchInput: { height: 46, borderWidth: 1, borderRadius: 13, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  searchText: { flex: 1, minWidth: 0, paddingRight: 8, fontSize: 14, minHeight: 44 },
  filterButton: { minWidth: 86, minHeight: 44, borderWidth: 1, borderRadius: 12, gap: 5, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterSection: { marginBottom: 18, gap: 8 },
  exerciseField: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, marginVertical: 8 },
  day: { fontSize: 13, fontWeight: '700', marginTop: 14, marginBottom: 8 },
  breakdown: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 8 },

  filter: { minHeight: 44, justifyContent: 'center', borderWidth: 1, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 },
  filterText: { fontSize: 12, fontWeight: '800' },
  activityCard: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  deleteAction: { width: 96, borderRadius: 16, marginBottom: 10, alignItems: 'center', justifyContent: 'center', gap: 3 },
  deleteActionText: { color: '#fff', fontSize: 12, fontWeight: '900' },
  activityIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  activityCopy: { flex: 1, minWidth: 0 },
  activityTitle: { fontSize: 15, fontWeight: '900' },
  activityMeta: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  empty: { borderWidth: 1, borderRadius: 16, padding: 24, alignItems: 'center', gap: 8 },
  emptyActions: { alignSelf: 'stretch', gap: 8, marginTop: 8 },
  emptyAction: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
});
