import type { ComponentProps, PropsWithChildren } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Button from '../ui/Button';
import { useColors } from '../../theme/useColors';
import { radiusTokens, spacingTokens, typographyTokens } from '../../theme/tokens';
import { displayLabel } from '../../utils/displayLabels';
import type { ScheduledSession } from '../../utils/scheduledSessions';
import { scheduledWorkoutStatus, scheduledWorkoutSummary } from '../../utils/todayTraining';

type IconName = ComponentProps<typeof Ionicons>['name'];

export function trainingIcon(type: ScheduledSession['activityType']): IconName {
  if (type === 'strength') return 'barbell-outline';
  if (type === 'cycling') return 'bicycle-outline';
  if (type === 'mobility') return 'body-outline';
  if (type === 'run' || type === 'run_walk' || type === 'walk' || type === 'hiking') return 'footsteps-outline';
  return 'fitness-outline';
}

export function TrainingBrief({
  label, title, meta, note, icon, children,
}: PropsWithChildren<{ label: string; title: string; meta?: string; note?: string; icon: IconName }>) {
  const C = useColors();
  return (
    <View style={[styles.brief, { backgroundColor: C.card, borderColor: C.border }]}>
      <View style={[styles.briefHeader, { borderBottomColor: C.separator }]}>
        <Text style={[styles.label, { color: C.textMuted }]}>{label}</Text>
        <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={[styles.icon, { backgroundColor: C.primaryDim }]}>
          <Ionicons name={icon} color={C.textSecondary} size={19} />
        </View>
      </View>
      <View style={styles.briefCopy}>
        <Text accessibilityRole="header" style={[styles.title, { color: C.text }]}>{title}</Text>
        {meta ? <Text style={[styles.meta, { color: C.textMuted }]}>{meta}</Text> : null}
        {note ? <Text style={[styles.note, { color: C.warning, backgroundColor: C.warningDim }]}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export function TrainingBriefAction({
  label, onPress, icon = 'arrow-forward',
}: { label: string; onPress: () => void; icon?: IconName }) {
  return <Button label={label} onPress={onPress} trailingIcon={icon} />;
}

export function TrainingBriefLink({ label, onPress }: { label: string; onPress: () => void }) {
  const C = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Text style={[styles.linkText, { color: C.text }]}>{label}</Text>
      <Ionicons name="chevron-forward" size={15} color={C.textMuted} accessible={false} />
    </Pressable>
  );
}

export function TodaySessionRow({ session, onPress }: { session: ScheduledSession; onPress: () => void }) {
  const C = useColors();
  const summary = session.completedActivityId ? '' : scheduledWorkoutSummary(session);
  const status = scheduledWorkoutStatus(session);
  const hasSavedWorkout = session.completedActivityId && status !== 'Skipped';
  const type = displayLabel(session.activityType);
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      accessibilityLabel={[`${session.title}, ${status}`, type, summary].filter(Boolean).join(', ')}
      style={({ pressed }) => [
        styles.sessionRow, { borderBottomColor: C.separator, backgroundColor: pressed ? C.card : undefined },
      ]}>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[styles.icon, { backgroundColor: hasSavedWorkout ? C.positiveDim : C.card }]}>
        <Ionicons name={hasSavedWorkout ? 'checkmark' : trainingIcon(session.activityType)}
          color={C.textSecondary} size={18} />
      </View>
      <View style={styles.rowCopy}>
        <Text style={[styles.rowTitle, { color: C.text }]}>{session.title}</Text>
        <Text style={[styles.rowMeta, { color: C.textMuted }]}>{[type, status, summary].filter(Boolean).join(' · ')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={C.textMuted} accessible={false} />
    </Pressable>
  );
}

const S = spacingTokens;
const T = typographyTokens;
const styles = StyleSheet.create({
  brief: {
    borderRadius: radiusTokens.xl, borderWidth: 1, padding: S.space5, gap: S.space4,
  },
  briefHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: S.space3,
    paddingBottom: S.space3, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: {
    flexShrink: 1, fontSize: T.sizes.caption, fontWeight: T.weights.bold, letterSpacing: 0.7, textTransform: 'uppercase',
  },
  icon: { width: 36, height: 36, borderRadius: radiusTokens.md, alignItems: 'center', justifyContent: 'center' },
  briefCopy: { gap: S.space2 },
  title: { fontFamily: 'CormorantGaramond_700Bold', fontSize: 36 },
  meta: { fontFamily: 'DMSans_400Regular', fontSize: T.sizes.cardTitle, fontVariant: T.variants.tabular },
  note: { fontSize: T.sizes.helper, borderRadius: radiusTokens.md, padding: S.space3, marginTop: S.space1 },
  link: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    gap: S.space2, paddingVertical: S.space2,
  },
  linkText: { flexShrink: 1, fontSize: T.sizes.helper, fontWeight: T.weights.bold },
  sessionRow: {
    flexDirection: 'row', gap: S.space3, alignItems: 'center', minHeight: 60,
    borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: S.space3,
  },
  rowCopy: { flex: 1, gap: S.space1 },
  rowTitle: { fontSize: T.sizes.cardTitle, fontWeight: T.weights.bold },
  rowMeta: { fontSize: T.sizes.caption, fontVariant: T.variants.tabular },
});
