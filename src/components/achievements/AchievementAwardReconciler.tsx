import { useEffect, useMemo } from 'react';

import { useScheduledSessions } from '../../hooks/useScheduledSessions';
import { useWeekPlan } from '../../hooks/useWeekPlan';
import { useActivityStore } from '../../store/activityStore';
import { useAchievementEvidence } from '../../hooks/useAchievementEvidence';
import { captureOwnerLease, ownerLeaseIsCurrent } from '../../lib/localDataOwner';
import { useAchievementStore } from '../../store/achievementStore';
import { evaluateAchievementAwards } from '../../utils/achievements';

export default function AchievementAwardReconciler() {
  const { activities, awarded, allAwards, allActivities, eligibleSince } = useAchievementEvidence();
  const hydrationStatus = useActivityStore(state => state.hydrationStatus);
  const recordAwards = useAchievementStore(state => state.recordAwards);
  const weekPlan = useWeekPlan();
  const { weekSessions } = useScheduledSessions(weekPlan);
  const earnedAwards = useMemo(
    () => evaluateAchievementAwards(activities, awarded.map(item => item.id), { scheduledSessions: weekSessions }),
    [activities, awarded, weekSessions],
  );

  useEffect(() => {
    const lease = captureOwnerLease();
    if (eligibleSince === undefined || hydrationStatus !== 'ready' || !ownerLeaseIsCurrent(lease)
      || useActivityStore.getState().activities !== allActivities
      || useAchievementStore.getState().awarded !== allAwards) return;
    const eligibleIds = new Set(awarded.map(award => award.id));
    const revoked = new Set(allAwards.filter(award => !eligibleIds.has(award.id)).map(award => award.id));
    useAchievementStore.getState().applyEligibility(eligibleSince, revoked, earnedAwards);
    recordAwards(earnedAwards);
  }, [allActivities, allAwards, awarded, earnedAwards, eligibleSince, hydrationStatus, recordAwards]);

  return null;
}
