import type { Activity } from '../types/activity';
import type { RacePR } from '../types/athlete';
import type { AwardedAchievement } from '../store/achievementStore';

function validTime(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function achievementStartTime(
  accountCreatedAt: string | undefined,
  savedStart: number | undefined,
  activities: readonly Activity[],
  now = Date.now(),
): number | undefined {
  const accountTime = accountCreatedAt ? Date.parse(accountCreatedAt) : undefined;
  let earliest = Infinity;
  for (const value of [accountTime, savedStart]) {
    if (validTime(value) && value <= now) earliest = Math.min(earliest, value);
  }
  for (const activity of activities) {
    if (activity.source === 'tracked' && validTime(activity.startTime) && activity.startTime <= now) {
      earliest = Math.min(earliest, activity.startTime);
    }
  }
  return Number.isFinite(earliest) ? earliest : undefined;
}

export function achievementActivities(activities: readonly Activity[], since: number | undefined): Activity[] {
  return since === undefined ? [] : activities.filter(activity => validTime(activity.startTime) && activity.startTime >= since);
}

export function eligibleAchievementRacePrs(records: readonly RacePR[], since: number | undefined, activities: readonly Activity[]): RacePR[] {
  if (since === undefined) return [];
  // Manual results have a date without a time. Keep results from the start date.
  const date = new Date(since);
  const startDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const activityById = new Map(activities.map(activity => [activity.id, activity]));
  return records.filter(record => {
    if (record.source?.kind === 'activity' || record.source?.kind === 'recorded_effort') {
      return (activityById.get(record.source.activityId)?.startTime ?? 0) >= since;
    }
    return new Date(record.date + 'T00:00:00').getTime() >= startDay;
  });
}

export function eligibleSavedAwards(awards: readonly AwardedAchievement[], activities: readonly Activity[], since: number | undefined): AwardedAchievement[] {
  if (since === undefined) return [];
  const oldIds = new Set(activities.filter(activity => activity.startTime < since).map(activity => activity.id));
  return awards.filter(award => award.awardedAt >= since
    && !award.supportingActivityIds?.some(id => oldIds.has(id)));
}
