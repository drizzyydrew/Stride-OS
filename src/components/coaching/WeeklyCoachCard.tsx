import { StyleSheet, Text, View } from 'react-native';

import Card from '../ui/Card';
import { spacing, useColors, type Palette } from '../../theme';
import { FontSize, FontWeight, Radius } from '../../theme/tokens';
import type { WeeklyCoachSummary } from '../../types/coaching';

type Props = {
  summary: WeeklyCoachSummary;
};

export default function WeeklyCoachCard({ summary }: Props) {
  const C = useColors();
  const styles = makeStyles(C);
  const gradeColor = summary.grade === 'A' ? C.positive : summary.grade === 'B' ? C.primary
    : summary.grade === 'C' ? C.warning : C.critical;
  const gradeBg = summary.grade === 'A' ? C.positiveDim : summary.grade === 'B' ? C.primaryDim
    : summary.grade === 'C' ? C.warningDim : C.criticalDim;

  return (
    <Card style={{ marginBottom: 0 }}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={styles.cardTitle}>WEEKLY SUMMARY</Text>
          <Text style={styles.headline}>{summary.headline}</Text>
        </View>
        <View style={[styles.gradeBadge, { backgroundColor: gradeBg }]}>
          <Text accessibilityLabel={`Weekly grade ${summary.grade}`} style={styles.gradeText}>{summary.grade}</Text>
        </View>
      </View>

      {/* Observations */}
      <View style={styles.obsSection}>
        <Text style={styles.sectionLabel}>THIS WEEK</Text>
        {summary.observations.map((obs, i) => (
          <View key={i} style={styles.obsRow}>
            <View style={[styles.dot, { backgroundColor: gradeColor }]} />
            <Text style={styles.obsText}>{obs}</Text>
          </View>
        ))}
      </View>

      {/* Next week focus */}
      <View style={[styles.focusBanner, { borderColor: gradeColor + '33' }]}>
        <Text style={styles.sectionLabel}>NEXT WEEK PRIORITY</Text>
        <Text style={styles.focusText}>{summary.nextWeekFocus}</Text>
      </View>
    </Card>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

function makeStyles(C: Palette) {
  return StyleSheet.create({
    headerRow: {
      flexDirection:  'row',
      justifyContent: 'space-between',
      alignItems:     'flex-start',
      marginBottom:   spacing.lg,
      gap:            spacing.md,
    },
    headerLeft: {
      flex: 1,
      gap:  spacing.xs,
    },
    cardTitle: {
      color:         C.textMuted,
      fontSize:      11,
      fontWeight:    FontWeight.medium,
      letterSpacing: 0.6,
    },
    headline: {
      color:      C.text,
      fontSize:   FontSize.base,
      fontWeight: FontWeight.bold,
      lineHeight: 20,
    },
    gradeBadge: {
      minWidth:      44,
      minHeight:     44,
      padding:       spacing.xs,
      borderRadius:  Radius.sm,
      alignItems:    'center',
      justifyContent:'center',
      flexShrink:    0,
    },
    gradeText: {
      color:      C.text,
      fontSize:   28,
      fontWeight: FontWeight.black,
      lineHeight: 34,
    },

    // Observations
    obsSection: {
      marginBottom: spacing.lg,
    },
    sectionLabel: {
      color:         C.textMuted,
      fontSize:      10,
      fontWeight:    FontWeight.black,
      letterSpacing: 0.7,
      marginBottom:  spacing.sm,
    },
    obsRow: {
      flexDirection: 'row',
      alignItems:    'flex-start',
      gap:           spacing.sm,
      marginBottom:  spacing.xs,
    },
    dot: {
      width:        5,
      height:       5,
      borderRadius: 3,
      marginTop:    7,
      flexShrink:   0,
    },
    obsText: {
      flex:       1,
      color:      C.textDim,
      fontSize:   FontSize.sm,
      lineHeight: 19,
    },

    // Next week focus
    focusBanner: {
      borderWidth:  1,
      borderRadius: Radius.sm,
      padding:      spacing.md,
    },
    focusText: {
      color:      C.text,
      fontSize:   FontSize.sm,
      lineHeight: 19,
      fontWeight: FontWeight.medium,
    },
  });
}
