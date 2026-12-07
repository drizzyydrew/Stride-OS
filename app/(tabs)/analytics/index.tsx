import { Ionicons } from '@expo/vector-icons';
import { BottomSheet, Host, RNHostView } from '@expo/ui';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import InsightDisclosure from '../../../src/components/coaching/InsightDisclosure';
import { playNavigationHaptic } from '../../../src/components/layout/PageMotion';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import Button from '../../../src/components/ui/Button';
import StrideDateField from '../../../src/components/ui/StrideDateField';
import { LAYOUT } from '../../../src/constants/layout';
import { useActivityStore } from '../../../src/store/activityStore';
import { useReadinessStore } from '../../../src/store/readinessStore';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { useColors } from '../../../src/theme/useColors';
import { calculateActivityLoadTrend } from '../../../src/utils/activityLoad';
import {
  ANALYTICS_PRESETS,
  describeAnalyticsDates,
  resolveAnalyticsRange,
  summarizeAnalytics,
  validAnalyticsDates,
  type AnalyticsBucket,
  type AnalyticsSelection,
  type CustomAnalyticsDates,
} from '../../../src/utils/analyticsRangeEngine';
import { addDaysToDateOnly, dateOnlyToLocalTimestamp, todayDateOnly } from '../../../src/utils/dateOnly';
import { formatPaceSec } from '../../../src/utils/units';

const PANELS = ['Run', 'Strength', 'Recovery'] as const;
const reveal = FadeIn.duration(150).reduceMotion(ReduceMotion.System);
const plural = (count: number, name: string) => `${count} ${name}${count === 1 ? '' : 's'}`;

function TrendChart({ buckets, describeValue, fixedScale }: {
  buckets: AnalyticsBucket[];
  describeValue: (value: number) => string;
  fixedScale?: number;
}) {
  const C = useColors();
  const max = fixedScale ?? Math.max(1, ...buckets.map(bucket => bucket.value ?? 0));
  const summary = buckets.map(bucket =>
    `${describeAnalyticsDates(bucket)}, ${bucket.value == null ? 'no value' : describeValue(bucket.value)}`).join('. ');

  return (
    <View accessible accessibilityLabel={summary} style={styles.chart}>
      <View style={[styles.bars, { borderColor: C.border }]}>
        {buckets.map(bucket => (
          <View key={bucket.start} style={[
            styles.bar,
            {
              backgroundColor: bucket.value == null ? C.border : C.primary,
              height: `${Math.max(1.5, ((bucket.value ?? 0) / max) * 100)}%`,
            },
          ]} />
        ))}
      </View>
      <View style={styles.axis}>
        <Text style={[styles.note, { color: C.textMuted }]}>{buckets[0]?.label}</Text>
        {buckets.length > 1 ? <Text style={[styles.note, { color: C.textMuted }]}>{buckets.at(-1)?.label}</Text> : null}
      </View>
    </View>
  );
}

export default function AnalyticsScreen() {
  const C = useColors();
  const router = useRouter();
  const { height, fontScale } = useWindowDimensions();
  const [panel, setPanel] = useState<(typeof PANELS)[number]>('Run');
  const [selection, setSelection] = useState<AnalyticsSelection>(ANALYTICS_PRESETS[1]);
  const [rangePickerOpen, setRangePickerOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState<CustomAnalyticsDates | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []));
  const today = todayDateOnly(new Date(now));
  const units = useSettingsStore(state => state.units);
  const activities = useActivityStore(state => state.activities);
  const hydrationStatus = useActivityStore(state => state.hydrationStatus);
  const checkIns = useReadinessStore(state => state.history);

  const range = useMemo(() => resolveAnalyticsRange(selection, today), [selection, today]);
  const { run, strength, recovery } = useMemo(() => summarizeAnalytics(activities, checkIns, range, now),
    [activities, checkIns, range, now]);
  const runningLoad = useMemo(() => calculateActivityLoadTrend(
    activities.filter(activity => activity.activityType === 'running'),
    'running',
    range.end === today ? now : dateOnlyToLocalTimestamp(addDaysToDateOnly(range.end, 1), 0) - 1,
  ), [activities, now, range.end, today]);

  const metersPerUnit = units === 'imperial' ? 1609.344 : 1000;
  const distanceUnit = units === 'imperial' ? 'mi' : 'km';
  const formatDistance = (meters: number) => `${(meters / metersPerUnit).toFixed(1)} ${distanceUnit}`;
  const coverage = (buckets: AnalyticsBucket[]) => {
    const logged = buckets.filter(bucket => bucket.count > 0).length;
    const unit = buckets.length === 1 ? range.unit.slice(0, -1) : range.unit;
    return `${logged} of ${buckets.length} ${unit} logged`;
  };

  function applyRange(next: AnalyticsSelection) {
    setSelection(next);
    setRangePickerOpen(false);
    setCustomDraft(null);
    playNavigationHaptic();
  }

  async function retryHistory() {
    if (retrying) return;
    setRetrying(true);
    try {
      await useActivityStore.persist.rehydrate();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: C.bg }]}>
      <ScreenHeader title="Analytics" onBack={() => router.canGoBack() ? router.back() : router.navigate('/(tabs)/more')} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Button label={range.label} accessibilityLabel={`Date range, ${range.label}`}
          variant="secondary" size="sm" icon="calendar-outline" trailingIcon="chevron-down"
          expanded={rangePickerOpen} onPress={() => setRangePickerOpen(true)} style={styles.range} />

        {customDraft ? (
          <View style={[styles.custom, { borderColor: C.border, backgroundColor: C.card }]}>
            <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Custom dates</Text>
            <StrideDateField label="Start date" value={customDraft.start} maxDate={customDraft.end}
              onChange={start => setCustomDraft({ ...customDraft, start })} />
            <StrideDateField label="End date" value={customDraft.end} minDate={customDraft.start} maxDate={today}
              onChange={end => setCustomDraft({ ...customDraft, end })} />
            <View style={styles.customActions}>
              <Button label="Cancel" variant="secondary" onPress={() => setCustomDraft(null)} style={styles.flex} />
              <Button label="Apply dates" disabled={!validAnalyticsDates(customDraft, today)}
                onPress={() => applyRange(customDraft)} style={styles.flex} />
            </View>
          </View>
        ) : null}

        <View style={[styles.tabs, { borderColor: C.border, backgroundColor: C.card }]}>
          {PANELS.map(name => {
            const selected = name === panel;
            return (
              <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected }}
                style={({ pressed }) => [styles.tab, selected && { backgroundColor: C.primaryDim }, { opacity: pressed ? 0.7 : 1 }]}
                onPress={() => { if (!selected) { setPanel(name); playNavigationHaptic(); } }}>
                <Text style={[styles.tabLabel, { color: selected ? C.primary : C.textMuted }]}>{name}</Text>
              </Pressable>
            );
          })}
        </View>

        <Animated.View entering={reveal} key={`${panel}-${range.start}-${range.end}`} style={styles.panel}>
          {panel !== 'Recovery' && hydrationStatus !== 'ready' ? (
            <View style={styles.empty}>
              {hydrationStatus === 'error' && !retrying ? (
                <>
                  <Text accessibilityRole="alert" style={[styles.title, { color: C.text }]}>Couldn’t load workouts</Text>
                  <Button label="Try again" variant="secondary" onPress={() => void retryHistory()} />
                </>
              ) : <ActivityIndicator color={C.primary} accessibilityLabel="Loading workout history" />}
            </View>
          ) : panel === 'Run' ? (
            <>
              <Text accessibilityRole="header" style={[styles.value, { color: C.text }]}>
                {run.count === 0 ? 'No runs logged' : run.distance > 0 ? formatDistance(run.distance) : 'No distance logged'}
              </Text>
              {run.distance > 0 ? <TrendChart buckets={run.buckets} describeValue={formatDistance} /> : null}
              <Text style={[styles.note, { color: C.textMuted }]}>{plural(run.count, 'run')} · {coverage(run.buckets)}</Text>
              {run.count > 0 ? (
                <InsightDisclosure title="Running details">
                  <Text style={[styles.body, { color: C.textMuted }]}>
                    {run.averageSecondsPerMeter == null
                      ? 'Average pace needs a run with both time and distance.'
                      : `Average pace · ${formatPaceSec(run.averageSecondsPerMeter * metersPerUnit)} /${distanceUnit} across ${plural(run.timedRuns, 'run')} with time and distance.`}
                  </Text>
                  {runningLoad.chronic > 0 ? (
                    <Text style={[styles.body, { color: C.textMuted }]}>
                      {Math.round(runningLoad.ratio * 100)}% of baseline running load · 7-day daily average compared with the 42-day daily average as of {describeAnalyticsDates({ start: range.end, end: range.end })}.
                    </Text>
                  ) : null}
                </InsightDisclosure>
              ) : null}
            </>
          ) : panel === 'Strength' ? (
            <>
              <Text accessibilityRole="header" style={[styles.value, { color: C.text }]}>
                {strength.count > 0 ? plural(strength.count, 'session') : 'No sessions logged'}
              </Text>
              {strength.count > 0 ? <TrendChart buckets={strength.buckets} describeValue={value => plural(value, 'session')} /> : null}
              <Text style={[styles.note, { color: C.textMuted }]}>{coverage(strength.buckets)}</Text>
            </>
          ) : recovery.average == null ? (
            <View style={[styles.empty, styles.custom, { borderColor: C.border, backgroundColor: C.card }]}>
              <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>No check-ins in this range</Text>
              <Button label="Open check-in" variant="secondary"
                onPress={() => router.navigate({ pathname: '/(tabs)/dashboard', params: { checkIn: '1' } })} />
            </View>
          ) : (
            <>
              <Text accessibilityRole="header" style={[styles.value, { color: C.text }]}>{recovery.average}/100</Text>
              <Text style={[styles.note, { color: C.textMuted }]}>Average check-in score</Text>
              <TrendChart buckets={recovery.buckets} fixedScale={100}
                describeValue={value => `${Math.round(value)} out of 100 average readiness`} />
              <Text style={[styles.note, { color: C.textMuted }]}>{plural(recovery.count, 'check-in')} · {coverage(recovery.buckets)}</Text>
            </>
          )}
        </Animated.View>
      </ScrollView>

      <Host matchContents>
        <BottomSheet isPresented={rangePickerOpen} onDismiss={() => setRangePickerOpen(false)}
          containerColor={C.card} snapPoints={[{ height: Math.min(height * 0.85, 440 + Math.max(0, fontScale - 1) * 160) }]}
          contentPadding={{ top: 18, left: 20, right: 20, bottom: 20 }}>
          <RNHostView>
            <ScrollView contentContainerStyle={styles.sheet}>
              <View style={styles.sheetHeader}>
                <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>Date range</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close date range" style={styles.close}
                  onPress={() => setRangePickerOpen(false)}>
                  <Ionicons name="close" size={23} color={C.text} />
                </Pressable>
              </View>
              {ANALYTICS_PRESETS.map(preset => {
                const selected = 'label' in selection && selection.label === preset.label;
                return (
                  <Pressable key={preset.label} onPress={() => applyRange(preset)} accessibilityRole="button"
                    accessibilityState={{ selected }} style={[styles.option, { borderColor: C.border }]}>
                    <Text style={[styles.body, styles.flex, { color: C.text }]}>{preset.label}</Text>
                    {selected ? <Ionicons name="checkmark" size={20} color={C.primary} /> : null}
                  </Pressable>
                );
              })}
              <Pressable accessibilityRole="button" accessibilityState={{ selected: 'start' in selection }}
                style={[styles.option, { borderColor: C.border }]} onPress={() => {
                  setCustomDraft(customDraft ?? { start: range.start, end: range.end });
                  setRangePickerOpen(false);
                }}>
                <Text style={[styles.body, styles.flex, { color: C.text }]}>Custom dates</Text>
                <Ionicons name="chevron-forward" size={18} color={C.textMuted} />
              </Pressable>
            </ScrollView>
          </RNHostView>
        </BottomSheet>
      </Host>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: LAYOUT.screenPadBottom, gap: 14 },
  range: { alignSelf: 'flex-start' },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 13, borderWidth: 1 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 9, paddingVertical: 4 },
  tabLabel: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  panel: { paddingVertical: 8, gap: 12 },
  value: { fontSize: 37, fontWeight: '800', fontVariant: ['tabular-nums'] },
  note: { fontSize: 13, lineHeight: 19 },
  body: { fontSize: 15, lineHeight: 22 },
  chart: { gap: 6, marginTop: 4 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 110, borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { flex: 1, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between' },
  custom: { borderWidth: 1, borderRadius: 13, padding: 14, gap: 12 },
  customActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 19, fontWeight: '800', flexShrink: 1 },
  flex: { flex: 1 },
  empty: { gap: 12 },
  sheet: { paddingBottom: 12 },
  sheetHeader: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  option: { minHeight: 48, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
