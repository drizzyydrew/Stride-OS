import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useState } from 'react';

import OnboardingShell from '../../src/components/onboarding/OnboardingShell';
import { useOnboardingStore } from '../../src/store/onboardingStore';
import { colors }  from '../../src/theme/colors';
import { spacing } from '../../src/theme/spacing';
import { FontSize, FontWeight } from '../../src/theme/tokens';
import type { TrainingStyle } from '../../src/store/onboardingStore';

const STYLE_OPTIONS: {
  key:    TrainingStyle;
  label:  string;
  desc:   string;
}[] = [
  { key: 'base_only', label: 'Easy and steady', desc: 'Keep the effort comfortable.' },
  { key: 'polarized', label: 'Mostly easy, some hard', desc: 'Keep most days easy and save hard efforts for a few sessions.' },
  { key: 'threshold', label: 'Steady hard efforts', desc: 'Practice holding a challenging pace.' },
  { key: 'mixed', label: 'A mix of efforts', desc: 'Blend easy, moderate, and hard sessions.' },
];

export default function StyleScreen() {
  const { data, updateData } = useOnboardingStore();
  const [style, setStyle] = useState<TrainingStyle | 'default'>(data.trainingStyle);

  function handleNext() {
    updateData({ trainingStyle: style === 'default' ? 'mixed' : style });
    router.push('/onboarding/cross-training' as never);
  }

  return (
    <OnboardingShell
      step={9} displayStep={13}
      title="How do you like to train?"
      showSkip onSkip={() => router.push('/onboarding/cross-training')}
      onNext={handleNext}
      onBack={() => router.back()}
    >
      <View style={s.options}>
        {[...STYLE_OPTIONS, { key: 'default' as const, label: 'Dude, I don’t know', desc: 'Use the standard mix and start at your level.' }].map(opt => {
          const active = style === opt.key;
          return (
            <Pressable
              key={opt.key}
              style={[s.card, active && s.cardActive]}
              onPress={() => setStyle(opt.key)}
            >
              <View style={s.header}>
                <View style={[s.dot, active && s.dotActive]} />
                <View style={s.titleGroup}>
                  <Text style={[s.label, active && s.labelActive]}>{opt.label}</Text>
                  <Text style={s.desc}>{opt.desc}</Text>
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

    </OnboardingShell>
  );
}

const s = StyleSheet.create({
  options: {
    gap: spacing.sm,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius:    12,
    padding:         spacing.md,
    borderWidth:     1,
    borderColor:     colors.border,
    gap:             spacing.sm,
  },
  cardActive: {
    backgroundColor: colors.primaryDim,
    borderColor:     colors.primary,
  },
  header: {
    flexDirection: 'row',
    alignItems:    'center',
    gap:           spacing.sm,
  },
  dot: {
    width:           16,
    height:          16,
    borderRadius:    8,
    borderWidth:     2,
    borderColor:     colors.border,
    backgroundColor: 'transparent',
  },
  dotActive: {
    borderColor:     colors.primary,
    backgroundColor: colors.primary,
  },
  titleGroup: {
    flex: 1,
    gap:  2,
  },
  label: {
    color:      colors.text,
    fontSize:   FontSize.base,
    fontWeight: FontWeight.bold,
  },
  labelActive: {
    color: colors.primary,
  },
  desc: {
    color:    colors.textMuted,
    fontSize: FontSize.xs,
  },
  detail: {
    color:      colors.textSubtle,
    fontSize:   FontSize.xs,
    lineHeight: 18,
    paddingLeft: 28,
  },
  note: {
    color:      colors.textMuted,
    fontSize:   FontSize.xs,
    lineHeight: 18,
  },
});
