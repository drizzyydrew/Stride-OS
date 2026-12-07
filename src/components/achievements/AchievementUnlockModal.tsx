import Modal from '../ui/RecoverableModal';
import { useEffect, useRef } from 'react';
import { notificationAsync, NotificationFeedbackType } from 'expo-haptics';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useAchievementStore } from '../../store/achievementStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useColors } from '../../theme/useColors';
import { ACHIEVEMENT_SYSTEM_REGISTRY, achievementFamilyLabel } from '../../utils/achievementSystem';
import AchievementBadge from './AchievementBadge';
import { useProfileStore } from '../../store/profileStore';
import { useAuthStore } from '../../store/authStore';
import { racePrNotificationIsCurrent } from '../../utils/racePrAwards';
import { formatRaceTime } from '../../utils/calibrationEngine';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export default function AchievementUnlockModal() {
  const C = useColors();
  const router = useRouter();
  const units = useSettingsStore(state => state.units);
  const nextAward = useAchievementStore(state => state.unlockQueue[0]);
  const dismissNextUnlock = useAchievementStore(state => state.dismissNextUnlock);
  const dismissRacePrUnlock = useAchievementStore(state => state.dismissRacePrUnlock);
  const profile = useProfileStore(state => state.profiles[state.activeAthleteId]);
  const athleteId = useProfileStore(state => state.activeAthleteId);
  const accountId = useAuthStore(state => state.user?.id ?? state.offlineOwnerId);
  const raceEvent = nextAward?.racePR;
  const currentRaceEvent = !raceEvent || racePrNotificationIsCurrent(raceEvent, profile?.racePRs ?? [], accountId, athleteId);
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.94);
  const lastRevealed = useRef<string | null>(null);

  const definition = nextAward
    ? ACHIEVEMENT_SYSTEM_REGISTRY.find(item => item.id === nextAward.id)
    : undefined;

  useEffect(() => {
    if (raceEvent && !currentRaceEvent) dismissRacePrUnlock(raceEvent.eventKey);
  }, [currentRaceEvent, dismissRacePrUnlock, raceEvent]);

  const awardKey = nextAward && definition && currentRaceEvent
    ? raceEvent?.eventKey ?? `${nextAward.id}:${nextAward.awardedAt}`
    : null;

  useEffect(() => {
    if (!awardKey) return;
    opacity.value = reduceMotion ? 1 : 0;
    scale.value = reduceMotion ? 1 : 0.94;
    if (!reduceMotion) {
      opacity.value = withTiming(1, { duration: 220, easing: EASE_OUT });
      scale.value = withTiming(1, { duration: 360, easing: EASE_OUT });
    }
    if (lastRevealed.current !== awardKey) {
      lastRevealed.current = awardKey;
      if (useSettingsStore.getState().workoutHapticsEnabled) {
        void notificationAsync(NotificationFeedbackType.Success).catch(() => undefined);
      }
    }
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(scale);
    };
  }, [awardKey, opacity, reduceMotion, scale]);

  const artStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!nextAward || !definition || !currentRaceEvent) return null;

  const title = definition.title;
  const family = achievementFamilyLabel(definition.family);

  return (
    <Modal
      visible
      transparent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={dismissNextUnlock}
    >
      <View style={s.backdrop} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismissNextUnlock} accessibilityLabel="Close achievement unlock" />
        <View style={[s.card, { backgroundColor: C.card, borderColor: C.border }]}>
          <Text style={[s.eyebrow, { color: C.primary }]}>{raceEvent ? 'NEW PERSONAL BEST' : 'NEW BADGE UNLOCKED'}</Text>
          <Text style={[s.title, { color: C.text }]} numberOfLines={2} adjustsFontSizeToFit>{title}</Text>
          <Text style={[s.copy, { color: C.textMuted }]}>{raceEvent
            ? raceEvent.previousTimeSeconds === undefined ? 'Your first recorded best at this distance.'
              : `${formatRaceTime(raceEvent.previousTimeSeconds - raceEvent.timeSeconds)} faster than your previous best.`
            : definition.description}</Text>
          {!raceEvent && <Text style={[s.family, { color: C.text }]}>+25 lifetime points</Text>}
          {raceEvent ? <Text selectable style={[s.recordTime, { color: C.text }]}>{formatRaceTime(raceEvent.timeSeconds)}</Text> : null}
          <Animated.View style={[s.badgeWrap, artStyle]}>
            <AchievementBadge
              id={definition.id}
              category={definition.category}
              earned
              size="large"
              unitSystem={units}
            />
          </Animated.View>
          <Text style={[s.family, { color: C.textDim }]}>{family.toUpperCase()}</Text>
          <View style={s.actions}>
            <TouchableOpacity
              style={[s.secondary, { borderColor: C.border }]}
              onPress={dismissNextUnlock}
              accessibilityRole="button"
              accessibilityLabel="Close achievement unlock"
            >
              <Text style={[s.secondaryText, { color: C.text }]}>Close</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.primary, { backgroundColor: C.primary }]}
              onPress={() => {
                const id = definition.id;
                dismissNextUnlock();
                router.push({ pathname: '/(tabs)/more/achievement-detail', params: { id, share: '1' } } as never);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Share ${title}`}
            >
              <Text style={[s.primaryText, { color: C.onPrimary }]}>Share</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    backgroundColor: 'rgba(0,0,0,0.74)',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  eyebrow: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '900',
    letterSpacing: 1.3,
  },
  title: {
    fontSize: 30,
    lineHeight: 34,
    fontFamily: 'CormorantGaramond_700Bold',
    textAlign: 'center',
  },
  copy: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  recordTime: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'], textAlign: 'center' },
  badgeWrap: {
    marginTop: 4,
  },
  family: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  actions: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  primary: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    fontSize: 14,
    fontWeight: '900',
  },
  secondaryText: {
    fontSize: 14,
    fontWeight: '900',
  },
});
