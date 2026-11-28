import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../../src/components/ui/Button';
import ScreenHeader from '../../../src/components/layout/ScreenHeader';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../../src/lib/localDataOwner';
import { useOnboardingStore } from '../../../src/store/onboardingStore';
import { useColors } from '../../../src/theme/useColors';

export default function InviteScreen() {
  const C = useColors();
  const [error, setError] = useState('');
  async function invite() {
    const lease = captureOwnerLease();
    setError('');
    try {
      const result = await Share.share({ message: 'I’m using StrideOS to plan and log my training. https://strideosfitness.com/' });
      if (result.action === Share.sharedAction && ownerLeaseIsCurrent(lease)) {
        useOnboardingStore.getState().updateData({ profileChecklistSharedInvite: true });
      }
    } catch {
      setError('Could not open sharing. Try again.');
    }
  }
  return <SafeAreaView style={[styles.root, { backgroundColor: C.bg }]} edges={['top', 'bottom']}>
    <ScreenHeader eyebrow="STRIDEOS" title="Invite a friend" onBack={() => router.back()} />
    <View style={styles.content}>
      <Text style={{ color: C.textMuted }}>Share StrideOS with someone you train with.</Text>
      <Button label="Share invite link" onPress={() => { void invite(); }} />
      {error ? <Text accessibilityRole="alert" style={{ color: C.critical }}>{error}</Text> : null}
    </View>
  </SafeAreaView>;
}
const styles = StyleSheet.create({ root: { flex: 1 }, content: { gap: 15, padding: 20 } });
