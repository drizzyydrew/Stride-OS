import type { Activity } from '../types/activity';

const DAY = 24 * 60 * 60 * 1000;
export const MIN_REWARD_ACTIVE_SECONDS = 5 * 60;

export type TrainingDay = { date: string; timeZone: string; recordedAt: number };
export type TrainingReward = TrainingDay & {
  points: 0 | 10 | 14;
  reason: 'usual' | 'baseline' | 'higher' | 'spike' | 'limit' | 'too_short';
};

export function trainingDay(recordedAt = Date.now()): TrainingDay {
  const date = new Date(recordedAt);
  const local = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
  return { date: local, recordedAt, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

export function calendarOffset(date: string, days: number) {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return (sorted[middle]! + sorted[Math.floor((sorted.length - 1) / 2)]!) / 2;
}

function measuredEffort(activity: Activity) {
  const effort = activity.rpe ?? activity.metrics.strength?.averageRpe;
  return effort != null && effort >= 1 && effort <= 10 ? effort : undefined;
}

function hardStrengthSets(activity: Activity, exerciseId: string) {
  const exercise = activity.metrics.strength?.exercises?.find(item => item.exerciseId === exerciseId);
  const sets = exercise?.sets.filter(set => set.completed && !set.isWarmup);
  if (!sets?.length || sets.some(set => set.rpe == null)) return undefined;
  return sets.filter(set => set.rpe! >= 7).length;
}

function loadAssessment(activity: Activity, previous: readonly Activity[]): TrainingReward['reason'] {
  const comparable = previous.filter(item => item.status === 'completed'
    && item.activityType === activity.activityType && item.indoor === activity.indoor
    && item.subtype === activity.subtype && item.startTime < activity.startTime
    && activity.startTime - item.startTime <= 42 * DAY);
  const ages = comparable.map(item => (activity.startTime - item.startTime) / DAY);
  if (comparable.length < 4 || Math.min(...ages) > 21 || Math.max(...ages) - Math.min(...ages) < 14) return 'baseline';

  const rated = comparable.flatMap(item => measuredEffort(item) ?? []);
  const effort = measuredEffort(activity);
  const typicalEffort = rated.length >= 3 ? median(rated) : null;
  const unusuallyHard = effort != null && typicalEffort != null && effort >= typicalEffort + 2;

  if (activity.activityType === 'strength') {
    let found = false;
    let higher = false;
    for (const exercise of activity.metrics.strength?.exercises ?? []) {
      const count = hardStrengthSets(activity, exercise.exerciseId);
      const history = comparable.flatMap(item => hardStrengthSets(item, exercise.exerciseId) ?? []);
      if (count == null || history.length < 4) continue;
      found = true;
      const usual = median(history);
      if (count >= usual * 1.5 && count - usual >= 4 && unusuallyHard) return 'spike';
      if (count >= usual * 1.25 && count - usual >= 2) higher = true;
    }
    if (higher || unusuallyHard) return 'higher';
    return found && typicalEffort != null && effort != null ? 'usual' : 'baseline';
  }

  if (activity.activityType === 'running') {
    const distance = activity.metrics.distanceMeters ?? 0;
    const source = activity.metrics.distanceSource;
    const recentDistances = comparable.filter(item => activity.startTime - item.startTime <= 30 * DAY
      && item.metrics.distanceSource === source)
      .map(item => item.metrics.distanceMeters ?? 0).filter(value => value > 0);
    if (distance <= 0 || recentDistances.length < 3) return 'baseline';
    const longest = Math.max(...recentDistances);
    if (distance > longest * 1.3 && distance - longest >= 2_000 && unusuallyHard) return 'spike';
    if (distance > longest * 1.1 || unusuallyHard) return 'higher';
    return 'usual';
  }

  const duration = activity.metrics.durationSeconds ?? 0;
  const durations = comparable.map(item => item.metrics.durationSeconds ?? 0).filter(value => value > 0);
  if (durations.length < 4 || duration <= 0 || typicalEffort == null || effort == null) return 'baseline';
  const usual = median(durations);
  if (duration >= usual * 1.5 && duration - usual >= 20 * 60 && unusuallyHard) return 'spike';
  return duration > usual * 1.25 || unusuallyHard ? 'higher' : 'usual';
}

export function trainingRewardFor(activity: Activity, previous: readonly Activity[], now = Date.now()): TrainingReward | undefined {
  if (activity.source === 'healthkit' || activity.source === 'strava' || activity.source === 'legacy_import'
      || activity.status === 'skipped') return undefined;
  const day = trainingDay(now);
  const finished = activity.endTime ?? activity.startTime;
  if (trainingDay(finished).date !== day.date) return undefined;
  const duration = activity.metrics.activeTimeSeconds ?? activity.metrics.durationSeconds;
  if (typeof duration !== 'number' || !Number.isFinite(duration) || duration < MIN_REWARD_ACTIVE_SECONDS) {
    return { ...day, points: 0, reason: 'too_short' };
  }

  const earnedToday = previous.filter(item => item.trainingReward?.date === day.date
    && earnedTrainingPoints(item.trainingReward) > 0);
  const linked = Boolean(activity.scheduledSessionId);
  const canEarnSecond = linked && earnedToday.every(item => item.scheduledSessionId
    && item.scheduledSessionId !== activity.scheduledSessionId);
  if (previous.some(item => item.trainingReward?.date === day.date && item.trainingReward.reason !== 'too_short' && item.scheduledSessionId
    && item.scheduledSessionId === activity.scheduledSessionId)) return { ...day, points: 0, reason: 'limit' };
  if (earnedToday.length >= 2 || (earnedToday.length === 1 && !canEarnSecond)) {
    return { ...day, points: 0, reason: 'limit' };
  }

  const reason = loadAssessment(activity, previous);
  return { ...day, points: reason === 'usual' ? 14 : 10, reason };
}

// Build 129 recorded a spike as zero. Restore completion credit without
// rewriting synced workouts or awarding it a second time.
export function earnedTrainingPoints(reward: TrainingReward) {
  return reward.reason === 'spike' ? 10 : reward.points;
}

export function rewardMessage(reward: TrainingReward) {
  switch (reward.reason) {
    case 'usual': return { title: '+14 training points', detail: 'You earned 10 for completing the workout and 4 for training within your recent range. Keep following your plan.' };
    case 'baseline': return { title: '+10 training points', detail: 'Your workout counts. We’re still building a comparable baseline from your recent training.' };
    case 'higher': return { title: '+10 training points', detail: 'You earned completion points. This session was above your recent range. Give yourself room for an easy next session.' };
    case 'spike': return { title: '+10 training points', detail: 'This was a bigger effort than your recent sessions. Review your next workout.' };
    case 'limit': return { title: 'Daily points already earned', detail: 'This workout is in your history. Your next opportunity to earn training points is tomorrow.' };
    case 'too_short': return { title: 'Short workout saved', detail: 'This workout is in your history. Training points start at five active minutes.' };
  }
}

export function readinessAdjustment(score: number | null, inTaper: boolean) {
  if (score == null) return 0;
  if (score >= 80) return inTaper ? 1 : 2;
  if (score >= 65) return 0;
  if (score >= 45) return -1;
  return inTaper ? -1 : -2;
}

export function trainingPointsSummary(
  activities: readonly Activity[],
  restDays: readonly TrainingDay[],
  badgeIds: readonly string[],
  now = Date.now(),
  checkIns: readonly TrainingDay[] = [],
) {
  const eligibleDates = new Set(restDays.map(day => day.date));
  let workoutPoints = 0;
  let latestSpike: TrainingReward | undefined;
  for (const item of activities) {
    const reward = item.trainingReward;
    if (!reward || reward.reason === 'too_short' || item.status === 'skipped') continue;
    workoutPoints += earnedTrainingPoints(reward);
    if (reward.reason === 'spike' && (!latestSpike || reward.recordedAt > latestSpike.recordedAt)) latestSpike = reward;
    eligibleDates.add(reward.date);
  }
  const dates = [...eligibleDates].sort();
  let running = 0;
  let streakPoints = 0;
  let previous: string | null = null;
  for (const day of dates) {
    running = previous && calendarOffset(previous, 1) === day ? running + 1 : 1;
    if (running >= 3) streakPoints += 2;
    previous = day;
  }
  const today = trainingDay(now).date;
  const spike = latestSpike;
  const recoveryAdjustment = spike && now - spike.recordedAt < 2 * DAY
    ? Math.min(0, -4 + 2 * new Set([...restDays, ...checkIns].filter(day => day.recordedAt >= spike.recordedAt + 12 * 60 * 60 * 1000
      && day.recordedAt <= now && day.date > spike.date).map(day => day.date)).size) : 0;
  const badgePoints = 25 * new Set(badgeIds).size;
  return {
    workoutPoints, streakPoints, badgePoints,
    streak: previous === today || previous === calendarOffset(today, -1) ? running : 0,
    lifetime: workoutPoints + streakPoints + badgePoints,
    recoveryAdjustment,
  };
}
