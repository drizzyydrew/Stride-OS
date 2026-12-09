import { useState } from 'react';
import { Alert, Image, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import { prepareProfilePhoto, ProfilePhotoSizeError } from '../../src/lib/profilePhoto';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../src/lib/localDataOwner';
import { useOnboardingStore } from '../../src/store/onboardingStore';

export default function OnboardingPhotoScreen() {
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const [lease] = useState(captureOwnerLease);
  const [picking, setPicking] = useState(false);
  const uri = useOnboardingStore(s => s.data.profilePhotoUri);
  const quick = entry === 'track';
  function advance() {
    if (!ownerLeaseIsCurrent(lease)) return;
    if (quick) router.push({ pathname: '/onboarding/complete', params: { entry } });
    else router.push('/onboarding/goal');
  }
  async function pick(source: 'camera' | 'photos' | 'files') {
    if (picking || !ownerLeaseIsCurrent(lease)) return;
    setPicking(true);
    try {
      let chosen: string | undefined;
      if (source === 'files') {
        const result = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true });
        if (!result.canceled) chosen = result.assets[0]?.uri;
      } else {
        if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
          Alert.alert('Camera access is off', 'Choose a photo or a file instead, or allow Camera in Settings.');
          return;
        }
        const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 };
        const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
        if (!result.canceled) chosen = result.assets[0]?.uri;
      }
      if (!chosen || !ownerLeaseIsCurrent(lease)) return;
      const destination = prepareProfilePhoto(chosen);
      if (!ownerLeaseIsCurrent(lease)) {
        if (Platform.OS !== 'web') new File(destination).delete();
        return;
      }
      useOnboardingStore.getState().updateData({ profilePhotoUri: destination });
      if (Platform.OS !== 'web' && uri?.startsWith(destination.slice(0, destination.lastIndexOf('/') + 1) + 'avatar-')) {
        try { new File(uri).delete(); } catch {}
      }
    } catch (error) {
      if (!ownerLeaseIsCurrent(lease)) return;
      if (error instanceof ProfilePhotoSizeError) Alert.alert('Choose a smaller photo', error.message);
      else Alert.alert('Photo could not be added', 'Try a different image or continue without a photo.');
    } finally { setPicking(false); }
  }
  function openPicker() {
    Alert.alert('Add a photo', 'Choose a source for your profile photo.', [
      { text: 'Camera', onPress: () => { void pick('camera'); } },
      { text: 'Photos', onPress: () => { void pick('photos'); } },
      { text: 'Files', onPress: () => { void pick('files'); } },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }
  return <OnboardingShell step={1} displayStep={quick ? 3 : 4} quickStart={quick} title="Put a face to your pace."
    subtitle="Add a photo now or come back in Profile." onBack={() => router.back()} onNext={advance} showSkip onSkip={advance} nextEnabled={!picking}>
    <Animated.View entering={FadeInDown.duration(320).reduceMotion(ReduceMotion.System)} style={styles.picture}>
      <Pressable accessibilityRole="button" accessibilityLabel={uri ? 'Change profile photo' : 'Add a profile photo'}
        style={styles.press} onPress={openPicker} disabled={picking}>
        {uri ? <Image source={{ uri }} style={styles.image} resizeMode="cover" /> : <Ionicons name="camera-outline" size={78} color="#dcc0a7" /> }
        <Text style={styles.plus}>+</Text>
      </Pressable>
    </Animated.View>
    <Text style={styles.note}>Camera, Photos, or Files</Text>
  </OnboardingShell>;
}

const styles = StyleSheet.create({
  picture: { alignSelf: 'center', width: 146, height: 146, borderWidth: 1, borderColor: '#766651', borderRadius: 35, backgroundColor: '#28251e' },
  press: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '92%', height: '92%', borderRadius: 29 },
  plus: { position: 'absolute', bottom: 4, right: 4, width: 42, height: 42, borderRadius: 21, textAlign: 'center', lineHeight: 42,
    fontSize: 24, color: '#232c22', backgroundColor: '#bfd0b0', fontWeight: '700' },
  note: { textAlign: 'center', color: '#a89b8d' },
});
