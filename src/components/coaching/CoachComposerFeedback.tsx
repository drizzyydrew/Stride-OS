import MaskedView from '@react-native-masked-view/masked-view';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, FadeInUp, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withRepeat, withTiming, type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from '../../theme/useColors';

const hintEntry = FadeInUp.duration(180).reduceMotion(ReduceMotion.System);
const micHint = 'Press and hold to activate microphone.';

export function CoachMicControl({ disabled, recording, start, stop }: {
  disabled: boolean; recording: boolean; start: () => void; stop: () => void;
}) {
  const C = useColors();
  const [showHint, setShowHint] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function activate() {
    clearTimeout(timer.current);
    setShowHint(false);
    start();
  }

  function prompt() {
    clearTimeout(timer.current);
    setShowHint(true);
    AccessibilityInfo.announceForAccessibility(micHint);
    timer.current = setTimeout(() => setShowHint(false), 3500);
  }

  return (
    <View style={styles.micAnchor}>
      {showHint && !disabled && !recording ? (
        <Animated.View entering={hintEntry} pointerEvents="none" accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.hint, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[styles.hintText, { color: C.text }]}>{micHint}</Text>
          <View style={[styles.tail, { backgroundColor: C.card, borderColor: C.border }]} />
        </Animated.View>
      ) : null}
      <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Stop recording' : 'Microphone'}
        accessibilityHint={recording ? 'Keeps the words in your message' : 'Press and hold to start voice input'}
        accessibilityActions={recording ? undefined : [{ name: 'startVoiceInput', label: 'Start voice input' }]}
        onAccessibilityAction={event => {
          if (!disabled && event.nativeEvent.actionName === 'startVoiceInput') activate();
        }}
        disabled={disabled} onPress={recording ? stop : prompt}
        delayLongPress={450} onLongPress={recording ? undefined : activate}
        style={({ pressed }) => [styles.mic, {
          backgroundColor: pressed || recording ? C.cardAlt : C.card,
          borderColor: recording ? C.warning : C.border,
          opacity: disabled ? 0.45 : 1,
        }]}>
        <Ionicons name={recording ? 'stop' : 'mic-outline'} size={20} color={recording ? C.warning : C.text} />
      </Pressable>
    </View>
  );
}

const barHeights = [7, 12, 19, 11, 24, 15, 22, 12, 17, 8];

function WaveBar({ height, index, level }: { height: number; index: number; level: SharedValue<number> }) {
  const C = useColors();
  const reduced = useReducedMotion();
  const style = useAnimatedStyle(() => ({
    transform: [{ scaleY: reduced ? 0.66 : 0.27 + level.value * (0.9 - (index % 3) * 0.12) }],
  }));
  return <Animated.View style={[styles.bar, { height, backgroundColor: C.primary }, style]} />;
}

export function CoachRecordingStatus({ elapsed, level, discard }: {
  elapsed: number; level: SharedValue<number>; discard: () => void;
}) {
  const C = useColors();
  const time = Math.floor(elapsed / 60) + ':' + String(elapsed % 60).padStart(2, '0');
  return (
    <View style={styles.recordRow}>
      <View style={[styles.dot, { backgroundColor: C.warning }]} />
      <Text accessibilityLiveRegion="polite" style={[styles.recordLabel, { color: C.text }]}>Recording</Text>
      <View style={styles.wave} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {barHeights.map((height, index) => <WaveBar key={index} height={height} index={index} level={level} />)}
      </View>
      <Text style={[styles.time, { color: C.textMuted }]}>{time}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Discard this recording" onPress={discard} style={styles.discard}>
        <Text style={{ color: C.primary, fontWeight: '700', fontSize: 12 }}>Discard</Text>
      </Pressable>
    </View>
  );
}

export function CoachChatStatus({ label, outgoing = false }: { label: string; outgoing?: boolean }) {
  const C = useColors();
  const reduced = useReducedMotion();
  const animate = !reduced && Platform.OS !== 'web';
  const [width, setWidth] = useState(0);
  const progress = useSharedValue(0);
  useEffect(() => {
    if (!animate) return;
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration: 1250, easing: Easing.linear, reduceMotion: ReduceMotion.System }), -1, false);
    return () => cancelAnimation(progress);
  }, [animate, progress, label]);
  const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: (progress.value * 1.8 - 0.5) * width }] }));
  const textStyle = [styles.statusText, { color: C.textMuted }];

  return (
    <View accessibilityRole="text" accessible accessibilityLabel={label} accessibilityLiveRegion="polite"
      style={outgoing ? styles.outgoing : styles.incoming}>
      {!animate ? <Text style={textStyle}>{label}</Text> : (
        <MaskedView onLayout={event => setWidth(event.nativeEvent.layout.width)}
          maskElement={<Text style={[styles.statusText, { color: '#000' }]}>{label}</Text>}>
          <Text style={textStyle}>{label}</Text>
          {width > 0 ? (
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sweep]}>
              <Svg width={width / 2} height="100%">
                <Defs>
                  <LinearGradient id="coachStatusHighlight" x1="0%" y1="0%" x2="100%" y2="0%">
                    <Stop offset="0%" stopColor={C.textMuted} stopOpacity={0} />
                    <Stop offset="50%" stopColor={C.text} stopOpacity={1} />
                    <Stop offset="100%" stopColor={C.textMuted} stopOpacity={0} />
                  </LinearGradient>
                </Defs>
                <Rect width="100%" height="100%" fill="url(#coachStatusHighlight)" />
              </Svg>
            </Animated.View>
          ) : null}
        </MaskedView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  micAnchor: { width: 44, height: 44, zIndex: 5 },
  mic: { width: 44, height: 44, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  hint: { position: 'absolute', width: 208, bottom: 54, right: -6, borderWidth: 1, borderRadius: 11, padding: 11, zIndex: 10 },
  hintText: { fontSize: 13, lineHeight: 18 },
  tail: { position: 'absolute', width: 10, height: 10, bottom: -6, right: 23,
    transform: [{ rotate: '45deg' }], borderRightWidth: 1, borderBottomWidth: 1 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  recordLabel: { fontSize: 12, fontWeight: '700' },
  wave: { flexDirection: 'row', flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, minWidth: 0, overflow: 'hidden' },
  bar: { width: 3, borderRadius: 2 },
  time: { fontSize: 12, fontVariant: ['tabular-nums'] },
  discard: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  outgoing: { alignSelf: 'flex-end', maxWidth: '100%' },
  incoming: { alignSelf: 'flex-start', maxWidth: '100%' },
  statusText: { fontSize: 13, lineHeight: 20, fontWeight: '500' },
});
