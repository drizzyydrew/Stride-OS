import Button from '../ui/Button';
import { ReactNode, type Ref } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';

import OnboardingProgress from './OnboardingProgress';
import * as Haptics from 'expo-haptics';
import { colors }  from '../../theme/colors';
import { spacing } from '../../theme/spacing';
import { FontSize, FontWeight } from '../../theme/tokens';
import { ONBOARDING_TOTAL_STEPS } from '../../store/onboardingStore';
import { useFixedBackAction } from '../layout/NavigationEscape';

type Props = {
  displayStep?: number;
  scrollRef?: Ref<ScrollView>;
  accessory?: ReactNode;
  quickStart?: boolean;
  step:        number;      // 0 is Welcome. Review and build is the final step.
  title:       string;
  subtitle?:   string;
  children:    ReactNode;
  onNext:      () => void;
  onBack?:     () => void;  // undefined = hide back button (welcome screen)
  nextLabel?:  string;
  nextEnabled?: boolean;
  showSkip?:   boolean;
  onSkip?:     () => void;
};

export default function OnboardingShell({
  step,
  displayStep,
  scrollRef,
  accessory,
  quickStart = false,
  title,
  subtitle,
  children,
  onNext,
  onBack,
  nextLabel = 'Continue',
  nextEnabled = true,
  showSkip = false,
  onSkip,
}: Props) {
  const totalSteps = quickStart ? 3 : ONBOARDING_TOTAL_STEPS - 1;
  const shownStep = displayStep ?? (step >= 2 ? step + 2 : step);
  const fixedBack = useFixedBackAction(onBack);
  const showProgress = step > 0;


  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.kav}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* ── Top bar ─────────────────────────────────────────────── */}
        <View style={styles.topBar}>
          {onBack && !fixedBack ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.backBtn} hitSlop={12}>
              <Text style={styles.backText}>Back</Text>
            </Pressable>
          ) : (
            <View style={styles.backPlaceholder} />
          )}

          <Text style={styles.appName}>STRIDEOS</Text>

          {showSkip && onSkip ? (
            <Pressable onPress={onSkip} style={styles.skipBtn} hitSlop={12}>
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          ) : (
            <View style={styles.backPlaceholder} />
          )}
        </View>

        {/* ── Progress bar ─────────────────────────────────────────── */}
        {showProgress && (
          <OnboardingProgress step={shownStep} total={totalSteps} />
        )}

        {/* ── Scrollable content ───────────────────────────────────── */}
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
          <View style={styles.body}>{children}</View>
        </ScrollView>

        {/* ── Next button ──────────────────────────────────────────── */}
        <View style={styles.footer}>
          {accessory}
          <Button label={nextLabel} onPress={() => {
            if (step > 0) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            onNext();
          }} disabled={!nextEnabled} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex:            1,
    backgroundColor: colors.bg,
  },
  kav: {
    flex: 1,
  },
  topBar: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingVertical:   spacing.md,
  },
  backBtn: {
    width:  40,
    height: 40,
    alignItems:     'center',
    justifyContent: 'center',
  },
  backText: {
    color:      colors.text,
    fontSize:   22,
    fontWeight: FontWeight.bold,
  },
  backPlaceholder: {
    width: 40,
  },
  appName: {
    color:         colors.primary,
    fontSize:      11,
    fontWeight:    FontWeight.black,
    letterSpacing: 2,
  },
  skipBtn: {
    width:          40,
    alignItems:     'flex-end',
    justifyContent: 'center',
  },
  skipText: {
    color:    colors.textDim,
    fontSize: FontSize.sm,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.xl,
    paddingTop:        spacing.xl,
    paddingBottom:     spacing.xl,
  },
  title: {
    color:        colors.text,
    fontSize:     28,
    fontWeight:   FontWeight.black,
    lineHeight:   34,
    marginBottom: spacing.sm,
  },
  subtitle: {
    color:        colors.textMuted,
    fontSize:     FontSize.base,
    lineHeight:   22,
    marginBottom: spacing.xl,
  },
  body: {
    gap: spacing.xl,
  },
  footer: {
    padding:         spacing.xl,
    paddingBottom:   spacing.lg,
    borderTopWidth:  1,
    borderTopColor:  colors.border,
  },
  nextBtn: {
    backgroundColor: colors.primary,
    borderRadius:    12,
    minHeight:       52,
    justifyContent:  'center',
    paddingVertical: spacing.lg,
    alignItems:      'center',
  },
  nextBtnDisabled: {
    backgroundColor: colors.border,
  },
  nextText: {
    color:      colors.text,
    fontSize:   FontSize.base,
    fontWeight: FontWeight.bold,
  },
  nextTextDisabled: {
    color: colors.textSubtle,
  },
});
