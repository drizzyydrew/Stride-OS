import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { spacing, useColors } from '../../theme';
import DisclosureBody from '../ui/DisclosureBody';

export default function InsightDisclosure({ title, detail, children }: {
  title: string;
  detail?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const C = useColors();

  return (
    <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.separator }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(previous => !previous)}
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      >
        <View style={styles.copy}>
          <Text style={[styles.title, { color: C.text }]}>{title}</Text>
          {detail && <Text style={[styles.detail, { color: C.textMuted }]}>{detail}</Text>}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={C.textMuted}
          accessible={false} importantForAccessibility="no" />
      </Pressable>
      <DisclosureBody open={open} style={styles.body}>
        {children}
      </DisclosureBody>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  copy: { flex: 1, gap: spacing.xs },
  title: { fontSize: 15, fontWeight: '700' },
  detail: { fontSize: 13 },
  body: { paddingBottom: spacing.lg },
});
