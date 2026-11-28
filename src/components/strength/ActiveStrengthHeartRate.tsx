import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useActiveStrengthSessionStore } from '../../store/activeStrengthSessionStore';
import { selectLiveTelemetry } from '../../utils/outdoorTelemetry';
import { useColors } from '../../theme/useColors';

export default function ActiveStrengthHeartRate({ workoutId }: { workoutId: string }) {
  const session = useActiveStrengthSessionStore(state => state.session?.workoutInstanceId === workoutId ? state.session : null);
  const [now, setNow] = useState(Date.now);
  const C = useColors();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  if (!session) return null;
  const reading = session.status === 'active' ? selectLiveTelemetry({
    rawHeartRateSamples: session.rawHeartRateSamples?.slice(-12) ?? [], cadenceSamples: [], powerSamples: [],
  }, session.startedAt, Math.max(now, Date.now())).heartRateSample : undefined;
  const value = reading ? Math.round(reading.bpm) + ' bpm' : 'Waiting for heart rate';
  return <Text style={[styles.label, { color: C.textMuted }]}>
    {session.status === 'paused' ? 'Heart rate paused' : value}
  </Text>;
}

const styles = StyleSheet.create({
  label: { fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
