import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useColors } from '../../theme/useColors';
import { useSettingsStore } from '../../store/settingsStore';
import { useActivityStore } from '../../store/activityStore';
import { useWeekPlan } from '../../hooks/useWeekPlan';
import { useScheduledSessions } from '../../hooks/useScheduledSessions';
import type { Activity } from '../../types/activity';
import type { ActivitySummaryMetric } from '../../utils/activitySummary';
import { earnedTrainingPoints, trainingDay } from '../../utils/trainingRewards';
import { scheduledWeekProgress } from '../../utils/calendarPresentation';
import Button from '../ui/Button';

const reveal = FadeInDown.duration(220).reduceMotion(ReduceMotion.System);

export default function WorkoutReceipt({ activity, metrics, title, edited, onDone, onView }: {
  activity: Activity;
  metrics: ActivitySummaryMetric[];
  title: string;
  edited: boolean;
  onDone: () => void;
  onView: () => void;
}) {
  const C = useColors();
  const activities = useActivityStore(s => s.activities);
  const weekPlan = useWeekPlan();
  const { weekSessions } = useScheduledSessions(weekPlan);
  const start = weekPlan.weekStartDate.getTime();
  const today = trainingDay().date;
  const weekly = useMemo(() => {
    const progress = scheduledWeekProgress(weekSessions, today);
    if (progress.planned) return `${progress.completed} of ${progress.planned} planned sessions complete this week`;
    const done = activities.filter(item => item.status === 'completed' && item.startTime >= start && trainingDay(item.startTime).date <= today).length;
    return done + (done === 1 ? ' workout logged this week' : ' workouts logged this week');
  }, [activities, start, today, weekSessions]);

  useEffect(() => {
    if (!edited && useSettingsStore.getState().workoutHapticsEnabled) void notificationAsync(NotificationFeedbackType.Success).catch(() => undefined);
  }, [activity.id, edited]);

  const reward = activity.trainingReward ? earnedTrainingPoints(activity.trainingReward) : 0;
  const needsLoadReview = activity.trainingReward?.reason === 'spike';
  const orderedMetrics = activity.activityType === 'strength'
    ? [...metrics.filter(item => item.label === 'Sets'), ...metrics.filter(item => item.label !== 'Sets')]
    : metrics;
  return (
    <Animated.View entering={reveal} style={[styles.receipt, { borderColor: C.positive, backgroundColor: C.card }]}>
      <View style={styles.header}>
        <View style={[styles.stamp, { backgroundColor: C.positiveDim }]}>
          <Ionicons name="checkmark" size={20} color={C.positive} accessible={false} />
        </View>
        <View style={styles.title}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.heading, { color: C.text }]}>
            {edited ? 'Changes saved' : 'Workout saved'}
          </Text>
          <Text style={[styles.note, { color: C.textMuted }]}>{title}</Text>
        </View>
      </View>
      <View style={[styles.metrics, { borderColor: C.separator }]}>
        {orderedMetrics.slice(0, 3).map(item => (
          <View key={item.label} style={styles.metric}>
            <Text style={[styles.number, { color: C.text }]}>{item.value}</Text>
            <Text style={[styles.note, { color: C.textMuted }]}>{item.label}</Text>
          </View>
        ))}
      </View>
      <Text style={[styles.weekly, { color: C.text }]}>{weekly}</Text>
      {!edited && reward > 0 && <Text style={[styles.note, { color: C.textMuted }]}>+{reward} training points</Text>}
      {!edited && activity.trainingReward?.reason === 'too_short' && (
        <Text style={[styles.note, { color: C.textMuted }]}>Saved to History. Training points start at five active minutes.</Text>
      )}
      {needsLoadReview && <Text style={[styles.note, { color: C.textMuted }]}>
        This was a bigger effort than your recent sessions. Review your next workout.
      </Text>}
      <Button label="Done" onPress={onDone} />
      <Button label="View workout" variant="secondary" onPress={onView} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  receipt: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stamp: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
  heading: { fontFamily: 'CormorantGaramond_700Bold', fontSize: 30 },
  note: { fontSize: 14, lineHeight: 20 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  metric: { flexGrow: 1, minWidth: 70 },
  number: { fontSize: 19, fontWeight: '700', fontVariant: ['tabular-nums'] },
  weekly: { fontSize: 16, fontWeight: '600' },
});
