import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import InsightDisclosure from '../../../src/components/coaching/InsightDisclosure';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import ProAccessNotice from '../../../src/components/subscription/ProAccessNotice';
import { LAYOUT } from '../../../src/constants/layout';
import { useForecastOverview } from '../../../src/hooks/useForecastOverview';
import { usePlanTimeline } from '../../../src/hooks/usePlanTimeline';
import { useProAccess } from '../../../src/hooks/useProAccess';
import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { useColors } from '../../../src/theme/useColors';
import type { ForecastReport } from '../../../src/utils/forecastPresentation';

function ForecastReportChart({ chart }: { chart: NonNullable<ForecastReport['chart']> }) {
  const C = useColors();

  if (chart.kind === 'window') {
    return (
      <View style={styles.chart} accessible accessibilityLabel={`Estimated window on the timeline from today, ${chart.today}, to the race, ${chart.goal}`}>
        <View style={[styles.track, { backgroundColor: C.border }]}>
          <View style={[styles.window, {
            left: `${chart.start * 100}%`,
            right: `${(1 - chart.end) * 100}%`,
            backgroundColor: C.primary,
          }]} />
        </View>
        <View style={styles.axis}>
          <Text style={[styles.caption, { color: C.textMuted }]}>Today · {chart.today}</Text>
          <Text style={[styles.caption, styles.alignRight, { color: C.textMuted }]}>Race · {chart.goal}</Text>
        </View>
      </View>
    );
  }

  if (chart.kind === 'score') {
    return (
      <View style={styles.chart} accessible accessibilityLabel={`Readiness estimate ${chart.value} out of 100`}>
        <View style={[styles.track, { backgroundColor: C.border }]}>
          <View style={[styles.fill, { width: `${chart.value}%`, backgroundColor: C.primary }]} />
        </View>
        <View style={styles.axis}>
          <Text style={[styles.caption, { color: C.textMuted }]}>0</Text>
          <Text style={[styles.caption, { color: C.textMuted }]}>100</Text>
        </View>
      </View>
    );
  }

  const max = Math.max(chart.recent, chart.baseline);
  return (
    <View style={styles.chart} accessible accessibilityLabel={`Average daily load. Past 7 days ${chart.recent}. 42-day baseline ${chart.baseline}.`}>
      {([
        { label: 'Past 7 days', value: chart.recent, color: C.primary },
        { label: '42-day baseline', value: chart.baseline, color: C.positive },
      ]).map(bar => (
        <View key={bar.label} style={styles.bar}>
          <View style={styles.axis}>
            <Text style={[styles.caption, { color: C.textMuted }]}>{bar.label}</Text>
            <Text style={[styles.caption, { color: C.text }]}>{bar.value.toFixed(1)}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: C.border }]}>
            <View style={[styles.fill, { width: `${(bar.value / max) * 100}%`, backgroundColor: bar.color }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

export default function ForecastReportScreen() {
  const C = useColors();
  const router = useRouter();
  const { metric, from } = useLocalSearchParams<{ metric?: string; from?: string }>();
  const access = useProAccess('forecasts');
  const weekPlan = useWeekPlan();
  const timeline = usePlanTimeline();
  const { reports } = useForecastOverview(weekPlan.metadata, timeline, Date.now());
  const report = access.allowed ? reports.find(item => item.key === metric) : undefined;
  const loadReport = report?.chart?.kind === 'load';

  function goBack() {
    if (from === 'today') router.navigate('/(tabs)/dashboard');
    else if (router.canDismiss()) router.dismiss();
    else router.replace({ pathname: '/(tabs)/performance', params: { view: 'forecast' } });
  }

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: C.bg }]}>
      <ScreenHeader title={report?.label ?? 'Performance Forecast'} onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content}>
        {!access.allowed ? <ProAccessNotice access={access} title="Performance forecasts" /> : null}
        {access.allowed && !report ? (
          <Text style={[styles.body, { color: C.textMuted }]}>This report is unavailable. Choose a metric from Forecast.</Text>
        ) : null}
        {report ? (
          <>
            <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
              <Text accessibilityRole="header" style={[styles.value, { color: C.text }]}>{loadReport ? report.context : report.value}</Text>
              <Text style={[styles.body, { color: C.textMuted }]}>{loadReport ? report.value : report.context}</Text>
              {report.chart ? <ForecastReportChart chart={report.chart} /> : null}
              {report.takeaway ? (
                <Text style={[styles.body, styles.takeaway, { color: C.text }]}>{report.takeaway}</Text>
              ) : null}
            </View>
            <InsightDisclosure key={report.key} title="How it’s calculated">
              <Text style={[styles.body, { color: C.textMuted }]}>{report.method}</Text>
            </InsightDisclosure>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 18, paddingBottom: LAYOUT.screenPadBottom, gap: 20 },
  card: { borderRadius: 16, padding: 18, borderWidth: 1 },
  value: { fontSize: 35, fontWeight: '800', fontVariant: ['tabular-nums'], marginBottom: 5 },
  body: { fontSize: 15, lineHeight: 21 },
  takeaway: { marginTop: 16 },
  chart: { gap: 8, marginTop: 20, marginBottom: 4 },
  bar: { gap: 7 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  window: { position: 'absolute', top: 0, bottom: 0, borderRadius: 4 },
  fill: { height: '100%', borderRadius: 4 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  caption: { flexShrink: 1, fontSize: 13, fontVariant: ['tabular-nums'] },
  alignRight: { textAlign: 'right' },
});
