import { useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import SafeAreaView, { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import AchievementBadge from '../../../src/components/achievements/AchievementBadge';
import { achievementBadgePresentation } from '../../../src/achievements/badgePresentation';
import ShareOptionGrid from '../../../src/components/share/ShareOptionGrid';
import ShareStudio, {
  SHARE_STUDIO_FORMATS,
  SHARE_STUDIO_VARIANTS,
  type ShareStudioFormat,
  type ShareStudioVariant,
} from '../../../src/components/share/ShareStudio';
import Button from '../../../src/components/ui/Button';
import ProgressBar from '../../../src/components/ui/ProgressBar';
import { LAYOUT } from '../../../src/constants/layout';
import { useAchievementCatalog } from '../../../src/hooks/useAchievementCatalog';
import { shareCardUnavailableReason, shareReportCard } from '../../../src/lib/shareCard';
import { formatRaceTime } from '../../../src/utils/calibrationEngine';
import { useColors } from '../../../src/theme/useColors';
import { achievementFamilyLabel, achievementShareAllowed } from '../../../src/utils/achievementSystem';

export default function AchievementDetailScreen() {
  const C = useColors();
  const router = useRouter();
  const insets = usePageSafeAreaInsets();
  const { id, badgeFamily, from, share } = useLocalSearchParams<{ id?: string; badgeFamily?: string; from?: string; share?: string }>();
  const { achievements, activities, units } = useAchievementCatalog();
  const canonical = achievements.find(item => item.id === id);
  const achievement = canonical ? achievementBadgePresentation(canonical, badgeFamily) : undefined;
  const relatedActivity = achievement?.achievedActivityId
    ? activities.find(activity => activity.id === achievement.achievedActivityId)
    : undefined;
  const shareRef = useRef<View>(null);
  const shareInProgress = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [sharePanel, setSharePanel] = useState<{ id: string; open: boolean } | null>(null);
  const shareOpen = sharePanel && sharePanel.id === id ? sharePanel.open : share === '1';
  const [variant, setVariant] = useState<ShareStudioVariant>('minimal_card');
  const [format, setFormat] = useState<ShareStudioFormat>('square');
  const [shareResult, setShareResult] = useState<{ id: string; message: string } | null>(null);

  function goBack() {
    setSharePanel(null);
    if (from === 'collection' && router.canGoBack()) {
      router.back();
      return;
    }
    router.navigate((from === 'collection' ? '/(tabs)/more/achievement-collection' : '/(tabs)/more/achievements') as never);
  }

  async function shareAchievement() {
    if (!achievement || !achievementShareAllowed(achievement) || shareInProgress.current) return;
    shareInProgress.current = true;
    setSharing(true);
    setShareResult(null);
    try {
      const result = await shareReportCard(shareRef, {
        fileName: `strideos-achievement-${achievement.id}-${variant}-${format}`,
        message: `StrideOS achievement: ${achievement.title}`,
      });
      setShareResult({ id: achievement.id, message: result.status === 'shared' ? 'Achievement PNG created.' : result.reason });
    } catch (error) {
      Alert.alert('Share unavailable', error instanceof Error ? error.message : 'StrideOS could not create this achievement image.');
    } finally {
      shareInProgress.current = false;
      setSharing(false);
    }
  }

  if (!achievement) {
    return (
      <SafeAreaView style={[s.safe, { backgroundColor: C.bg }]} edges={['top']}>
        <ScreenHeader title="Badge unavailable" onBack={goBack} />
        <Text style={[s.empty, s.body, { color: C.textMuted }]}>Choose another badge from the collection.</Text>
      </SafeAreaView>
    );
  }

  const locked = achievement.state === 'locked';
  const date = achievement.achievedDate
    ? new Date(achievement.achievedDate).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })
    : null;
  const shareEnabled = achievementShareAllowed(achievement);
  const shareMessage = shareResult?.id === achievement.id ? shareResult.message : shareCardUnavailableReason();

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: C.bg }]} edges={['top']}>
      <ScreenHeader title={achievement.title} eyebrow={achievementFamilyLabel(achievement.family)} onBack={goBack} />
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.content, { paddingBottom: LAYOUT.tabBarHeight + Math.max(insets.bottom, 16) + 28 }]}>
        <View style={s.art}>
          <AchievementBadge id={achievement.id} category={achievement.category} earned={!locked}
            size="large" unitSystem={units} remainingDays={achievement.family === 'streaks' ? achievement.remaining : 0} />
        </View>
        <View style={s.details}>
          <Text style={[s.status, { color: locked ? C.textMuted : C.primary }]}>{locked ? 'Locked' : date ? `Earned · ${date}` : 'Earned'}</Text>
          <Text style={[s.body, { color: C.text }]}>{locked ? achievement.criteria : achievement.description}</Text>
          {achievement.ruleKind === 'race_pr' && achievement.personalBest ? (
            <Text selectable style={[s.note, { color: C.textMuted }]}>
              Current best · {formatRaceTime(achievement.personalBest.timeSeconds)} · {achievement.personalBest.date}
            </Text>
          ) : null}
          {locked ? (
            <>
              {achievement.displayRemaining !== achievement.criteria ? (
                <Text style={[s.note, { color: C.textMuted }]}>{achievement.displayRemaining}</Text>
              ) : null}
              {achievement.ruleKind !== 'race_pr' && achievement.progressPercentage > 0 ? (
                <ProgressBar label="Badge progress" valueText={achievement.displayRemaining}
                  progress={achievement.progressPercentage} color={C.primary} trackColor={C.border} />
              ) : null}
            </>
          ) : null}
          {!locked && relatedActivity && !achievement.personalBest ? (
            <Text style={[s.note, { color: C.textMuted }]}>Activity · {new Date(relatedActivity.startTime).toLocaleDateString()}</Text>
          ) : null}
        </View>

        {shareEnabled && !shareOpen ? (
          <Button label="Share" icon="share-outline" onPress={() => setSharePanel({ id: achievement.id, open: true })} />
        ) : null}
        {shareEnabled && shareOpen ? (
          <View style={[s.studio, { borderColor: C.border }]}>
            <Text accessibilityRole="header" style={[s.status, { color: C.text }]}>Share badge</Text>
            <ShareOptionGrid options={SHARE_STUDIO_VARIANTS} value={variant} onChange={setVariant} disabled={sharing} />
            <ShareOptionGrid options={SHARE_STUDIO_FORMATS} value={format} onChange={setFormat} disabled={sharing} />
            <ShareStudio achievement={achievement} units={units} variant={variant} format={format} canvasRef={shareRef} />
            <Button label="Share PNG" busyLabel={sharing ? 'Preparing image…' : undefined} onPress={shareAchievement} />
            <Button label="Hide share options" variant="tertiary" disabled={sharing} onPress={() => setSharePanel({ id: achievement.id, open: false })} />
            {shareMessage ? (
              <Text accessibilityLiveRegion="polite" style={[s.note, { color: C.textMuted }]}>{shareMessage}</Text>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1 },
  content: { paddingHorizontal: 18, gap: 18 },
  empty: { padding: 18 },
  art: { alignItems: 'center', paddingVertical: 14 },
  details: { gap: 7 },
  status: { fontSize: 14, lineHeight: 20, fontWeight: '800' },
  body: { fontSize: 16, lineHeight: 23 },
  note: { fontSize: 13, lineHeight: 19 },
  studio: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, gap: 12 },
});
