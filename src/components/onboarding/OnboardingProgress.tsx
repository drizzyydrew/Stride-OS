import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { PROGRESS_RUNNER, PROGRESS_RUNNER_STRIDE } from './onboardingIllustrations';

export default function OnboardingProgress({ step, total }: { step: number; total: number }) {
  const [width, setWidth] = useState(0);
  const progress = (step - 1) / total;
  const percent = Math.round(progress * 100);
  const reduced = useReducedMotion();
  const previous = Math.max(0, (step - 2) / total);
  const movement = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    movement.value = withTiming(1, { duration: reduced ? 0 : 660, easing: Easing.linear });
  }, [movement, reduced]);
  const runner = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(movement.value, [0, 1], [previous, progress]) * width - 10 },
      { translateY: Math.abs(Math.sin(movement.value * 3 * Math.PI)) * -4 },
      { rotate: `${Math.sin(movement.value * 4 * Math.PI) * 12}deg` }],
  }));
  const stride = useAnimatedStyle(() => ({
    opacity: movement.value > 0.08 && movement.value < 0.93 && Math.sin(movement.value * 6 * Math.PI) > 0 ? 1 : 0,
  }));
  const fill = useAnimatedStyle(() => ({ width: interpolate(movement.value, [0, 1], [previous, progress]) * width }));
  return <View style={styles.wrap} accessible accessibilityRole="progressbar" accessibilityLabel="Onboarding progress"
    accessibilityValue={{ min: 0, max: 100, now: percent, text: `Step ${step} of ${total}, ${percent}%` }}>
    <View style={styles.labels}><Text style={styles.label}>Step {step} of {total}</Text><Text style={styles.label}>{percent}%</Text></View>
    <View style={styles.trackArea} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.track}><Animated.View style={[styles.fill, fill]} /></View>
      <Animated.View style={[styles.runner, runner]}><SvgXml xml={PROGRESS_RUNNER} width={37} height={37} />
        <Animated.View style={[styles.pose, stride]}><SvgXml xml={PROGRESS_RUNNER_STRIDE} width={37} height={37} /></Animated.View>
      </Animated.View>
      <Ionicons name="flag" size={16} style={styles.flag} color="#acbea2" />
    </View>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { gap: 4, paddingHorizontal: 23, paddingBottom: 11 },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: '#c4b6a6', fontSize: 12, fontWeight: '700' },
  trackArea: { height: 40, marginHorizontal: 7 },
  track: { position: 'absolute', bottom: 1, left: 0, right: 0, height: 5, backgroundColor: '#4d4438', borderRadius: 4 },
  fill: { height: '100%', backgroundColor: '#bfd0b0', borderRadius: 4 },
  runner: { position: 'absolute', bottom: 3, left: 0 },
  pose: { ...StyleSheet.absoluteFill, backgroundColor: '#171612' },
  flag: { position: 'absolute', bottom: 11, right: -8 },
});
