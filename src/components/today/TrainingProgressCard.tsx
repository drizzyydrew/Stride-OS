import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '../../theme/useColors';
import ProgressBar from '../ui/ProgressBar';
import DisclosureBody from '../ui/DisclosureBody';

type Props = {
  completed: number;
  assigned: number;
  daysToGoal: number | null;
  goalWeeks: { logged: number; planned: number } | null;
  guidance?: string;
  buildingBaseline: boolean;
  higherLoad: boolean;
  restAction?: () => void;
  restCompleted: boolean;
  workoutsThisWeek: number;
  recap: { runs: number; lifts: number; rest: number };
};

export default function TrainingProgressCard({
  completed, assigned, daysToGoal, goalWeeks, guidance, buildingBaseline, higherLoad,
  restAction, restCompleted, workoutsThisWeek, recap,
}: Props) {
  const C = useColors();
  const [expanded, setExpanded] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const goalLabel = daysToGoal == null ? '' : daysToGoal === 0 ? 'Goal day' :
    daysToGoal + (daysToGoal === 1 ? ' day to goal' : ' days to goal');
  const sessionLabel = assigned ? completed + ' of ' + assigned + ' sessions' :
    workoutsThisWeek + (workoutsThisWeek === 1 ? ' workout logged' : ' workouts logged');

  return (
    <View style={[styles.section, { borderColor: C.border }]}>
      <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>This week</Text>
      <Text style={[styles.summary, { color: C.text }]}>{[sessionLabel, goalLabel].filter(Boolean).join(' · ')}</Text>
      {assigned > 0 && <ProgressBar animated label="This week’s plan" valueText={sessionLabel}
        progress={completed / assigned} color={C.accentPrimary} trackColor={C.border} />}
      <Text style={[styles.detail, { color: C.textMuted }]}>
        {guidance ?? 'Check in to see today’s training guidance.'}
      </Text>
      {buildingBaseline && <Text style={[styles.detail, { color: C.textMuted }]}>Building your baseline</Text>}
      {higherLoad && <Text style={[styles.detail, { color: C.textMuted }]}>
        Recent effort was higher than usual. Review your next workout.
      </Text>}
      {goalWeeks && <>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.button}>
          <Text style={[styles.summary, { color: C.primary }]}>Goal progress</Text>
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={C.primary} accessible={false} />
        </Pressable>
        <DisclosureBody open={expanded} style={styles.details}>
          <Text style={[styles.detail, { color: C.text }]}>{goalWeeks.logged} of {goalWeeks.planned} goal weeks logged</Text>
          <ProgressBar animated label="Goal-block training weeks" valueText={goalWeeks.logged + ' of ' + goalWeeks.planned + ' weeks logged'}
            progress={goalWeeks.logged / goalWeeks.planned} color={C.accentPrimary} trackColor={C.border} />
          <Text style={[styles.detail, { color: C.textMuted }]}>A week counts when you log a planned session.</Text>
        </DisclosureBody>
      </>}
      {recap.runs + recap.lifts + recap.rest > 0 && <>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: recapOpen }}
          onPress={() => setRecapOpen(open => !open)} style={styles.button}>
          <Text style={[styles.summary, { color: C.primary }]}>Week in review</Text>
          <Ionicons name={recapOpen ? 'chevron-up' : 'chevron-down'} size={16} color={C.primary} accessible={false} />
        </Pressable>
        <DisclosureBody open={recapOpen}>
          <Text style={[styles.detail, { color: C.text }]}>
            {recap.runs} {recap.runs === 1 ? 'run' : 'runs'} · {recap.lifts} {recap.lifts === 1 ? 'lift' : 'lifts'} · {recap.rest} {recap.rest === 1 ? 'rest day logged' : 'rest days logged'}
          </Text>
        </DisclosureBody>
      </>}
      {restCompleted ? (
        <Text style={[styles.detail, { color: C.positive }]}>Rest day completed</Text>
      ) : restAction && (
        <Pressable accessibilityRole="button" onPress={restAction}
          style={({ pressed }) => [styles.button, styles.restButton, { borderColor: C.border, backgroundColor: pressed ? C.card : undefined }]}>
          <Ionicons name="checkmark-circle-outline" size={18} color={C.primary} accessible={false} />
          <Text style={[styles.summary, { color: C.text }]}>Mark rest day complete</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, gap: 10 },
  title: { fontSize: 20, fontWeight: '700' },
  summary: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  detail: { fontSize: 14, lineHeight: 20, fontVariant: ['tabular-nums'] },
  details: { gap: 8 },
  button: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  restButton: { borderWidth: 1, borderRadius: 12, minHeight: 52, justifyContent: 'center', paddingHorizontal: 14 },
});
