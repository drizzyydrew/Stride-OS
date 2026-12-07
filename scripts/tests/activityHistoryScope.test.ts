import assert from 'node:assert/strict';
import test from 'node:test';
import type { Activity, ActivityType } from '../../src/types/activity';
import { DEFAULT_HISTORY_SCOPE, performedExerciseNames, scopeActivityHistory } from '../../src/utils/activityHistoryScope';

function workout(id: string, day: number, minutes: number, activityType: ActivityType, metrics: Activity['metrics'] = {}): Activity {
  return {
    id, activityType, source: 'manual', status: 'completed', scheduled: false, indoor: activityType === 'strength',
    startTime: new Date(2026, 11, day, 8).getTime(), createdAt: 0, updatedAt: 0,
    metrics: { ...metrics, durationSeconds: minutes * 60 },
    trainingLoad: { running: 0, walking: 0, crossTraining: 0, strength: 0, wholeBody: 0 },
  };
}

const now = new Date(2026, 11, 8, 12);
const run = workout('run', 7, 20, 'running');
const lift = workout('lift', 6, 40, 'strength', { strength: { exercises: [
  { exerciseId: 'goblet-squat', name: 'Goblet Squat', sets: [{ completed: true }] },
  { exerciseId: 'press', name: 'Chest press', skipped: true, sets: [{ completed: true }] },
  { exerciseId: 'rdl', name: 'Deadlift', sets: [{ completed: false }] },
] } });
const old = workout('old', 5, 19, 'running');
const future = workout('future', 9, 55, 'running');
const all = [old, future, run, lift];

test('history combines the local calendar range, sport and exact duration boundaries', () => {
  const ids = (options: Partial<typeof DEFAULT_HISTORY_SCOPE> = {}) =>
    scopeActivityHistory(all, { ...DEFAULT_HISTORY_SCOPE, ...options }, '', now).map(activity => activity.id);
  assert.deepEqual(ids(), ['run', 'lift']);
  assert.deepEqual(ids({ duration: '20–39 min', sport: 'running' }), ['run']);
  assert.deepEqual(ids({ duration: '40+ min' }), ['lift']);
  assert.deepEqual(ids({ period: 'All time', duration: 'Under 20 min' }), ['old']);
});

test('search and performed-exercise filter only count exercises with recorded completed sets', () => {
  assert.deepEqual(performedExerciseNames(lift), ['Goblet Squat']);
  assert.deepEqual(scopeActivityHistory(all, DEFAULT_HISTORY_SCOPE, 'goblet squat', now).map(a => a.id), ['lift']);
  assert.deepEqual(scopeActivityHistory(all, { ...DEFAULT_HISTORY_SCOPE, exercise: 'goblet-squat' }, 'strength', now).map(a => a.id), ['lift']);
  assert.deepEqual(scopeActivityHistory(all, DEFAULT_HISTORY_SCOPE, 'chest press', now), []);
});
