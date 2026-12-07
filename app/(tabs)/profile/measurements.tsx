import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';

import { LAYOUT } from '../../../src/constants/layout';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import ProfileMeasurementEditor from '../../../src/components/profile/profile-measurement-editor';
import { useActiveProfile } from '../../../src/store/profileStore';
import { useSettingsStore } from '../../../src/store/settingsStore';
import { useColors } from '../../../src/theme/useColors';

export default function ProfileMeasurementsScreen() {
  const C = useColors();
  const insets = usePageSafeAreaInsets();
  const router = useRouter();
  const withinSettings = usePathname().startsWith('/settings/');
  const profile = useActiveProfile();
  const units = useSettingsStore(state => state.units);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: LAYOUT.screenPadBottom }}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <ScreenHeader title="Measurements" onBack={() => router.canGoBack() ? router.back()
        : router.replace((withinSettings ? '/(tabs)/settings/profile' : '/(tabs)/profile') as never)} />
      <View style={[styles.card, { backgroundColor: C.card, borderColor: C.border }]}>
        {profile ? <ProfileMeasurementEditor key={profile.athleteId + ':' + profile.createdAt} profile={profile} units={units} />
          : <Text style={{ color: C.textMuted }}>Your measurements are unavailable.</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 20, padding: 16, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
});
