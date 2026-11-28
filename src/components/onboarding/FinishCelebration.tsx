import { useEffect } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import Button from '../ui/Button';
import { FINISH_RUNNER, STRIDEOS_LOCKUP } from './onboardingIllustrations';

const tapeBreak = 1115;
const logoZoom = 3020;
const finishAt = 5620;
const palette = ['#8b927c', '#dcc0a7', '#6e9ab6', '#f1ece2'];
const timeCurve = [0, 300, 1100, 1395, 1725, 2000, 2325, 2620, 2950];

function Confetti({ index, time, width, height }: { index: number; time: SharedValue<number>; width: number; height: number }) {
  const delay = 1115 + (index * 139) % 650;
  const duration = 1500 + (index * 83) % 600;
  const fall = useAnimatedStyle(() => {
    const fraction = Math.max(0, Math.min(1, (time.value - delay) / duration));
    return { opacity: interpolate(fraction, [0, 0.08, 0.76, 1], [0, 0.95, 0.95, 0]),
      transform: [{ translateY: fraction * (height + 24) },
        { translateX: fraction * ((index * 61) % 116 - 58) },
        { rotate: `${fraction * (index % 2 ? -530 : 530)}deg` }] };
  });
  return <Animated.View style={[styles.confetti, { left: width * ((index * 47) % 100) / 100,
    backgroundColor: palette[index % palette.length], width: 4 + (index * 7) % 6 }, fall]} />;
}

export default function FinishCelebration({ enter }: { enter: () => void }) {
  const reduceMotion = useReducedMotion();
  const time = useSharedValue(0);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sceneWidth = Math.min(194, width * 0.54);
  const sceneHeight = sceneWidth * 211 / 195;
  const logoWidth = Math.min(190, width * 0.48);

  useEffect(() => {
    time.value = withTiming(reduceMotion ? 5260 : finishAt, { duration: reduceMotion ? 0 : finishAt, easing: Easing.linear });
    const haptic = setTimeout(() => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); }, reduceMotion ? 0 : tapeBreak);
    const done = setTimeout(enter, reduceMotion ? 2100 : finishAt);
    return () => { clearTimeout(haptic); clearTimeout(done); };
  }, [enter, reduceMotion, time]);

  const runner = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [0, 220, logoZoom, 4120], [0.38, 1, 1, 0.96], 'clamp'),
    transform: [
      { translateY: interpolate(time.value, timeCurve, [8, 6, 0, -29, 0, -25, 0, -22, 0], 'clamp') },
      { scale: interpolate(time.value, [0, 1060, logoZoom, 4100], [0.56, 1, 1, logoWidth / (sceneWidth * 50 / 195)], 'clamp') },
    ],
  }));
  const leftTape = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [0, tapeBreak, 2200], [0.96, 0.96, 0], 'clamp'),
    transform: [{ rotate: `${interpolate(time.value, [tapeBreak, 2200], [0, -36], 'clamp')}deg` },
      { translateX: interpolate(time.value, [tapeBreak, 2200], [0, -45], 'clamp') }],
  }));
  const rightTape = useAnimatedStyle(() => ({
    opacity: interpolate(time.value, [0, tapeBreak, 2200], [0.96, 0.96, 0], 'clamp'),
    transform: [{ rotate: `${interpolate(time.value, [tapeBreak, 2200], [0, 36], 'clamp')}deg` },
      { translateX: interpolate(time.value, [tapeBreak, 2200], [0, 45], 'clamp') }],
  }));
  const splash = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 1 : interpolate(time.value, [3930, 4100], [0, 1], 'clamp'),
  }));
  const mark = useAnimatedStyle(() => ({
    opacity: reduceMotion ? 1 : interpolate(time.value, [5260, finishAt], [1, 0], 'clamp'),
  }));

  return <View style={styles.screen} accessibilityViewIsModal>
    {!reduceMotion && <>
      <Text accessibilityRole="header" style={[styles.title, { top: insets.top + 44 }]}>Onboarding complete</Text>
      <View pointerEvents="none" style={styles.stage}>
        <Animated.View style={[{ width: sceneWidth, height: sceneHeight }, runner]}>
          <SvgXml xml={FINISH_RUNNER} width="100%" height="100%" />
        </Animated.View>
        <View style={styles.tapes}>
          <Animated.View style={[styles.tape, leftTape]} />
          <Animated.View style={[styles.tape, rightTape]} />
        </View>
      </View>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
        {Array.from({ length: 24 }, (_, index) => <Confetti key={index} index={index} time={time} width={width} height={height} />)}
      </View>
    </>}
    <Animated.View pointerEvents="none" style={[styles.splash, splash]}>
      <Animated.View accessible accessibilityLabel="StrideOS" style={mark}>
        <SvgXml xml={STRIDEOS_LOCKUP} width={logoWidth} height={logoWidth * 52 / 94} />
      </Animated.View>
    </Animated.View>
    <View style={[styles.footer, { bottom: insets.bottom + 10 }]}>
      <Button label="Enter app" size="sm" variant="tertiary" onPress={enter} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#191812', overflow: 'hidden' },
  title: { position: 'absolute', left: 0, right: 0, textAlign: 'center', color: '#bfd0b0', fontWeight: '800',
    textTransform: 'uppercase', fontSize: 13, letterSpacing: 2, zIndex: 1 },
  stage: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  tapes: { position: 'absolute', top: '55%', left: 0, right: 0, flexDirection: 'row' },
  tape: { flex: 1, height: 4, backgroundColor: '#dcc0a7' },
  confetti: { position: 'absolute', top: -14, height: 8, borderRadius: 1 },
  splash: { ...StyleSheet.absoluteFill, backgroundColor: '#101110', alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  footer: { alignSelf: 'center', position: 'absolute', zIndex: 3 },
});
