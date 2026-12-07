import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import Animated, {
  Easing, Extrapolation, cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useColors } from '../../theme/useColors';
import Button from '../ui/Button';

const DURATION_MS = 8000;
const ART_START_MS = 460;
const ART_END_MS = 7540;
const SCENE_COLOR = '#131819';

export default function FuelPlanCelebration({
  previous, result, onComplete,
}: { previous: ReactNode; result: ReactNode; onComplete: () => void }) {
  const C = useColors();
  const elapsed = useSharedValue(0);
  const player = useVideoPlayer(require('../../../assets/hydration/fuel-plan-shoe.mp4'), instance => {
    instance.muted = true;
    instance.loop = false;
    instance.audioMixingMode = 'mixWithOthers';
  });

  useEffect(() => {
    elapsed.value = withTiming(DURATION_MS, { duration: DURATION_MS, easing: Easing.linear }, finished => {
      if (finished) scheduleOnRN(onComplete);
    });
    const playback = setTimeout(() => player.play(), ART_START_MS);
    return () => {
      cancelAnimation(elapsed);
      clearTimeout(playback);
    };
  }, [elapsed, onComplete, player]);

  const beforeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(elapsed.value, [0, 220], [1, 0], Extrapolation.CLAMP),
  }));
  const sceneStyle = useAnimatedStyle(() => ({
    opacity: interpolate(elapsed.value, [220, ART_START_MS, ART_END_MS, 7760], [0, 1, 1, 0], Extrapolation.CLAMP),
  }));
  const resultStyle = useAnimatedStyle(() => ({
    opacity: interpolate(elapsed.value, [7760, DURATION_MS], [0, 1], Extrapolation.CLAMP),
  }));

  return (
    <View style={[styles.root, { backgroundColor: C.bg }]}>
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, beforeStyle]}>
        {previous}
      </Animated.View>
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, styles.scene, sceneStyle]}>
        <Text style={styles.heading}>Building your fuel plan</Text>
        <VideoView
          player={player}
          nativeControls={false}
          fullscreenOptions={{ enable: false }}
          allowsPictureInPicture={false}
          surfaceType="textureView"
          contentFit="contain"
          style={styles.art}
        />
      </Animated.View>
      <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, resultStyle]}>
        {result}
      </Animated.View>
      <View style={styles.actions}>
        <Button label="View plan now" onPress={onComplete} variant="secondary" style={{ backgroundColor: C.card }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scene: { backgroundColor: SCENE_COLOR, justifyContent: 'center', padding: 18, gap: 20 },
  heading: { color: '#f1ece2', fontSize: 28, fontFamily: 'CormorantGaramond_700Bold', textAlign: 'center' },
  art: { width: '100%', aspectRatio: 1.5, alignSelf: 'center', maxWidth: 580 },
  actions: { position: 'absolute', bottom: 16, alignSelf: 'center' },
});
