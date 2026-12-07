import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SvgXml } from 'react-native-svg';

import Button from '../ui/Button';
import { PROGRESS_RUNNER } from '../onboarding/onboardingIllustrations';
import { useColors } from '../../theme/useColors';
import { formatReadinessAnswer, READINESS_SCALES, type ReadinessScale } from '../../utils/readinessCheckInAnswers';
import { readinessFeedback } from '../../lib/readinessFeedback';

export default function ReadinessAnswerScale({ field, initial, onSubmit }: {
  field: ReadinessScale;
  initial: number | undefined;
  onSubmit: (answer: number) => void;
}) {
  const C = useColors();
  const { label, max, step, anchors } = READINESS_SCALES[field];
  const start = initial == null ? READINESS_SCALES[field].initial : Math.max(0, Math.min(max, Math.round(initial / step) * step));
  const [answer, setAnswer] = useState(start);
  const latest = useRef(start);
  const value = useSharedValue(start);
  const availableWidth = useSharedValue(0);

  const change = useCallback((next: number) => {
    if (latest.current === next) return;
    latest.current = next;
    setAnswer(next);
    readinessFeedback(true);
  }, []);
  const gesture = useMemo(() => {
    const seek = (x: number) => {
      'worklet';
      if (availableWidth.value <= 0) return;
      const next = Math.min(max, Math.max(0, Math.round(x / availableWidth.value * max / step) * step));
      if (value.value !== next) {
        value.value = next;
        scheduleOnRN(change, next);
      }
    };
    return Gesture.Race(
      Gesture.Pan().minDistance(2).onStart(event => seek(event.x)).onUpdate(event => seek(event.x)),
      Gesture.Tap().onEnd((event, success) => { if (success) seek(event.x); }),
    );
  }, [availableWidth, change, max, step, value]);
  const fill = useAnimatedStyle(() => ({ width: value.value / max * availableWidth.value }));
  const marker = useAnimatedStyle(() => ({
    transform: [{ translateX: value.value / max * availableWidth.value }],
  }));

  return (
    <View style={styles.container}>
      <Text style={[styles.readout, { color: C.text }]} accessibilityElementsHidden importantForAccessibility="no">
        {answer} <Text style={[styles.unit, { color: C.textMuted }]}>{field === 'sleep' ? 'Hours' : '/ 10'}</Text>
      </Text>
      <GestureDetector gesture={gesture}>
        <View collapsable={false} style={[styles.scale, field === 'sleep' && styles.sleepScale]}
          onLayout={event => { availableWidth.value = event.nativeEvent.layout.width; }}
          accessible accessibilityRole="adjustable" accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: Math.round(max / step), now: Math.round(answer / step), text: formatReadinessAnswer(field, answer) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={event => {
            const direction = event.nativeEvent.actionName === 'increment' ? 1 : -1;
            const next = Math.max(0, Math.min(max, latest.current + direction * step));
            value.value = next;
            change(next);
          }}
        >
          <View pointerEvents="none" style={[styles.rail, { backgroundColor: C.border }]}>
            <Animated.View style={[styles.fill, { backgroundColor: C.primary }, fill]} />
          </View>
          <View pointerEvents="none" style={styles.ticks}>
            {Array.from({ length: max / step + 1 }, (_, i) => (
              <View key={i} style={[styles.tick, { backgroundColor: C.textDim }]} />
            ))}
          </View>
          <Animated.View pointerEvents="none" style={[styles.marker, marker]}>
            {field === 'sleep' && <View style={styles.runner}><SvgXml xml={PROGRESS_RUNNER} width={44} height={44} /></View>}
            <View style={[styles.thumb, { backgroundColor: C.primary, borderColor: C.card }]} />
          </Animated.View>
        </View>
      </GestureDetector>
      <View style={styles.anchors}>
        {anchors.map((description, i) => (
          <View key={description} style={styles.anchor}>
            {field !== 'sleep' && (
              <Text style={[styles.anchorNumber, { color: C.text, textAlign: i === 0 ? 'left' : i === 1 ? 'center' : 'right' }]}>{i * 5}</Text>
            )}
            <Text style={[styles.anchorText, { color: C.textMuted, textAlign: i === 0 ? 'left' : i === 1 ? 'center' : 'right' }]}>{description}</Text>
          </View>
        ))}
      </View>
      <Button label="Submit" onPress={() => { readinessFeedback(); onSubmit(latest.current); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 17, paddingBottom: 13 },
  readout: { fontSize: 45, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -1.2 },
  unit: { fontSize: 17, fontWeight: '700', letterSpacing: 0 },
  scale: { height: 46, marginHorizontal: 15 },
  sleepScale: { height: 75 },
  rail: { position: 'absolute', bottom: 15, left: 0, right: 0, height: 5, borderRadius: 4 },
  fill: { height: '100%', borderRadius: 4 },
  ticks: { position: 'absolute', left: 0, right: 0, bottom: 4, flexDirection: 'row', justifyContent: 'space-between' },
  tick: { height: 5, width: StyleSheet.hairlineWidth },
  marker: { position: 'absolute', width: 28, height: 28, bottom: 4, left: -14, alignItems: 'center' },
  thumb: { width: 28, height: 28, borderWidth: 3, borderRadius: 14 },
  runner: { position: 'absolute', bottom: 22 },
  anchors: { flexDirection: 'row', gap: 6, marginTop: -9 },
  anchor: { flex: 1, gap: 4 },
  anchorNumber: { fontSize: 13, fontWeight: '700' },
  anchorText: { fontSize: 12, lineHeight: 17 },
});
