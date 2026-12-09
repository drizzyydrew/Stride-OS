import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useAuthStore } from '../../src/store/authStore';
import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import ChoiceDisclosure from '../../src/components/ui/ChoiceDisclosure';
import ProfileIdentityFields from '../../src/components/profile/profile-identity-fields';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { onboardingIdentityDraft } from '../../src/utils/onboardingIdentity';
import { profileIdentityPatch } from '../../src/utils/profileIdentity';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../src/lib/localDataOwner';
import { useColors } from '../../src/theme/useColors';

export default function IdentityScreen() {
  const C = useColors();
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const email = useAuthStore(s => s.session?.user.email);
  const data = useOnboardingStore(s => s.data);
  const updateData = useOnboardingStore(s => s.updateData);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const lease = useRef(captureOwnerLease());
  function canEdit() {
    lease.current ??= captureOwnerLease();
    if (ownerLeaseIsCurrent(lease.current)) return true;
    setError('Your account changed. Reopen setup before editing your details.');
    return false;
  }
  const draft = onboardingIdentityDraft(data);
  async function next() {
    if (busy.current || !canEdit()) return;
    const result = profileIdentityPatch(draft);
    if (!result.ok) { setError(result.error); return; }
    busy.current = true; setSaving(true);
    try {
      await updateData({ ...result.patch, identityConfigured: true });
      if (canEdit()) router.push({ pathname: entry === 'track' ? '/onboarding/discovery' : '/onboarding/physiology', params: { entry } } as never);
    } catch {
      setError('Your profile details could not be saved. Keep this screen open and retry.');
    } finally { busy.current = false; setSaving(false); }
  }
  function change(patch: Partial<typeof draft>) {
    if (busy.current || !canEdit()) return;
    setError('');
    void Promise.resolve(updateData({ ...patch, identityConfigured: true })).catch(() => {
      setError('Your profile details could not be saved. Use Continue to retry.');
    });
  }
  return <OnboardingShell step={1} quickStart={entry === 'track'} title="Tell us about yourself"
    subtitle="These details are optional. Choose whether your name, username, both or neither appear in the app."
    onBack={() => router.back()} onNext={() => { void next(); }} nextEnabled={!saving} nextLabel={saving ? 'Saving…' : 'Continue'}>
    <ProfileIdentityFields draft={draft} onChange={change} disabled={saving} />
    <ChoiceDisclosure label="How would you describe your gender? · Optional" value={data.discoveryGender}
      options={['Male', 'Female', 'Non-binary', 'Another identity', 'Prefer not to say'].map(value => ({ value, label: value }))}
      onChange={discoveryGender => { if (canEdit()) updateData({ discoveryGender, sex: discoveryGender === 'Male' ? 'male' : discoveryGender === 'Female' ? 'female' : discoveryGender === 'Non-binary' ? 'non_binary' : 'prefer_not_to_say' }); }} />
    {email ? <Text style={{ color: C.textMuted }}>Account email · {email}</Text> : null}
    <Text style={{ color: C.textMuted }}>Phone number · Optional</Text>
    <TextInput accessibilityLabel="Phone number, optional" value={data.phoneNumber ?? ''} onChangeText={phoneNumber => {
      if (canEdit()) updateData({ phoneNumber });
    }} keyboardType="phone-pad" autoComplete="tel" maxLength={30} editable={!saving}
      style={[styles.input, { color: C.text, borderColor: C.border, backgroundColor: C.card }]} />
    <Text style={{ color: C.textMuted }}>Adding a number does not opt you into texts.</Text>
    {error ? <Text accessibilityRole="alert" style={{ color: C.critical }}>{error}</Text> : null}
  </OnboardingShell>;
}

const styles = StyleSheet.create({ input: { borderWidth: 1, borderRadius: 10, minHeight: 46, paddingHorizontal: 12 } });
