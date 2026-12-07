import { useEffect, useRef, useState } from 'react';
import { Image, Keyboard, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Button, Host, Text as NativeText } from '@expo/ui';

import type { AthleteProfile } from '../../types/athlete';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../lib/localDataOwner';
import { useProfileStore } from '../../store/profileStore';
import { useOnboardingStore } from '../../store/onboardingStore';
import { useAthleteStore } from '../../store/athleteStore';
import { useThemeMode } from '../../store/themeStore';
import { useColors } from '../../theme/useColors';
import { getProfileIdentity, type ProfileIdentityDraft } from '../../utils/profileIdentity';
import ProfileIdentityFields from './profile-identity-fields';
import { saveProfileIdentity } from '../../lib/profileIdentityEditing';
import { prepareProfilePhoto } from '../../lib/profilePhoto';

export default function ProfileIdentityEditor({ profile }: { profile: AthleteProfile }) {
  const C = useColors();
  const mode = useThemeMode();
  const initial = getProfileIdentity(profile);
  const { fontScale } = useWindowDimensions();
  const [draft, setDraft] = useState<ProfileIdentityDraft>(() => ({
    firstName: initial.firstName, lastName: initial.lastName, username: initial.username,
    showName: initial.showName, showUsername: initial.showUsername,
  }));
  const [lease] = useState(captureOwnerLease);
  const savedPhoto = useOnboardingStore(state => state.data.profilePhotoUri);
  const [photoDraft, setPhotoDraft] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const photo = photoDraft ?? savedPhoto;
  const photoCopy = useRef<{ source: string; uri: string } | null>(null);
  const photoPickerActive = useRef(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const disabled = saving || picking || !ownerLeaseIsCurrent(lease);

  async function choosePhoto() {
    if (photoPickerActive.current || busy.current || !ownerLeaseIsCurrent(lease)) return;
    const isCurrent = () => {
      const active = useProfileStore.getState().getActiveProfile();
      return mounted.current && ownerLeaseIsCurrent(lease) && active?.athleteId === profile.athleteId
        && active.createdAt === profile.createdAt;
    };
    if (!isCurrent()) return;
    photoPickerActive.current = true;
    setPicking(true);
    Keyboard.dismiss();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
        base64: Platform.OS === 'web',
      });
      if (!isCurrent() || result.canceled) return;
      const asset = result.assets[0];
      const selection = Platform.OS === 'web'
        ? asset?.base64 ? 'data:image/jpeg;base64,' + asset.base64 : undefined
        : asset?.uri;
      if (!selection) throw new Error('Photo unavailable');
      setPhotoDraft(selection);
      setMessage('');
    } catch {
      if (isCurrent()) {
        setError(true);
        setMessage('Could not open that photo. Choose another image and try again.');
      }
    } finally {
      photoPickerActive.current = false;
      if (mounted.current) setPicking(false);
    }
  }
  function change(patch: Partial<ProfileIdentityDraft>) {
    if (busy.current) return;
    setDraft(value => ({ ...value, ...patch }));
    setMessage('');
  }
  async function save() {
    if (busy.current || photoPickerActive.current) return;
    busy.current = true; setSaving(true); setMessage('');
    try {
      const result = await saveProfileIdentity(draft, profile, {
        ownerIsCurrent: () => ownerLeaseIsCurrent(lease),
        activeProfile: () => useProfileStore.getState().getActiveProfile(),
        writeProfile: (id, patch) => useProfileStore.getState().updateProfile(id, patch),
        writeLegacyNames: [
          name => useOnboardingStore.getState().updateData({ name }),
          name => useAthleteStore.getState().setAthleteName(name || 'Athlete'),
        ],
        writePhoto: photoDraft ? () => {
          if (photoCopy.current?.source !== photoDraft) {
            photoCopy.current = { source: photoDraft, uri: prepareProfilePhoto(photoDraft) };
          }
          return useOnboardingStore.getState().updateData({ profilePhotoUri: photoCopy.current.uri });
        } : undefined,
      });
      if (!mounted.current) return;
      setError(result.status !== 'saved'); setMessage(result.message);
      if (result.status === 'saved') {
        setDraft({ firstName: result.patch.firstName, lastName: result.patch.lastName,
          username: result.patch.username, showName: result.patch.showName, showUsername: result.patch.showUsername });
        setPhotoDraft(null);
        photoCopy.current = null;
        Keyboard.dismiss();
      }
    } finally {
      busy.current = false;
      if (mounted.current) setSaving(false);
    }
  }
  return <View style={s.root}>
    <Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Change profile photo' : 'Add profile photo'}
      accessibilityState={{ disabled, busy: picking }} disabled={disabled} onPress={() => { void choosePhoto(); }}
      style={({ pressed }) => [s.photoButton, pressed && { opacity: 0.75 }]}>
      <View style={[s.avatar, { backgroundColor: C.primaryDim, borderColor: C.border }]}>
        {photo ? <Image source={{ uri: photo }} style={s.image} />
          : <Text style={[s.initials, { color: C.text }]}>{initial.initials}</Text>}
      </View>
      <Text style={[s.photoAction, { color: C.text }]}>
        {picking ? 'Opening Photos…' : photo ? 'Change photo' : 'Add profile photo'}
      </Text>
    </Pressable>
    <ProfileIdentityFields draft={draft} onChange={change} disabled={disabled} grouped />
    <Host matchContents={{ vertical: true }} colorScheme={mode} seedColor={C.primary} style={{ width: '100%', minHeight: 44 }}>
      <Button label={saving ? 'Saving profile changes' : 'Save changes'} onPress={() => { void save(); }} disabled={disabled} variant="filled" style={{ paddingVertical: 12 }}>
        <NativeText textStyle={{ color: C.onPrimary, fontSize: 16 * fontScale, fontWeight: '600' }}>{saving ? 'Saving…' : 'Save changes'}</NativeText>
      </Button>
    </Host>
    {message ? <Text accessibilityRole={error ? 'alert' : undefined} accessibilityLiveRegion={error ? 'assertive' : 'polite'} selectable style={[s.copy, { color: error ? C.critical : C.textMuted }]}>{message}</Text> : null}
  </View>;
}

const s = StyleSheet.create({
  root: { gap: 16 },
  photoButton: { alignSelf: 'center', alignItems: 'center', gap: 8, padding: 8 },
  avatar: { width: 72, height: 72, borderRadius: 36, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%', borderRadius: 36 },
  initials: { fontSize: 22, fontWeight: '700' },
  photoAction: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  copy: { fontSize: 13, lineHeight: 20 },
});
