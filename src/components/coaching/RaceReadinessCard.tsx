import { StyleSheet, Text, View } from 'react-native';

import { spacing, useColors } from '../../theme';
import type { RaceReadinessSummary, RaceReadinessDimensions } from '../../types/coaching';
import Card from '../ui/Card';
import InsightDisclosure from './InsightDisclosure';

type Props = {
  readiness: RaceReadinessSummary;
  raceName: string;
  historyWeekCount: number;
};

const LABEL: Record<RaceReadinessSummary['label'], string> = {
  race_ready: 'Race ready',
  on_track: 'On track',
  needs_work: 'Needs work',
  not_ready: 'Not ready',
};

const DIMENSIONS: [keyof RaceReadinessDimensions, string][] = [
  ['aerobicBase', 'Aerobic base'],
  ['speedWork', 'Speed work'],
  ['recovery', 'Recovery'],
  ['consistency', 'Consistency'],
  ['peaking', 'Phase alignment'],
];

export default function RaceReadinessCard({ readiness, raceName, historyWeekCount }: Props) {
  const C = useColors();
  const hasEstimate = historyWeekCount > 0;
  const progress = readiness.planProgress;
  const completionDescription = progress?.due
    ? `${progress.completed} of ${progress.due} due sessions complete this week.`
    : progress?.planned ? 'No planned sessions due yet this week.'
      : progress ? 'No scheduled sessions this week.' : undefined;

  return (
    <Card style={styles.card}>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={[styles.heading, { color: C.text }]}>Race readiness</Text>
        <Text style={[styles.meta, { color: C.textMuted }]}>{raceName}</Text>
      </View>
      {hasEstimate ? (
        <>
          <View style={styles.result}>
            <Text accessibilityLabel={`${readiness.overallScore} out of 100`} style={[styles.score, { color: C.text }]}>
              {readiness.overallScore}<Text style={[styles.unit, { color: C.textMuted }]}> / 100</Text>
            </Text>
            <Text style={[styles.label, { color: C.text }]}>
              {historyWeekCount === 1 ? 'Early estimate' : LABEL[readiness.label]}
            </Text>
          </View>
          <Text style={[styles.meta, { color: C.textMuted }]}>
            {historyWeekCount === 1
              ? `Limited running history · ${readiness.confidence}% confidence`
              : `${readiness.confidence}% confidence`}
          </Text>
          <View style={styles.disclosure}>
            <InsightDisclosure title="What goes into this estimate">
              <Text style={[styles.body, { color: C.textMuted }]}>{readiness.summary}</Text>
              {DIMENSIONS.map(([key, label]) => {
                const value = readiness.dimensions[key];
                return (
                  <View key={key} style={[styles.dimension, { borderTopColor: C.separator }]}>
                    <View style={styles.dimensionRow}>
                      <Text style={[styles.dimensionName, { color: C.text }]}>{label}</Text>
                      <Text style={[styles.meta, { color: C.textMuted }]}>{value === null ? 'Unavailable' : `${value} / 100`}</Text>
                    </View>
                    {key === 'consistency' && completionDescription && (
                      <Text style={[styles.meta, { color: C.textMuted }]}>{completionDescription}</Text>
                    )}
                  </View>
                );
              })}
              {readiness.keyInsights.length > 0 && (
                <View style={styles.observations}>
                  <Text accessibilityRole="header" style={[styles.label, { color: C.text }]}>Coach observations</Text>
                  {readiness.keyInsights.map((insight, index) => (
                    <Text key={index} style={[styles.body, { color: C.textMuted }]}>{insight}</Text>
                  ))}
                </View>
              )}
            </InsightDisclosure>
          </View>
        </>
      ) : (
        <View style={styles.result}>
          <Text style={[styles.label, { color: C.text }]}>Building your estimate</Text>
          <Text style={[styles.body, { color: C.textMuted }]}>Log a run to start building a readiness estimate for this race.</Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 0 },
  intro: { gap: spacing.xs },
  heading: { fontSize: 24, fontFamily: 'CormorantGaramond_700Bold' },
  label: { fontSize: 16, fontWeight: '700' },
  meta: { fontSize: 13 },
  body: { fontSize: 14, lineHeight: 20 },
  result: { paddingTop: spacing.md, gap: spacing.xs },
  score: { fontSize: 48, fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 16, fontWeight: '600' },
  disclosure: { marginTop: spacing.lg, marginBottom: -spacing.sm },
  dimension: { paddingVertical: spacing.sm, gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth },
  dimensionRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xs },
  dimensionName: { fontSize: 14, fontWeight: '600' },
  observations: { marginTop: spacing.md, gap: spacing.sm },
});
