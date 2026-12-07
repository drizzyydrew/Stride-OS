import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { spacing, useColors } from '../../theme';
import type { CoachingOutput } from '../../types/coaching';
import Card from '../ui/Card';
import CoachInsightCard from './CoachInsightCard';
import InsightDisclosure from './InsightDisclosure';
import RaceReadinessCard from './RaceReadinessCard';
import WeeklyCoachCard from './WeeklyCoachCard';

type Props = {
  coaching: CoachingOutput;
  targetRaceName: string | null;
  historyWeekCount: number;
  historyStatus: 'loading' | 'ready' | 'error';
};

export default function CoachInsightsCard({ coaching, targetRaceName, historyWeekCount, historyStatus }: Props) {
  const C = useColors();

  if (historyStatus !== 'ready') {
    return (
      <Card style={styles.status}>
        <Text accessibilityRole="header" style={[styles.heading, { color: C.text }]}>Training insights</Text>
        <View style={styles.loading}>
          {historyStatus === 'loading' && <ActivityIndicator size="small" color={C.textMuted} />}
          <Text accessibilityLiveRegion="polite" style={[styles.body, { color: C.textMuted, flex: 1 }]}>
            {historyStatus === 'error' ? 'Workout history is unavailable. Reopen StrideOS to try again.' : 'Reading workout history…'}
          </Text>
        </View>
      </Card>
    );
  }

  const priority = coaching.todayInsights[0] ?? coaching.allInsights[0];
  const otherInsights = coaching.allInsights.filter(insight => insight.id !== priority?.id);
  const progress = coaching.raceReadiness.planProgress;
  const weeklyDetail = progress?.planned
    ? `${progress.completed} of ${progress.planned} planned sessions complete`
    : null;
  const showWeeklySummary = Boolean(progress?.due);

  return (
    <View style={styles.content}>
      {targetRaceName !== null && (
        <RaceReadinessCard readiness={coaching.raceReadiness} raceName={targetRaceName} historyWeekCount={historyWeekCount} />
      )}
      <View style={styles.focus}>
        <Text accessibilityRole="header" style={[styles.heading, { color: C.text }]}>Training focus</Text>
        {priority ? (
          <>
            <Text style={[styles.focusTitle, { color: C.text }]}>{priority.title}</Text>
            <Text style={[styles.body, { color: C.textMuted }]}>{priority.action}</Text>
            <InsightDisclosure title="Why this matters">
              <View style={styles.explanation}>
                <Text style={[styles.body, { color: C.textMuted }]}>{priority.body}</Text>
                <Text style={[styles.body, { color: C.textMuted }]}>{priority.why}</Text>
              </View>
            </InsightDisclosure>
          </>
        ) : (
          <Text style={[styles.body, { color: C.textMuted }]}>
            {historyWeekCount > 0 ? 'There’s no coaching recommendation for today.' : 'Log a workout or check in to build your training insights.'}
          </Text>
        )}
      </View>
      {showWeeklySummary && (
        <InsightDisclosure title="Weekly review" detail={weeklyDetail ?? undefined}>
          <WeeklyCoachCard summary={coaching.weeklySummary} />
        </InsightDisclosure>
      )}
      {!showWeeklySummary && weeklyDetail && (
        <Text style={[styles.body, { color: C.textMuted }]}>{weeklyDetail} this week.</Text>
      )}
      {otherInsights.length > 0 && (
        <InsightDisclosure title="More coach insights">
          {otherInsights.map(insight => <CoachInsightCard key={insight.id} insight={insight} />)}
        </InsightDisclosure>
      )}
      {targetRaceName === null && (
        <Text style={[styles.body, { color: C.textMuted }]}>Set a target race to see a race-readiness estimate.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  focus: { gap: spacing.sm, paddingTop: spacing.sm },
  heading: { fontSize: 24, fontFamily: 'CormorantGaramond_700Bold' },
  focusTitle: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20 },
  explanation: { gap: spacing.sm },
  status: { gap: spacing.sm },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
