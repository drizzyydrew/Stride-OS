import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';

import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import Button from '../../../src/components/ui/Button';
import ListRow from '../../../src/components/ui/ListRow';
import { LAYOUT } from '../../../src/constants/layout';
import { useColors } from '../../../src/theme/useColors';
import { useOnboardingStore } from '../../../src/store/onboardingStore';
import { useActiveProfile } from '../../../src/store/profileStore';
import { useAthleteStore } from '../../../src/store/athleteStore';
import { useTrainingPlanStore } from '../../../src/store/trainingPlanStore';
import { BEGINNER_PLAN_DEFINITIONS } from '../../../src/utils/beginnerPlans';
import { dateOnlyToLocalTimestamp, isValidDateOnly } from '../../../src/utils/dateOnly';
import { getProfileIdentity } from '../../../src/utils/profileIdentity';

export default function ProfileScreen() {
  const C = useColors();
  const insets = usePageSafeAreaInsets();
  const router = useRouter();
  const withinSettings = usePathname().startsWith('/settings/');
  const photoUri = useOnboardingStore(state => state.data.profilePhotoUri);
  const identity = getProfileIdentity(useActiveProfile());
  const savedGoalRace = useAthleteStore(state => state.goalRace);
  const trainingMode = useTrainingPlanStore(state => state.trainingMode);
  const goalTitle = useTrainingPlanStore(state => state.goalTitle);
  const goalEndDate = useTrainingPlanStore(state => state.goalEndDate);
  const presetGoal = useTrainingPlanStore(state => state.activePresetGoal);
  const presetTitle = presetGoal ? BEGINNER_PLAN_DEFINITIONS[presetGoal.goal]?.title : undefined;
  const goal = trainingMode === 'open' ? 'Open training' : goalTitle || presetTitle || savedGoalRace || 'General fitness';
  const goalDate = trainingMode === 'open' ? null : goalEndDate || presetGoal?.targetDate;
  const goalDateLabel = goalDate && isValidDateOnly(goalDate)
    ? new Date(dateOnlyToLocalTimestamp(goalDate)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : null;

  function openEditProfile() {
    router.push((withinSettings ? '/(tabs)/settings/profile-identity' : '/(tabs)/profile/edit-identity') as never);
  }

  const rowStyle = [styles.row, { borderBottomColor: C.separator }];
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: LAYOUT.screenPadBottom }}
      showsVerticalScrollIndicator={false}
    >
      <ScreenHeader title="Athlete Profile"
        onBack={() => withinSettings ? router.dismissTo('/(tabs)/settings')
          : router.canGoBack() ? router.back() : router.replace('/(tabs)/settings')} />
      <View style={styles.content}>
        <View style={styles.identityRow}>
          <TouchableOpacity
            style={[styles.avatar, { backgroundColor: C.primaryDim, borderColor: C.primary }]}
            onPress={openEditProfile}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={photoUri ? 'Change profile photo' : 'Add profile photo'}
          >
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={styles.avatarImage} />
            ) : (
              <Text style={[styles.initials, { color: C.text }]}>{identity.initials}</Text>
            )}
            <View style={[styles.avatarAdd, { backgroundColor: C.primary }]}>
              <Text style={{ color: C.onPrimary, fontSize: 13, fontWeight: '800' }}>+</Text>
            </View>
          </TouchableOpacity>
          <View style={styles.identityCopy}>
            <Text style={[styles.profileName, { color: C.text }]}>{identity.primaryLabel}</Text>
            <Text style={[styles.goal, { color: C.textMuted }]}>{goalDateLabel ? goal + ' · ' + goalDateLabel : goal}</Text>
            {identity.visibleName && identity.visibleUsername
              ? <Text style={[styles.goal, { color: C.textMuted }]}>{identity.visibleUsername}</Text>
              : null}
          </View>
        </View>

        <Button label="Edit profile" variant="secondary" onPress={openEditProfile} />

        <View style={[styles.group, { borderTopColor: C.separator }]}>
          <ListRow title="Measurements" subtitle="Private" showChevron style={rowStyle}
            onPress={() => router.push((withinSettings ? '/(tabs)/settings/profile-measurements' : '/(tabs)/profile/measurements') as never)} />
          <ListRow title="Performance Calibration" showChevron style={rowStyle}
            onPress={() => router.push((withinSettings ? '/(tabs)/settings/profile-calibration' : '/(tabs)/profile/calibration') as never)} />
          <ListRow title="Progress" showChevron style={rowStyle}
            onPress={() => router.push((withinSettings ? '/(tabs)/settings/profile-progress' : '/(tabs)/profile/progress') as never)} />
        </View>

        <View style={styles.secondaryLinks}>
          <Text accessibilityRole="header" style={[styles.sectionLabel, { color: C.textMuted }]}>Training</Text>
          <ListRow title="Training availability" showChevron style={rowStyle}
            onPress={() => router.push((withinSettings ? '/(tabs)/settings/profile-availability' : '/(tabs)/profile/availability') as never)} />
          <ListRow title="Training history" showChevron style={rowStyle} onPress={() => router.push('/(tabs)/activity' as never)} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 18 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 60, height: 60, borderRadius: 30, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  avatarImage: { width: '100%', height: '100%', borderRadius: 30 },
  avatarAdd: { position: 'absolute', bottom: -1, right: -1, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  initials: { fontSize: 19, fontWeight: '700' },
  identityCopy: { flex: 1, minWidth: 0, gap: 3 },
  profileName: { fontSize: 22, fontWeight: '800' },
  goal: { fontSize: 14, lineHeight: 19 },
  group: { borderTopWidth: StyleSheet.hairlineWidth },
  row: { minHeight: 52, paddingHorizontal: 0, backgroundColor: 'transparent', borderRadius: 0, borderWidth: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  secondaryLinks: { marginTop: 8 },
  sectionLabel: { fontSize: 13, fontWeight: '600', marginBottom: 3 },
});
