import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { STRENGTH_PRESET_WORKOUTS, presetExerciseId } from '../../src/constants/strengthBank';

test('preset exercise identifiers are stable and unique within every workout', () => {
  for (const workout of STRENGTH_PRESET_WORKOUTS) {
    const ids = workout.exercises.map(exercise => presetExerciseId(workout.id, exercise.name));
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every(id => id.startsWith(`${workout.id}_`)));
  }
});

test('preset workouts use detail, persistent active-session, completion, history, and Live Activity flows', () => {
  const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
  const library = read('app/(tabs)/strength/index.tsx');
  const detail = read('app/(tabs)/strength/preset/[id].tsx');
  const session = read('app/(tabs)/strength/preset-session.tsx');
  const completion = read('app/(tabs)/strength/preset-complete.tsx');
  const activeStore = read('src/store/activeStrengthSessionStore.ts');
  const presets = library.slice(library.indexOf('function PresetsTabContent'), library.indexOf('const presetStyles'));
  assert.match(presets, /useState<'recommended' \| 'all'>\(mobilityFirst \? 'all' : 'recommended'\)/);
  assert.match(presets, /accessibilityRole="tablist"[\s\S]*renderPresetRow\(featured, true\)[\s\S]*<WorkoutLibraryFilters[\s\S]*catalog\.map/);
  assert.match(presets, /label: 'Mobility'/);
  assert.match(presets, /mobility\.map\(workout => renderPresetRow/);
  assert.match(presets, /featured \? filteredPresets\.filter\(workout => workout\.id !== featured\.id\)/);
  assert.match(presets, /router\.push\(\{ pathname: '\/\(tabs\)\/strength\/preset\/\[id\]'/);
  assert.doesNotMatch(presets, /RECOMMENDED FOR YOU|ALL PRESETS|Choose a ready-made session/);
  assert.match(detail, /Previously completed/);
  assert.match(detail, /Start .*title|startSession/);
  assert.match(session, /<StrengthActiveHeader/);
  assert.match(session, /await prepareStrengthFinish\(session.workoutInstanceId\)/);
  const sharedControls = read('src/components/strength/StrengthWorkoutCards.tsx');
  assert.match(sharedControls, /Next · Set/);
  assert.match(sharedControls, /Skip rest/);
  assert.match(sharedControls, /Finish workout/);
  assert.match(session, /await confirmStrengthCompletionSaved\(completionKey, lease\)/);
  assert.match(session, /params: \{ activityId, justSaved: 'new' \}/);
  assert.match(session, /source: 'preset'/);
  assert.match(session, /updateStrengthLiveActivity/);
  assert.match(library, /source: 'training_block'/);
  assert.match(library, /Another strength session is active/);
  assert.match(detail, /active\.source === 'preset'/);
  assert.match(activeStore, /ActiveStrengthSource = 'training_block' \| 'preset'/);
  assert.match(detail, /ExerciseGuidance.*strengthGuidance/);
  assert.match(session, /ExerciseGuidance.*strengthGuidance/);
  const guidance = read('src/components/strength/exercise-guidance.tsx');
  for (const label of ['How to perform', 'Coaching cues', 'What it should feel like', 'When to stop or modify', 'Easier alternatives']) assert.ok(guidance.includes(label), label);
  assert.match(session, /title=\{warmup.title\}/);
  assert.match(completion, /Session feedback/);
  assert.doesNotMatch(library, /Finish & Log/);
});
