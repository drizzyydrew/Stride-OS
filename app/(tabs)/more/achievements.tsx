import FeatureTourScrollView from '../../../src/components/featureTour/FeatureTourScrollView';
import { useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePageSafeAreaInsets as useSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import SafeAreaView from '../../../src/components/layout/PageSafeAreaView';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import AchievementBadge from '../../../src/components/achievements/AchievementBadge';
import { badgeFamilyPresentationRows } from '../../../src/achievements/badgePresentation';
import AchievementShareCard, {
  ACHIEVEMENT_SHARE_VARIANTS,
  type AchievementShareVariant,
} from '../../../src/components/achievements/AchievementShareCard';
import RunLevelProgress from '../../../src/achievements/runLevels/RunLevelProgress';
import { StreakBadge, StreakProgress } from '../../../src/achievements/streaks';
import FeatureTourTarget from '../../../src/components/featureTour/FeatureTourTarget';
import { useFeatureTour } from '../../../src/components/featureTour/FeatureTourProvider';
import { LAYOUT } from '../../../src/constants/layout';
import { useScheduledSessions } from '../../../src/hooks/useScheduledSessions';
import { useWeekPlan } from '../../../src/hooks/useWeekPlan';
import { shareCardUnavailableReason, shareReportCard } from '../../../src/lib/shareCard';
import { useActivityStore } from '../../../src/store/activityStore';
import { useAchievementStore } from '../../../src/store/achievementStore';
import { useAssessmentStore } from '../../../src/store/assessmentStore';
import { trainingPointsSummary } from '../../../src/utils/trainingRewards';
import { useReadinessStore } from '../../../src/store/readinessStore';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { useActiveProfile } from '../../../src/store/profileStore';
import { useColors } from '../../../src/theme/useColors';
import {
  buildAchievementHubModel,
  BUILD57_ACHIEVEMENT_DEFINITIONS,
  type AchievementDefinition,
  type StreakAchievement,
} from '../../../src/utils/achievements';
import {
  ACHIEVEMENT_SYSTEM_CATEGORY_LABELS,
  achievementFamilyLabel,
  achievementShareAllowed,
  evaluateAchievementSystem,
  type AchievementFamily,
  type EvaluatedAchievement,
} from '../../../src/utils/achievementSystem';
import { formatDistance } from '../../../src/lib/units';

function metersToDisplay(meters: number, units: 'imperial' | 'metric'): string {
  return formatDistance(meters / 1609.344, units);
}

function definitionFor(id: string): AchievementDefinition | undefined {
  return BUILD57_ACHIEVEMENT_DEFINITIONS.find(item => item.id === id);
}

function streakThresholdDisplay(item: StreakAchievement): string {
  return `${item.thresholdDays} days`;
}

function shortDate(timeMs: number | undefined): string {
  if (!timeMs) return '';
  return new Date(timeMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const FAMILY_FILTERS: Array<'all' | AchievementFamily> = [
  'all',
  'recent',
  'run_levels',
  'firsts',
  'personal_records',
  'lifetime_running',
  'lifetime_cycling',
  'weekly_distance',
  'monthly_challenges',
  'strength',
  'streaks',
  'recovery',
  'challenges',
];

const CANONICAL_BADGE_FAMILIES = new Set<AchievementFamily>([
  'run_levels',
  'firsts',
  'personal_records',
  'lifetime_running',
  'lifetime_cycling',
  'weekly_distance',
  'monthly_challenges',
  'strength',
  'streaks',
  'recovery',
  'challenges',
]);

function familyFilterLabel(filter: 'all' | AchievementFamily): string {
  return filter === 'all' ? 'All' : ACHIEVEMENT_SYSTEM_CATEGORY_LABELS[filter];
}

function canonicalListForFilter(achievements: readonly EvaluatedAchievement[], filter: 'all' | AchievementFamily): EvaluatedAchievement[] {
  const sorted = badgeFamilyPresentationRows(achievements, filter).sort((a, b) => {
    if (a.state !== b.state) return a.state === 'earned' ? -1 : b.state === 'earned' ? 1 : 0;
    if (filter === 'challenges' || filter === 'strength') return 0;
    return (a.tier ?? 99) - (b.tier ?? 99) || a.title.localeCompare(b.title);
  });
  if (filter === 'all') return sorted;
  if (filter === 'recent') {
    return sorted
      .filter(item => item.state !== 'locked')
      .sort((a, b) => (b.achievedDate ?? 0) - (a.achievedDate ?? 0));
  }
  return filter === 'challenges' || filter === 'strength' ? sorted : sorted.filter(item => item.family === filter);
}

export default function AchievementHubScreen() {
  const C = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const activities = useActivityStore(state => state.activities);
  const awarded = useAchievementStore(state => state.awarded);
  const profile = useActiveProfile();
  const isPrimaryAthlete = profile?.athleteId === 'athlete_default';
  const visibleAwards = useMemo(() => isPrimaryAthlete ? awarded : awarded.filter(item => !item.id.startsWith('race_pr_')), [awarded, isPrimaryAthlete]);
  const restDays = useReadinessStore(state => state.restDays);
  const points = useMemo(() => trainingPointsSummary(activities, restDays, visibleAwards.map(award => award.id)),
    [activities, restDays, visibleAwards]);
  const readinessHistory = useReadinessStore(state => state.history);
  const assessmentResults = useAssessmentStore(state => state.results);
  const units = useSettingsStore(state => state.units);
  const [shareVariant, setShareVariant] = useState<AchievementShareVariant>('badge_square');
  const [selectedShareId, setSelectedShareId] = useState<string | null>(null);
  const [shareMessage, setShareMessage] = useState<string | null>(shareCardUnavailableReason());
  const [showStreakLadder, setShowStreakLadder] = useState(false);
  const [familyFilter, setFamilyFilter] = useState<'all' | AchievementFamily>('all');
  const shareRef = useRef<View>(null);
  const weekPlan = useWeekPlan();
  const { weekSessions } = useScheduledSessions(weekPlan);
  const model = useMemo(
    () => buildAchievementHubModel(activities, visibleAwards, { scheduledSessions: weekSessions }),
    [activities, visibleAwards, weekSessions],
  );

  const selectedShareDefinition = selectedShareId ? model.shareable.find(item => item.id === selectedShareId) : undefined;
  const selectedStreakShare = model.streak.achievements.find(item => item.id === selectedShareDefinition?.id);
  const activeLevel = [...model.strideLevels].reverse().find(item => item.complete) ?? model.strideLevels[0];
  const nextLevel = model.strideLevels.find(item => !item.complete);
  const canonicalAchievements = useMemo(() => evaluateAchievementSystem({
    activities,
    awarded: visibleAwards,
    racePRs: isPrimaryAthlete ? profile?.racePRs : [],
    units,
    scheduledSessions: weekSessions,
    readinessHistory,
    assessmentResults,
  }).filter(item => CANONICAL_BADGE_FAMILIES.has(item.family)), [activities, assessmentResults, visibleAwards, isPrimaryAthlete, profile?.racePRs, readinessHistory, units, weekSessions]);
  const canonicalVisible = canonicalListForFilter(canonicalAchievements, familyFilter);
  useFeatureTour('achievements', targetId => {
    if (targetId === 'achievements.share') setFamilyFilter('all');
  });
  const tourShareBadgeId = canonicalListForFilter(canonicalAchievements, 'all').slice(0, 36).find(item => item.state !== 'locked')?.id;

  function shareAchievement(definition: AchievementDefinition) {
    setSelectedShareId(definition.id);
    setShareMessage(null);
    requestAnimationFrame(() => {
      void (async () => {
        try {
          const result = await shareReportCard(shareRef, {
            fileName: `strideos-achievement-${definition.id}-${shareVariant}`,
            message: `StrideOS achievement: ${definition.title}`,
          });
          setShareMessage(result.status === 'shared' ? 'Achievement PNG created.' : result.reason);
        } catch (error) {
          Alert.alert('Share unavailable', error instanceof Error ? error.message : 'StrideOS could not create this achievement image.');
        }
      })();
    });
  }

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader eyebrow="STRIDEOS" title="Achievements" onBack={() => router.back()} />
      <FeatureTourScrollView
        contentContainerStyle={[s.content, { paddingBottom: LAYOUT.tabBarHeight + Math.max(insets.bottom, 16) + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[s.hero, { backgroundColor: C.card, borderColor: C.border }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text accessibilityRole="header" style={[s.heroTitle, { color: C.text }]}>{points.lifetime.toLocaleString()} lifetime points</Text>
            <Text style={[s.body, { color: C.textMuted }]}>{points.workoutPoints.toLocaleString()} workouts · {points.streakPoints.toLocaleString()} streaks · {points.badgePoints.toLocaleString()} badges</Text>
          </View>
        </View>
        <FeatureTourTarget targetId="achievements.hub" style={[s.hero, { backgroundColor: C.card, borderColor: C.primary }]}>
          <AchievementBadge id={activeLevel?.id ?? 'run_level_foundation'} category="run_level" size="medium" unitSystem={units} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[s.eyebrow, { color: C.textDim }]}>STRIDE PATH</Text>
            <Text style={[s.heroTitle, { color: C.text }]}>{activeLevel?.title ?? 'Starter'}</Text>
            <Text style={[s.body, { color: C.textMuted }]}>
              {metersToDisplay(activeLevel?.cumulativeMeters ?? 0, units)} lifetime running
              {nextLevel ? ` - next at ${metersToDisplay(nextLevel.thresholdMeters, units)}` : ' - highest level reached'}
            </Text>
            <RunLevelProgress currentMeters={activeLevel?.cumulativeMeters ?? 0} units={units} style={s.runLevelProgress} />
          </View>
        </FeatureTourTarget>

        <View style={[s.section, { borderColor: C.border }]}>
          <View style={s.sectionHeaderRow}>
            <Text style={[s.sectionTitle, { color: C.text }]}>Achievement System</Text>
          </View>
          <FeatureTourTarget targetId="achievements.system">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filterRail}>
            {FAMILY_FILTERS.map(filter => {
              const active = familyFilter === filter;
              return (
                <TouchableOpacity
                  key={filter}
                  style={[s.filterChip, { backgroundColor: active ? C.primaryDim : C.card, borderColor: active ? C.primary : C.border }]}
                  onPress={() => setFamilyFilter(filter)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[s.filterText, { color: active ? C.primary : C.textMuted }]}>{familyFilterLabel(filter)}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          </FeatureTourTarget>
          {canonicalVisible.slice(0, familyFilter === 'all' ? 36 : canonicalVisible.length).map(item => {
            const earned = item.state !== 'locked';
            return (
              <FeatureTourTarget key={item.id} targetId={item.id === tourShareBadgeId ? 'achievements.share' : `achievements.badge.${item.id}`}
                onActivate={item.id === tourShareBadgeId ? () => router.push({ pathname: '/(tabs)/more/achievement-detail', params: { id: item.id } } as never) : undefined}>
              <TouchableOpacity
                style={[s.badgeRow, { backgroundColor: earned ? C.primaryDim : C.cardAlt, borderColor: earned ? C.primary : C.border }]}
                onPress={() => router.push({ pathname: '/(tabs)/more/achievement-detail', params: { id: item.id, ...(familyFilter === 'challenges' || familyFilter === 'strength' ? { badgeFamily: familyFilter } : {}) } } as never)}
                accessibilityRole="button"
                accessibilityLabel={item.accessibilityLabel}
              >
                <AchievementBadge id={item.id} category={item.category} size="small" earned={earned} unitSystem={units} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[s.rowTitle, { color: C.text }]}>{item.title}</Text>
                  <Text style={[s.body, { color: C.textMuted }]}>
                    {achievementFamilyLabel(item.family)} - {earned && item.achievedDate ? `Earned ${shortDate(item.achievedDate)}` : item.displayRemaining}
                  </Text>
                  <View style={[s.progressTrack, { backgroundColor: C.card }]}>
                    <View style={[s.progressFill, { width: `${Math.round(item.progressPercentage * 100)}%` as `${number}%`, backgroundColor: earned ? C.primary : C.textDim }]} />
                  </View>
                </View>
              </TouchableOpacity>
              </FeatureTourTarget>
            );
          })}
          {familyFilter === 'all' && canonicalVisible.length > 36 ? (
            <Text style={[s.body, { color: C.textMuted }]}>Use a family filter to browse all {canonicalVisible.length} canonical achievements.</Text>
          ) : null}
        </View>

        <View style={[s.section, { borderColor: C.border }]}>
          <TouchableOpacity
            style={[s.streakSummary, { backgroundColor: C.card, borderColor: C.border }]}
            onPress={() => setShowStreakLadder(value => !value)}
            accessibilityRole="button"
            accessibilityLabel="Open Streak achievement ladder"
          >
              <StreakBadge days={Math.max(1, model.streak.currentStreakDays)} size={78} compact={model.streak.currentStreakDays >= 1000} />
            <View style={s.streakSummaryCopy}>
              <View style={s.sectionHeaderRow}>
                <Text style={[s.eyebrow, { color: C.textDim }]}>CURRENT STREAK</Text>
                <Text style={[s.chevronsSmall, { color: C.primary }]}>{'>>>>>'}</Text>
              </View>
              <Text style={[s.streakCount, { color: C.text }]}>{model.streak.currentStreakDays} days</Text>
              <View style={s.streakStatGrid}>
                <View style={s.streakStat}>
                  <Text style={[s.streakStatLabel, { color: C.textDim }]}>CURRENT TIER</Text>
                  <Text style={[s.streakStatValue, { color: C.text }]}>{model.streak.currentTier?.displayName ?? 'Building'}</Text>
                </View>
                <View style={s.streakStat}>
                  <Text style={[s.streakStatLabel, { color: C.textDim }]}>NEXT</Text>
                  <Text style={[s.streakStatValue, { color: C.text }]}>{model.streak.nextMilestone?.displayName ?? 'Complete'}</Text>
                </View>
              </View>
              <Text style={[s.body, { color: C.textMuted }]}>
                {model.streak.nextMilestone ? `${model.streak.daysRemaining} days remaining` : 'Highest streak tier reached'}
              </Text>
              <StreakProgress days={model.streak.currentStreakDays} />
            </View>
          </TouchableOpacity>

          {showStreakLadder ? (
            <View style={s.streakLadder}>
              {model.streak.achievements.map(item => {
                const selected = item.state === 'current';
                return (
                  <View
                    key={item.id}
                    style={[
                      s.streakLadderRow,
                      {
                        backgroundColor: selected ? C.primaryDim : C.card,
                        borderColor: selected ? C.primary : item.complete ? item.dominantHeatColor : C.border,
                      },
                    ]}
                  >
                    <AchievementBadge id={item.id} category="streak" size="small" earned={item.complete} unitSystem={units} remainingDays={item.remainingDays} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[s.rowTitle, { color: C.text }]}>{item.displayName}</Text>
                      <Text style={[s.body, { color: C.textMuted }]}>{streakThresholdDisplay(item)}</Text>
                      {item.complete && item.unlockedAt ? (
                        <Text style={[s.body, { color: C.textMuted }]}>Earned {shortDate(item.unlockedAt)}</Text>
                      ) : (
                        <Text style={[s.body, { color: C.textMuted }]}>Locked</Text>
                      )}
                    </View>
                    {item.complete ? (
                      <TouchableOpacity
                        style={[s.iconBtn, { backgroundColor: C.cardAlt, borderColor: C.border }]}
                        onPress={() => {
                          const definition = definitionFor(item.id);
                          if (definition) void shareAchievement(definition);
                        }}
                        accessibilityLabel={`Share ${item.displayName}`}
                      >
                        <Ionicons name="share-outline" size={17} color={C.primary} />
                      </TouchableOpacity>
                    ) : (
                      <View style={[s.dormantDot, { borderColor: C.textDim }]} />
                    )}
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>

        {selectedShareDefinition ? (
          <FeatureTourTarget targetId="achievements.share-preview" style={[s.section, { borderColor: C.border }]}>
            <Text style={[s.sectionTitle, { color: C.text }]}>Share Achievement</Text>
            <View style={s.variantGrid}>
              {ACHIEVEMENT_SHARE_VARIANTS.map(item => {
                const active = shareVariant === item.id;
                return (
                  <TouchableOpacity
                    key={item.id}
                    style={[s.variant, { backgroundColor: active ? C.primaryDim : C.card, borderColor: active ? C.primary : C.border }]}
                    onPress={() => setShareVariant(item.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[s.variantLabel, { color: C.text }]}>{item.label}</Text>
                    <Text style={[s.variantDescription, { color: C.textMuted }]}>{item.description}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={s.sharePreview}>
              <AchievementShareCard
                achievement={selectedShareDefinition}
                variant={shareVariant}
                units={units}
                canvasRef={shareRef}
                detail={selectedStreakShare ? selectedStreakShare.milestoneLabel.toUpperCase() : undefined}
              />
            </View>
            <TouchableOpacity
              style={[s.sharePrimary, { backgroundColor: C.primary }]}
              onPress={() => { void shareAchievement(selectedShareDefinition); }}
              accessibilityLabel={`Create ${selectedShareDefinition.title} achievement PNG`}
            >
              <Ionicons name="image-outline" size={17} color={C.onPrimary} />
              <Text style={[s.sharePrimaryText, { color: C.onPrimary }]}>Create Achievement PNG</Text>
            </TouchableOpacity>
            {shareMessage ? <Text style={[s.shareMessage, { color: C.textMuted }]}>{shareMessage}</Text> : null}
          </FeatureTourTarget>
        ) : null}

      </FeatureTourScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: 18 },
  hero: { borderWidth: 1.5, borderRadius: 16, padding: 16, flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 14 },
  runLevelProgress: { marginTop: 10 },
  chevrons: { fontSize: 17, fontWeight: '900', letterSpacing: 0 },
  chevronsSmall: { fontSize: 13, fontWeight: '900', letterSpacing: 0 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { fontSize: 26, fontFamily: 'CormorantGaramond_700Bold' },
  section: { borderTopWidth: 1, paddingTop: 14, marginTop: 4, marginBottom: 18 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionTitle: { fontSize: 18, fontWeight: '900', marginBottom: 10 },
  filterRail: { gap: 8, paddingBottom: 10 },
  filterChip: { minHeight: 36, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  filterText: { fontSize: 12, fontWeight: '900' },
  streakSummary: { borderWidth: 1, borderRadius: 16, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
  streakSummaryCopy: { flex: 1, minWidth: 0, gap: 8 },
  streakCount: { fontSize: 30, lineHeight: 34, fontWeight: '900', fontVariant: ['tabular-nums'] },
  streakStatGrid: { flexDirection: 'row', gap: 10 },
  streakStat: { flex: 1, minWidth: 0 },
  streakStatLabel: { fontSize: 9, lineHeight: 12, fontWeight: '900', letterSpacing: 0.8 },
  streakStatValue: { fontSize: 12, lineHeight: 16, fontWeight: '900' },
  streakLadder: { gap: 10, marginTop: 12 },
  streakLadderRow: { borderWidth: 1, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  nextMountainCard: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 12 },
  nextMountainTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 12 },
  mountainTitle: { fontSize: 24, fontFamily: 'CormorantGaramond_700Bold' },
  remaining: { fontSize: 12, lineHeight: 17, fontWeight: '900', textAlign: 'right', maxWidth: 118 },
  progressTrack: { height: 8, borderRadius: 999, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 999 },
  mountainGrid: { gap: 12 },
  mountainCard: { minHeight: 320, borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  mountainImage: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  mountainShade: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0, 0, 0, 0.24)' },
  lockPill: { position: 'absolute', top: 14, left: 14, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 5 },
  lockText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  mountainCopy: { position: 'absolute', left: 18, right: 18, bottom: 18 },
  mountainName: { color: '#F3F1EB', fontSize: 32, lineHeight: 36, fontFamily: 'CormorantGaramond_700Bold' },
  mountainValue: { color: '#F3F1EB', fontSize: 19, fontWeight: '900', letterSpacing: 0.8, marginTop: 3 },
  mountainDescriptor: { color: '#DCC9B1', fontSize: 11, lineHeight: 15, fontWeight: '900', letterSpacing: 1.1, marginTop: 6 },
  mountainDate: { color: 'rgba(243, 241, 235, 0.82)', fontSize: 12, lineHeight: 17, fontWeight: '800', marginTop: 8 },
  mountainShare: { position: 'absolute', top: 14, right: 14, width: 38, height: 38, borderRadius: 999, backgroundColor: 'rgba(14, 14, 15, 0.72)', alignItems: 'center', justifyContent: 'center' },
  row: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  badgeRow: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowTitle: { fontSize: 14, fontWeight: '900' },
  body: { fontSize: 12, lineHeight: 18, marginTop: 2 },
  dormantDot: { width: 18, height: 18, borderRadius: 999, borderWidth: 2, opacity: 0.62 },
  dormantDotSmall: { width: 11, height: 11, borderRadius: 999, borderWidth: 1.5, opacity: 0.72 },
  iconBtn: { width: 38, height: 38, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  variantGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  variant: { width: '31%', minHeight: 74, borderRadius: 12, borderWidth: 1, padding: 10 },
  variantLabel: { fontSize: 12, fontWeight: '900' },
  variantDescription: { fontSize: 10, lineHeight: 14, marginTop: 4 },
  sharePreview: { width: '100%', borderRadius: 18, overflow: 'hidden', marginBottom: 12 },
  sharePrimary: { minHeight: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  sharePrimaryText: { fontSize: 14, fontWeight: '900' },
  shareMessage: { fontSize: 12, lineHeight: 17, marginTop: 8 },
  footnote: { fontSize: 11, lineHeight: 16, marginTop: -8, marginBottom: 18 },
});
