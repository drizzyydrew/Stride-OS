import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

const reveal = FadeIn.duration(140).reduceMotion(ReduceMotion.System);
const conceal = FadeOut.duration(120).reduceMotion(ReduceMotion.System);

export default function DisclosureBody({
  open, children, style,
}: { open: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  if (!open) return null;
  return <Animated.View entering={reveal} exiting={conceal} style={style}>{children}</Animated.View>;
}
