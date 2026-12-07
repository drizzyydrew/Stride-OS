import { useEffect } from 'react';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { colors } from '../../theme/colors';
import { radiusTokens } from '../../theme/tokens';

type Props = {
  progress:    number;   // 0–1
  color:       string;
  height?:     number;
  trackColor?: string;
  style?:      ViewStyle;
  label?:      string;
  valueText?:  string;
  animated?:   boolean;
};

export default function ProgressBar({ progress, color, height = 6, trackColor, style, label, valueText, animated = false }: Props) {
  const value = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const fill = `${value * 100}%` as `${number}%`;
  return (
    <View
      accessible={Boolean(label)}
      accessibilityRole={label ? 'progressbar' : undefined}
      accessibilityLabel={label}
      accessibilityValue={label ? { min: 0, now: Math.round(value * 100), max: 100, text: valueText } : undefined}
      style={[
        styles.track,
        { height, backgroundColor: trackColor ?? colors.border, borderRadius: radiusTokens.pill },
        style,
      ]}
    >
      {animated ? <ProgressFill value={value} color={color} height={height} />
        : <View style={{ width: fill, height, backgroundColor: color, borderRadius: radiusTokens.pill }} />}
    </View>
  );
}

function ProgressFill({ value, color, height }: { value: number; color: string; height: number }) {
  const progress = useSharedValue(value);
  useEffect(() => {
    progress.value = withTiming(value, { duration: 240, reduceMotion: ReduceMotion.System });
  }, [progress, value]);
  const fill = useAnimatedStyle(() => ({ width: (progress.value * 100 + '%') as `${number}%` }));
  return <Animated.View style={[{ height, backgroundColor: color, borderRadius: radiusTokens.pill }, fill]} />;
}

const styles = StyleSheet.create({
  track: {
    overflow: 'hidden',
  },
});
