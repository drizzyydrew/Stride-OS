import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../src/lib/localDataOwner';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { useColors } from '../../src/theme/useColors';

const questions = [
  { key: 'discoverySource', title: 'How did you hear about StrideOS?', choices: ['App Store', 'Instagram', 'TikTok', 'YouTube', 'Google or web search', 'AI search', 'Friend or family', 'Coach or run club', 'Podcast or newsletter', 'Other'] },
  { key: 'discoveryReason', title: 'What brought you here?', choices: ['Find a training plan', 'Track workouts', 'Train for a race', 'Build running and strength together', 'Recommended by someone', 'Just exploring'] },
  { key: 'discoveryGender', title: 'How do you describe your gender?', choices: ['Male', 'Female', 'Non-binary', 'Another identity', 'Prefer not to say'] },
] as const;

export default function DiscoveryScreen() {
  const { entry } = useLocalSearchParams<{ entry?: string }>();
  const colors = useColors();
  const [lease] = useState(captureOwnerLease);
  const [draft, setDraft] = useState(() => useOnboardingStore.getState().data);
  const [expanded, setExpanded] = useState<string | null>(null);
  function advance(skip: boolean) {
    if (!ownerLeaseIsCurrent(lease)) return;
    useOnboardingStore.getState().updateData({
      discoverySource: skip ? undefined : draft.discoverySource,
      discoveryReason: skip ? undefined : draft.discoveryReason,
      discoveryGender: skip ? undefined : draft.discoveryGender,
    });
    router.push({ pathname: '/onboarding/photo', params: { entry } } as never);
  }
  return <OnboardingShell step={1} displayStep={2} quickStart={entry === 'track'}
    title="How did you find us?" subtitle="All answers are optional. You can skip this step."
    onBack={() => router.back()} onNext={() => advance(false)} showSkip onSkip={() => advance(true)}>
    {questions.map(question => <View key={question.key} style={styles.question}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{question.title}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === question.key }}
        style={[styles.option, { borderColor: colors.border }]} onPress={() => setExpanded(expanded === question.key ? null : question.key)}>
        <Text style={{ color: colors.textMuted }}>{draft[question.key] || 'Select an option'}</Text>
      </Pressable>
      {expanded === question.key && question.choices.map(choice => <Pressable accessibilityRole="button" key={choice}
        style={[styles.option, { borderColor: colors.border }]} onPress={() => {
          setDraft(data => ({ ...data, [question.key]: choice })); setExpanded(null);
        }}><Text style={{ color: colors.text }}>{choice}</Text></Pressable>)}
    </View>)}
  </OnboardingShell>;
}
const styles = StyleSheet.create({
  question: { gap: 7 },
  option: { borderWidth: 1, borderRadius: 10, minHeight: 44, padding: 10, justifyContent: 'center' },
});
