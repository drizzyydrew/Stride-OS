import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';

import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import { usePageSafeAreaInsets } from '../../../src/components/layout/PageSafeAreaView';
import ProfileIdentityEditor from '../../../src/components/profile/ProfileIdentityEditor';
import { useActiveProfile } from '../../../src/store/profileStore';
import { useColors } from '../../../src/theme/useColors';
import { LAYOUT } from '../../../src/constants/layout';

export default function EditIdentityScreen() {
  const C = useColors();
  const insets = usePageSafeAreaInsets();
  const profile = useActiveProfile();
  const router = useRouter();
  const withinSettings = usePathname().startsWith('/settings/');

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: insets.top, paddingBottom: LAYOUT.screenPadBottom }}
      keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <ScreenHeader title="Edit profile" onBack={() => router.canGoBack() ? router.back()
        : router.replace((withinSettings ? '/(tabs)/settings/profile' : '/(tabs)/profile') as never)} />
      <View style={styles.content}>
        {profile ? <ProfileIdentityEditor key={profile.athleteId + ':' + profile.createdAt} profile={profile} />
          : <Text style={{ color: C.textMuted }}>Reopen your profile to edit your details.</Text>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20 },
});
