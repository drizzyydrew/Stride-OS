import type { Activity, ActivityFilter } from '../types/activity';
import { activityMatchesFilter } from './activityLoad';
import { matchesActivitySearch } from './activitySearch';
import { displayLabel } from './displayLabels';

export const HISTORY_PERIODS = ['This week', 'This month', 'Past 3 months', 'All time'] as const;
export const HISTORY_DURATIONS = ['Any length', 'Under 20 min', '20–39 min', '40+ min'] as const;

export type HistoryScope = {
  period: typeof HISTORY_PERIODS[number];
  sport: ActivityFilter;
  duration: typeof HISTORY_DURATIONS[number];
  exercise: string;
};

export const DEFAULT_HISTORY_SCOPE: HistoryScope = {
  period: 'This week',
  sport: 'all',
  duration: 'Any length',
  exercise: '',
};

export function historyMinutes(activity: Activity): number {
  return Math.max(0, activity.metrics.durationSeconds ?? activity.metrics.elapsedTimeSeconds ?? 0) / 60;
}

export function performedExerciseNames(activity: Activity): string[] {
  return (activity.metrics.strength?.exercises ?? [])
    .filter(exercise => !exercise.skipped && exercise.sets.some(set => set.completed !== false))
    .map(exercise => exercise.name?.trim() || displayLabel(exercise.exerciseId));
}

function startOfPeriod(period: HistoryScope['period'], now: Date): number {
  if (period === 'All time') return -Infinity;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'This week') start.setDate(start.getDate() - start.getDay());
  if (period === 'This month') start.setDate(1);
  if (period === 'Past 3 months') {
    const lastDay = new Date(start.getFullYear(), start.getMonth() - 2, 0).getDate();
    start.setMonth(start.getMonth() - 3, Math.min(start.getDate(), lastDay));
  }
  return start.getTime();
}

const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function scopeActivityHistory(activities: readonly Activity[], scope: HistoryScope, query: string, now: Date) {
  const from = startOfPeriod(scope.period, now);
  const exerciseFilter = normalize(scope.exercise);
  const words = normalize(query).split(' ').filter(Boolean);
  return activities.filter(activity => {
    if (activity.status === 'skipped' || !Number.isFinite(activity.startTime) || activity.startTime < from || activity.startTime > now.getTime()) return false;
    if (!activityMatchesFilter(activity, scope.sport)) return false;
    const minutes = historyMinutes(activity);
    if (scope.duration === 'Under 20 min' && minutes >= 20) return false;
    if (scope.duration === '20–39 min' && (minutes < 20 || minutes >= 40)) return false;
    if (scope.duration === '40+ min' && minutes < 40) return false;
    if (!exerciseFilter && words.length === 0) return true;
    const exercises = performedExerciseNames(activity).map(normalize);
    if (exerciseFilter && !exercises.some(name => name.includes(exerciseFilter))) return false;
    return words.every(word => exercises.some(name => name.includes(word))
      || normalize(displayLabel(activity.activityType)).includes(word)
      || normalize(activity.subtype ?? '').includes(word)
      || matchesActivitySearch(activity, { query: word }));
  }).sort((a, b) => b.startTime - a.startTime);
}
