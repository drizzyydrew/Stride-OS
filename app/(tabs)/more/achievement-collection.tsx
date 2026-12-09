import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import SafeAreaView, { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import AchievementTile from '../../../src/components/achievements/AchievementTile';
import { badgeFamilyPresentationRows } from '../../../src/achievements/badgePresentation';
import { LAYOUT } from '../../../src/constants/layout';
import { useAchievementCatalog } from '../../../src/hooks/useAchievementCatalog';
import { useColors } from '../../../src/theme/useColors';
import {
  ACHIEVEMENT_SYSTEM_CATEGORY_LABELS,
  type AchievementFamily,
  type EvaluatedAchievement,
} from '../../../src/utils/achievementSystem';

const FAMILY_FILTERS: Array<'all' | AchievementFamily> = [
  'all', 'elevation', 'recent', 'firsts', 'run_levels', 'strength', 'streaks', 'recovery',
  'personal_records', 'lifetime_running', 'lifetime_cycling', 'weekly_distance', 'monthly_challenges', 'challenges',
];

function canonicalListForFilter(achievements: readonly EvaluatedAchievement[], filter: 'all' | AchievementFamily): EvaluatedAchievement[] {
  const sorted = badgeFamilyPresentationRows(achievements, filter).sort((a, b) => {
    if (filter === 'all') {
      const featuredFamily = Number(b.family === 'elevation') - Number(a.family === 'elevation');
      if (featuredFamily) return featuredFamily;
    }
    const earnedDifference = Number(a.state === 'locked') - Number(b.state === 'locked');
    if (earnedDifference) return earnedDifference;
    if (filter === 'challenges' || filter === 'strength') return 0;
    return (a.tier ?? 99) - (b.tier ?? 99) || a.title.localeCompare(b.title);
  });
  if (filter === 'all') return sorted;
  if (filter === 'recent') return sorted.filter(item => item.state !== 'locked')
    .sort((a, b) => (b.achievedDate ?? 0) - (a.achievedDate ?? 0));
  return filter === 'challenges' || filter === 'strength' ? sorted : sorted.filter(item => item.family === filter);
}

export default function AchievementCollectionScreen() {
  const C = useColors();
  const router = useRouter();
  const insets = usePageSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const { achievements, units } = useAchievementCatalog();
  const { family } = useLocalSearchParams<{ family?: string }>();
  const [filter, setFilter] = useState<'all' | AchievementFamily>(family === 'elevation' ? 'elevation' : 'all');
  const badges = useMemo(() => canonicalListForFilter(achievements, filter), [achievements, filter]);
  const columns = fontScale >= 1.45 || width < 320 ? 2 : 3;
  const tileWidth = (width - 36 - (columns - 1) * 8) / columns;

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader title="Badge collection"
        onBack={() => router.navigate('/(tabs)/more/achievements' as never)} />
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
          {FAMILY_FILTERS.map(item => {
            const active = item === filter;
            return (
              <Pressable key={item} onPress={() => setFilter(item)} accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [s.chip, { backgroundColor: active ? C.primaryDim : pressed ? C.cardAlt : C.card,
                  borderColor: active ? C.primary : C.border }]}>
                <Text style={[s.chipText, { color: active ? C.primary : C.textMuted }]}>
                  {item === 'all' ? 'All' : item === 'elevation' ? 'Elevation' : ACHIEVEMENT_SYSTEM_CATEGORY_LABELS[item]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
      <FlatList
        key={`${filter}-${columns}`}
        data={badges}
        keyExtractor={item => item.id}
        numColumns={columns}
        columnWrapperStyle={s.gridRow}
        contentContainerStyle={[s.content, { paddingBottom: LAYOUT.tabBarHeight + Math.max(insets.bottom, 16) + 28 }]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<Text style={[s.empty, { color: C.textMuted }]}>
          {filter === 'recent' ? 'Your earned badges will appear here.' : 'No badges in this family yet.'}
        </Text>}
        renderItem={({ item }) => (
          <View style={{ width: tileWidth }}>
            <AchievementTile item={item} units={units} showStatus onPress={() => router.push({
              pathname: '/(tabs)/more/achievement-detail',
              params: { id: item.id, from: 'collection', ...(filter === 'challenges' || filter === 'strength' ? { badgeFamily: filter } : {}) },
            } as never)} />
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  filters: { paddingHorizontal: 18, gap: 7, paddingBottom: 10 },
  chip: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 11, borderWidth: 1, borderRadius: 10 },
  chipText: { fontWeight: '700', fontSize: 13 },
  content: { paddingHorizontal: 18, paddingTop: 8 },
  gridRow: { gap: 8, marginBottom: 12 },
  empty: { fontSize: 14, lineHeight: 20, paddingVertical: 16 },
});
