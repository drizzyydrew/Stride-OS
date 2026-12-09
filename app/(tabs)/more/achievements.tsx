import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import SafeAreaView, { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import AchievementTile from '../../../src/components/achievements/AchievementTile';
import FeatureTourScrollView from '../../../src/components/featureTour/FeatureTourScrollView';
import FeatureTourTarget from '../../../src/components/featureTour/FeatureTourTarget';
import { useFeatureTour } from '../../../src/components/featureTour/FeatureTourProvider';
import { StreakProgress } from '../../../src/achievements/streaks';
import DisclosureBody from '../../../src/components/ui/DisclosureBody';
import ProgressBar from '../../../src/components/ui/ProgressBar';
import { LAYOUT } from '../../../src/constants/layout';
import { useAchievementCatalog } from '../../../src/hooks/useAchievementCatalog';
import { formatDistance } from '../../../src/lib/units';
import { useReadinessStore } from '../../../src/store/readinessStore';
import { useColors } from '../../../src/theme/useColors';
import { calculateStreakAchievements, calculateStrideLevels } from '../../../src/utils/achievements';
import { achievementShareAllowed, type EvaluatedAchievement } from '../../../src/utils/achievementSystem';
import { trainingPointsSummary } from '../../../src/utils/trainingRewards';

export default function AchievementHubScreen() {
  const C = useColors();
  const router = useRouter();
  const insets = usePageSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const { achievements, activities, units, visibleAwards, weekSessions } = useAchievementCatalog();
  const restDays = useReadinessStore(state => state.restDays);
  const [showDetails, setShowDetails] = useState(false);
  const points = useMemo(() => trainingPointsSummary(activities, restDays, visibleAwards.map(award => award.id)),
    [activities, restDays, visibleAwards]);
  const levels = useMemo(() => calculateStrideLevels(activities), [activities]);
  const streak = useMemo(() => calculateStreakAchievements(activities, { scheduledSessions: weekSessions }, visibleAwards),
    [activities, visibleAwards, weekSessions]);
  const recent = useMemo(() => achievements
    .filter(item => item.state !== 'locked' && Boolean(item.achievedDate))
    .sort((a, b) => (b.achievedDate ?? 0) - (a.achievedDate ?? 0) || a.title.localeCompare(b.title))
    .slice(0, 3), [achievements]);
  const tourShareId = recent.find(achievementShareAllowed)?.id;
  const current = [...levels].reverse().find(item => item.complete) ?? levels[0];
  const next = levels.find(item => !item.complete);
  const currentMeters = current?.cumulativeMeters ?? 0;
  const previousThreshold = current?.thresholdMeters ?? 0;
  const progress = next ? (currentMeters - previousThreshold) / Math.max(1, next.thresholdMeters - previousThreshold) : 1;
  const remaining = next ? formatDistance(Math.max(0, next.thresholdMeters - currentMeters) / 1609.344, units) : '';
  useFeatureTour('achievements');

  function openBadge(item: EvaluatedAchievement) {
    router.push({ pathname: '/(tabs)/more/achievement-detail', params: { id: item.id } } as never);
  }

  function openCollection() {
    router.push('/(tabs)/more/achievement-collection' as never);
  }

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader title="Achievements" onBack={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/more' as never)} />
      <FeatureTourScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.content, { paddingBottom: LAYOUT.tabBarHeight + Math.max(insets.bottom, 16) + 28 }]}
      >
        <View style={s.section}>
          <Text accessibilityRole="header" style={[s.sectionLabel, { color: C.textDim }]}>Recently earned</Text>
          {recent.length > 0 ? (
            <View style={[s.recent, fontScale >= 1.45 && s.largeTextShelf]}>
              {recent.map(item => (
                <FeatureTourTarget key={item.id} style={s.recentBadge}
                  targetId={item.id === tourShareId ? 'achievements.share' : `achievements.badge.${item.id}`}
                  onActivate={item.id === tourShareId ? () => openBadge(item) : undefined}>
                  <AchievementTile item={item} units={units} onPress={() => openBadge(item)} />
                </FeatureTourTarget>
              ))}
            </View>
          ) : (
            <Text style={[s.body, { color: C.textMuted }]}>Your earned badges will appear here.</Text>
          )}
        </View>

        <FeatureTourTarget targetId="achievements.hub" style={s.section}>
          <Text accessibilityRole="header" style={[s.sectionLabel, { color: C.textDim }]}>{next ? 'Next milestone' : 'Run level'}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={next ? `${remaining} to ${next.title}` : `${current?.title ?? 'Run level'}. Highest run level reached`}
            onPress={() => {
              const id = next?.id ?? current?.id;
              if (id) router.push({ pathname: '/(tabs)/more/achievement-detail', params: { id } } as never);
            }}
            style={({ pressed }) => [s.milestone, { backgroundColor: pressed ? C.cardAlt : C.card, borderColor: C.border }]}
          >
            <View style={s.copy}>
              <Text style={[s.milestoneTitle, { color: C.text }]}>{next?.title ?? current?.title ?? 'Run level'}</Text>
              <Text style={[s.body, { color: C.textMuted }]}>{next ? `${remaining} to go` : 'Highest run level reached'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={17} color={C.textMuted} />
          </Pressable>
          <ProgressBar label="Run level progress" valueText={next ? `${remaining} to ${next.title}` : 'Highest run level reached'}
            progress={progress} height={5} color={C.primary} trackColor={C.border} />
        </FeatureTourTarget>

        <View>
          <FeatureTourTarget targetId="achievements.system">
            <Pressable accessibilityRole="button" onPress={openCollection}
              style={({ pressed }) => [s.row, { borderColor: C.border }, pressed && { backgroundColor: C.cardAlt }]}>
              <Text style={[s.rowTitle, { color: C.text }]}>Full collection</Text>
              <Ionicons name="chevron-forward" size={17} color={C.textMuted} />
            </Pressable>
          </FeatureTourTarget>
          <Pressable accessibilityRole="button"
            onPress={() => router.push({ pathname: '/(tabs)/more/achievement-collection', params: { family: 'elevation' } })}
            style={({ pressed }) => [s.row, { borderColor: C.border }, pressed && { backgroundColor: C.cardAlt }]}>
            <Text style={[s.rowTitle, { color: C.text }]}>Elevation milestones</Text>
            <Ionicons name="chevron-forward" size={17} color={C.textMuted} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showDetails }}
            onPress={() => setShowDetails(value => !value)}
            style={({ pressed }) => [s.row, { borderColor: C.border }, pressed && { backgroundColor: C.cardAlt }]}>
            <Text style={[s.rowTitle, { color: C.text }]}>Progress details</Text>
            <Ionicons name={showDetails ? 'chevron-up' : 'chevron-down'} size={17} color={C.textMuted} />
          </Pressable>
          <DisclosureBody open={showDetails} style={[s.details, { backgroundColor: C.card, borderColor: C.border }]}>
            <Text style={[s.milestoneTitle, { color: C.text }]}>{points.lifetime.toLocaleString()} lifetime points</Text>
            <Text style={[s.body, { color: C.textMuted }]}>
              {points.workoutPoints.toLocaleString()} from workouts · {points.streakPoints.toLocaleString()} from streaks · {points.badgePoints.toLocaleString()} from badges
            </Text>
            <Text style={[s.rowTitle, { color: C.text }]}>
              {current?.title ?? 'Run level'} · {formatDistance(currentMeters / 1609.344, units)} lifetime running
            </Text>
            <Text style={[s.rowTitle, { color: C.text }]}>Current streak · {streak.currentStreakDays} {streak.currentStreakDays === 1 ? 'day' : 'days'}</Text>
            <StreakProgress days={streak.currentStreakDays} />
          </DisclosureBody>
        </View>
      </FeatureTourScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 4, gap: 20 },
  section: { gap: 9 },
  sectionLabel: { fontSize: 13, fontWeight: '700' },
  recent: { flexDirection: 'row', gap: 8 },
  largeTextShelf: { flexDirection: 'column' },
  recentBadge: { flex: 1, minWidth: 0 },
  milestone: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 14 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  milestoneTitle: { fontSize: 19, fontWeight: '800' },
  body: { fontSize: 14, lineHeight: 20 },
  row: { borderTopWidth: StyleSheet.hairlineWidth, minHeight: 52, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  rowTitle: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  details: { marginTop: 4, borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
});
