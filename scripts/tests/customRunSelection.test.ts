import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  dismissCustomRunForDate,
  restoreCustomRunForDate,
  selectCustomRunForDate,
  type CustomRunSelectionState,
} from '../../src/utils/customRunSelection';

test('Not Today is persistent, reversible, and does not mutate the custom run', () => {
  const run = { id: 'run-1', name: 'Hill Repeats', routeId: 'route-1', completed: false };
  const initial: CustomRunSelectionState = {
    selectedTodayCustomRunId: null,
    selectedTodayDate: null,
    dismissedTodayCustomRunId: null,
  };
  const selected = selectCustomRunForDate(initial, run.id, '2026-07-13');
  const dismissed = dismissCustomRunForDate(selected, '2026-07-13');
  const persisted = JSON.parse(JSON.stringify({ selection: dismissed, runs: [run] }));

  assert.equal(persisted.selection.selectedTodayCustomRunId, null);
  assert.equal(persisted.selection.dismissedTodayCustomRunId, run.id);
  assert.deepEqual(persisted.runs, [run]);

  const restored = restoreCustomRunForDate(persisted.selection, '2026-07-13');
  assert.equal(restored.selectedTodayCustomRunId, run.id);
  assert.equal(restored.dismissedTodayCustomRunId, null);
  assert.equal(run.completed, false);
});

test('saved custom runs can be deleted and selected custom workouts drive Active start', () => {
  const store = readFileSync('src/store/customWorkoutStore.ts', 'utf8');
  const training = readFileSync('app/(tabs)/training/index.tsx', 'utf8');

  assert.match(store, /deleteCustomRun: \(id: string\) => void/);
  assert.match(store, /customRuns: state\.customRuns\.filter\(run => run\.id !== id\)/);
  assert.match(store, /selectedTodayCustomRunId: state\.selectedTodayCustomRunId === id \? null/);
  assert.match(training, /Delete Workout/);
  assert.match(training, /const workoutForStart = selectedCustomWorkout \?\? todayPlannedWorkout/);
  assert.match(training, /scheduledSessionId: usingCustomWorkout \? undefined : todayPlannedSession\?\.scheduledSessionId/);
});

test('builder keeps library saves, today selection, and explicit run setup separate', () => {
  const creator = readFileSync('app/(tabs)/training/run-creator.tsx', 'utf8');
  const training = readFileSync('app/(tabs)/training/index.tsx', 'utf8');

  assert.match(creator, /if \(action === 'today'\) store\.selectCustomRunToday\(id, todayDateKey\(\)\)/);
  assert.match(creator, /savedRunId\.current = id/);
  assert.match(creator, /params: \{ tab: 'active', customRunId: id \}/);
  assert.match(training, /const selectedRunId = requestedCustomRunId\s*\?\?/);
  assert.match(training, /requestedCustomRunId=\{params\.customRunId\}/);
  assert.match(training, /requestedCustomRunId \? null : requestedSession/);
  assert.match(training, /\(requestedSessionId \|\| requestedCustomRunId\) && pendingMode === 'workout'/);
});
