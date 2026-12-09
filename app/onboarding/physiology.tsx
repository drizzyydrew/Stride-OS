import { Text } from 'react-native';
import ChoiceDisclosure from '../../src/components/ui/ChoiceDisclosure';
import { router } from 'expo-router';
import { useState } from 'react';
import ProfileMeasurementFields, { type MeasurementSave } from '../../src/components/profile/profile-measurement-fields';
import { ageFromDateOfBirth, profileAge } from '../../src/utils/profileMeasurements';
import { userEnteredWeightPatch } from '../../src/utils/profilePower';
import { captureOwnerLease, getLocalDataOwner, ownerLeaseIsCurrent } from '../../src/lib/localDataOwner';
import { useProfileStore } from '../../src/store/profileStore';
import { useSettingsStore } from '../../src/store/settingsStore';

import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { colors }  from '../../src/theme/colors';

export default function PhysiologyScreen() {
  const { data, updateData, setUserWeight } = useOnboardingStore();
  const [dateOfBirth, setDateOfBirth] = useState(data.dateOfBirth);
  const age = profileAge({ age: data.age, dateOfBirth });
  const units = useSettingsStore(s => s.units);
  const [heightCm, setHeightCm] = useState(data.heightCm);
  const [weightKg, setWeightKg] = useState(data.weightKg);
  const [weightEdited, setWeightEdited] = useState(false);
  const [error, setError] = useState('');
  function captureGuard() {
    const lease = captureOwnerLease(); const boundary = getLocalDataOwner();
    const generation = boundary?.accessGeneration;
    const initial = useProfileStore.getState();
    const id = initial.activeAthleteId; const createdAt = initial.profiles[id]?.createdAt;
    return () => (lease ? ownerLeaseIsCurrent(lease) : !captureOwnerLease() && boundary?.accessGeneration === generation)
      && useProfileStore.getState().activeAthleteId === id && useProfileStore.getState().profiles[id]?.createdAt === createdAt;
  }
  const [setupCurrent] = useState(() => captureGuard());

  function createMeasurementSave(): MeasurementSave {
    const current = captureGuard();
    return async draft => {
      if (!current()) return { status: 'account-changed', message: 'Your account or athlete changed. Reopen setup.' };
      if (!draft.changed) return { status: 'unchanged', message: '' };
      if (draft.field === 'dateOfBirth') {
        const nextAge = typeof draft.value === 'string' ? ageFromDateOfBirth(draft.value) : null;
        if (draft.value !== null && nextAge == null) return { status: 'invalid', message: 'Choose a valid date of birth.' };
        setDateOfBirth(draft.value as string | null);
      } else if (draft.field === 'heightCm') {
        if (typeof draft.value !== 'number' || !Number.isFinite(draft.value) || draft.value <= 90 || draft.value >= 245) return { status: 'invalid', message: 'Choose a height between 90 and 245 cm.' };
        setHeightCm(draft.value);
      } else {
        if (typeof draft.value !== 'number' || !userEnteredWeightPatch(draft.value)) return { status: 'invalid', message: 'Choose a weight between 20 and 300 kg.' };
        setWeightEdited(true); setWeightKg(draft.value);
      }
      return { status: 'saved', message: '' };
    };
  }


  function handleNext() {
    if (!setupCurrent()) { setError('Your account or athlete changed. Reopen setup before continuing.'); return; }
    updateData({
      age,
      dateOfBirth,
      heightCm,
      hrMaxManual: false,
    });
    if (weightEdited) setUserWeight(weightKg);
    router.push('/onboarding/discovery');
  }

  return (
    <OnboardingShell step={1} displayStep={2} title="Tell us about yourself" subtitle="Your measurements and preferred units."
      onNext={handleNext} onBack={() => router.back()} showSkip onSkip={() => router.push('/onboarding/discovery')}
      nextEnabled={age >= 14}>
      <ChoiceDisclosure label="Units" value={units} options={[{ value: 'imperial', label: 'Miles · pounds' }, { value: 'metric', label: 'Kilometers · kilograms' }]}
        onChange={useSettingsStore.getState().setUnits} />
      <ProfileMeasurementFields values={{ age: data.age, dateOfBirth, heightCm, weightKg }} units={units} createSave={createMeasurementSave} />
      {error ? <Text accessibilityRole="alert" style={{ color: colors.primary }}>{error}</Text> : null}
    </OnboardingShell>
  );
}
