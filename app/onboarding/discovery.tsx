import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../src/lib/localDataOwner';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import ChoiceDisclosure from '../../src/components/ui/ChoiceDisclosure';

const questions = [
  { key: 'discoverySource', title: 'How did you hear about StrideOS?', choices: ['App Store', 'Instagram', 'TikTok', 'YouTube', 'Google or web search', 'AI search', 'Friend or family', 'Coach or run club', 'Podcast or newsletter', 'Other'] },
  { key: 'discoveryReason', title: 'What brought you here?', choices: ['Find a training plan', 'Track workouts', 'Train for a race', 'Build running and strength together', 'Recommended by someone', 'Just exploring'] },
] as const;

export default function DiscoveryScreen() {
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const [lease] = useState(captureOwnerLease);
  const [draft, setDraft] = useState(() => useOnboardingStore.getState().data);
  function advance(skip: boolean) {
    if (!ownerLeaseIsCurrent(lease)) return;
    useOnboardingStore.getState().updateData({
      discoverySource: skip ? undefined : draft.discoverySource,
      discoveryReason: skip ? undefined : draft.discoveryReason,
    });
    router.push({ pathname: '/onboarding/photo', params: { entry } } as never);
  }
  return <OnboardingShell step={1} displayStep={entry === 'track' ? 2 : 3} quickStart={entry === 'track'}
    title="How did you find us?" subtitle="All answers are optional. You can skip this step."
    onBack={() => router.back()} onNext={() => advance(false)} showSkip onSkip={() => advance(true)}>
    {questions.map(question => <ChoiceDisclosure key={question.key} label={question.title}
      value={draft[question.key]} options={question.choices.map(choice => ({ value: choice, label: choice }))}
      onChange={choice => setDraft(data => ({ ...data, [question.key]: choice }))} />)}
  </OnboardingShell>;
}
