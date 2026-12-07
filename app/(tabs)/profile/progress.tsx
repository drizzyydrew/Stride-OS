import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';

import AchievementBadge from '../../../src/components/achievements/AchievementBadge';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import ListRow from '../../../src/components/ui/ListRow';
import RunLevelProgress, { currentRunLevel } from '../../../src/achievements/runLevels/RunLevelProgress';
import { LAYOUT } from '../../../src/constants/layout';
import { useActivityStore } from '../../../src/store/activityStore';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { useColors } from '../../../src/theme/useColors';
import { calculateStrideLevels } from '../../../src/utils/achievements';

export default function ProfileProgressScreen() {
  const C = useColors();
  const insets = usePageSafeAreaInsets();
  const router = useRouter();
  const withinSettings = usePathname().startsWith('/settings/');
  const activities = useActivityStore(state => state.activities);
  const units = useSettingsStore(state => state.units);
  const meters = useMemo(() => calculateStrideLevels(activities)[0]?.cumulativeMeters ?? 0, [activities]);
  const level = currentRunLevel(meters);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: LAYOUT.screenPadBottom }}>
      <ScreenHeader title="Progress" onBack={() => router.canGoBack() ? router.back()
        : router.replace((withinSettings ? '/(tabs)/settings/profile' : '/(tabs)/profile') as never)} />
      <View style={styles.content}>
        <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <AchievementBadge id={level.id} category="run_level" size="medium" unitSystem={units} />
          </View>
          <RunLevelProgress currentMeters={meters} units={units} style={styles.progress} />
        </View>
        <ListRow title="View all achievements" showChevron onPress={() => router.push('/(tabs)/more/achievements' as never)} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 14 },
  card: { alignItems: 'center', gap: 16, padding: 18, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  progress: { alignSelf: 'stretch' },
});
