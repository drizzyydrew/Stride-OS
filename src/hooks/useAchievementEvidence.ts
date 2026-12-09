import { useMemo } from 'react';
import { useActivityStore } from '../store/activityStore';
import { useAchievementStore } from '../store/achievementStore';
import { useAuthStore } from '../store/authStore';
import { useProfileStore } from '../store/profileStore';
import { achievementActivities, achievementStartTime, eligibleAchievementRacePrs, eligibleSavedAwards } from '../utils/achievementEligibility';

export function useAchievementEvidence() {
  const allActivities = useActivityStore(state => state.activities);
  const active = useAuthStore(state => state.canAccessLocalData);
  const createdAt = useAuthStore(state => state.user?.created_at);
  const racePRs = useProfileStore(state => state.profiles.athlete_default?.racePRs);
  const savedStart = useAchievementStore(state => state.eligibleSince);
  const allAwards = useAchievementStore(state => state.awarded);
  return useMemo(() => {
    const eligibleSince = active ? achievementStartTime(createdAt, savedStart, allActivities) : undefined;
    const activities = achievementActivities(allActivities, eligibleSince);
    const eligibleRacePrs = eligibleAchievementRacePrs(racePRs ?? [], eligibleSince, allActivities);
    const currentRaceDistances = new Set(eligibleRacePrs.map(record => record.distanceKey));
    const ineligibleRaceIds = new Set(racePRs?.filter(record => !currentRaceDistances.has(record.distanceKey))
      .map(record => 'race_pr_' + record.distanceKey));
    return { eligibleSince, allActivities, allAwards, activities,
      awarded: eligibleSavedAwards(allAwards, allActivities, eligibleSince).filter(award => !ineligibleRaceIds.has(award.id)) };
  }, [active, allActivities, allAwards, createdAt, racePRs, savedStart]);
}
