import DisclosureBody from '../ui/DisclosureBody';
import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import Card from '../ui/Card';
import { spacing, useColors, type Palette } from '../../theme';
import { FontSize, FontWeight, Radius } from '../../theme/tokens';
import type { CoachInsight, InsightSeverity } from '../../types/coaching';

type Props = {
  insight: CoachInsight;
};

// ─── Visual config ────────────────────────────────────────────────────────────

const SEVERITY_LABEL: Record<InsightSeverity, string> = {
  info:     'INFO',
  positive: 'GOOD',
  caution:  'NOTE',
  warning:  'CAUTION',
  critical: 'URGENT',
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function CoachInsightCard({ insight }: Props) {
  const [expanded, setExpanded] = useState(false);

  const C = useColors();
  const styles = makeStyles(C);
  const accentColor = insight.severity === 'critical' ? C.critical : insight.severity === 'positive' ? C.positive
    : insight.severity === 'info' ? C.textDim : C.warning;
  const badgeBg = insight.severity === 'critical' ? C.criticalDim : insight.severity === 'positive' ? C.positiveDim
    : insight.severity === 'info' ? C.border : C.warningDim;

  return (
    <Card style={styles.card}>
      {/* Tap target: header row */}
      <TouchableOpacity
        onPress={() => setExpanded(e => !e)}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.header}
      >
        {/* Left accent bar */}
        <View style={[styles.accentBar, { backgroundColor: accentColor }]} />

        <View style={styles.headerContent}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={expanded ? undefined : 2}>
              {insight.title}
            </Text>
            <View style={[styles.badge, { backgroundColor: badgeBg }]}>
              <Text style={styles.badgeText}>
                {SEVERITY_LABEL[insight.severity]}
              </Text>
            </View>
          </View>

          <Text
            style={styles.body}
            numberOfLines={expanded ? undefined : 2}
          >
            {insight.body}
          </Text>

          <Text style={styles.expandHint}>
            {expanded ? '↑ less' : '↓ why this matters'}
          </Text>
        </View>
      </TouchableOpacity>

      {/* Expanded: coaching explanation */}
      {expanded && (
        <DisclosureBody open><View style={styles.expandedSection}>
          {/* Why */}
          <View style={styles.expandBlock}>
            <Text style={styles.expandLabel}>WHY THIS MATTERS</Text>
            <Text style={styles.expandBody}>{insight.why}</Text>
          </View>

          {/* Action */}
          <View style={[styles.expandBlock, styles.actionBlock, { borderColor: accentColor + '40' }]}>
            <Text style={styles.expandLabel}>YOUR NEXT ACTION</Text>
            <Text style={[styles.expandBody, styles.actionText]}>{insight.action}</Text>
          </View>
        </View></DisclosureBody>
      )}
    </Card>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

function makeStyles(C: Palette) {
  return StyleSheet.create({
    card: {
      padding: 0,
      overflow: 'hidden',
    },
    header: {
      flexDirection: 'row',
      padding:       spacing.xl,
      gap:           spacing.md,
    },
    accentBar: {
      width:        3,
      borderRadius: 2,
      alignSelf:    'stretch',
      flexShrink:   0,
    },
    headerContent: {
      flex: 1,
      gap:  spacing.xs,
    },
    titleRow: {
      flexDirection:  'row',
      justifyContent: 'space-between',
      alignItems:     'flex-start',
      gap:            spacing.sm,
    },
    title: {
      flex:       1,
      color:      C.text,
      fontSize:   FontSize.base,
      fontWeight: FontWeight.black,
      lineHeight: 20,
    },
    badge: {
      paddingHorizontal: 7,
      paddingVertical:   3,
      borderRadius:      Radius.sm,
      flexShrink:        0,
    },
    badgeText: {
      color: C.text,
      fontSize:      9,
      fontWeight:    FontWeight.black,
      letterSpacing: 0.7,
    },
    body: {
      color:      C.textDim,
      fontSize:   FontSize.sm,
      lineHeight: 19,
    },
    expandHint: {
      color: C.textMuted,
      fontSize:   11,
      fontWeight: FontWeight.medium,
      marginTop:  spacing.xs,
    },

    // Expanded section
    expandedSection: {
      borderTopWidth: 1,
      borderTopColor: C.border,
      paddingHorizontal: spacing.xl,
      paddingTop:        spacing.lg,
      paddingBottom:     spacing.xl,
      gap:               spacing.lg,
    },
    expandBlock: {
      gap: spacing.xs,
    },
    expandLabel: {
      color:         C.textMuted,
      fontSize:      10,
      fontWeight:    FontWeight.black,
      letterSpacing: 0.7,
      marginBottom:  spacing.xs,
    },
    expandBody: {
      color:      C.textDim,
      fontSize:   FontSize.sm,
      lineHeight: 20,
    },
    actionBlock: {
      borderWidth:   1,
      borderRadius:  Radius.sm,
      padding:       spacing.md,
    },
    actionText: {
      color: C.text,
    },
  });
}
