import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CompletedExercise, StrengthLogRecord } from '../../types/strength';
import { ensureExerciseShape } from '../strengthSession';
import { carryStrengthSets, exerciseEffortTarget, strengthExerciseReference } from '../strengthWorkoutIntent';

const squat = ensureExerciseShape({
  id: 'preset_workout_squat',
  name: 'Barbell Back Squat',
  sets: 4,
  reps: '5–8',
  repScheme: { kind: 'reps', repsMin: 5, repsMax: 8 },
  equipment: ['barbell'],
  plannedRpe: 8,
});

const workingSets: CompletedExercise['sets'] = Array.from({ length: 3 }, () => ({
  reps: 5, weight: 225, weightUnit: 'lb', rpe: 8, completed: true,
}));
const priorSquat: CompletedExercise = {
  exerciseId: 'library_back_squat', name: 'Back Squat', equipmentType: 'barbell', sets: workingSets,
};
function workout(timestamp: number, exercise: CompletedExercise, source: StrengthLogRecord['source']): StrengthLogRecord {
  return {
    id: String(timestamp), timestamp, sessionId: String(timestamp), source, sessionType: 'full_body', goal: 'maintenance',
    week: 1, plannedDuration: 20, fatigueBefore: 0, fatigueAfter: 0, fatigueDelta: 0, estimatedLoad: 0,
    completed: true, exercises: [exercise],
  };
}

test('last exact exercise comes from any workout type but does not match a different variation or setup', () => {
  const history = [
    workout(100, priorSquat, 'generated'),
    workout(200, { ...priorSquat, name: 'Front Squat' }, 'preset'),
    workout(300, { ...priorSquat, equipmentType: 'dumbbell' }, 'manual'),
  ];
  assert.equal(strengthExerciseReference(history, squat, 400)?.timestamp, 100);
  const newer = workout(350, priorSquat, 'manual');
  assert.equal(strengthExerciseReference([...history, newer], squat, 360)?.timestamp, 350);
});

test('carry-forward copies editable loads and quantities while retaining warm-ups and the planned prescription', () => {
  const warmup = { id: 'warm', reps: 6, weight: 45, weightUnit: 'lb' as const, isWarmup: true, completed: true };
  const exercise = { ...squat, setEntries: [warmup, ...squat.setEntries] };
  const copied = carryStrengthSets(exercise, workingSets);
  assert.equal(copied.sets, 4);
  assert.equal(copied.reps, '5–8');
  assert.equal(copied.modifiedTargets, true);
  assert.equal(copied.setEntries[0], warmup);
  assert.equal(copied.setEntries.length, 4);
  assert.ok(copied.setEntries.slice(1).every(set => set.weight === 225 && set.weightUnit === 'lb' && set.reps === 5
    && set.rpe === undefined && set.previousPerformance?.rpe === 8 && !set.completed));
  assert.ok(copied.setEntries.slice(1).every(set => !exercise.setEntries.some(old => old.id === set.id)));
});

test('carry-forward does not overwrite logged or grouped working sets', () => {
  const logged = { ...squat, setEntries: [{ ...squat.setEntries[0]!, completed: true }] };
  assert.equal(carryStrengthSets(logged, workingSets), logged);
  const grouped = { ...squat, setEntries: [{ ...squat.setEntries[0]!, dropSetGroupId: 'drop' }] };
  assert.equal(carryStrengthSets(grouped, workingSets), grouped);
});

test('planned effort takes priority, and approximate percent is limited to straight weighted sets', () => {
  const target = exerciseEffortTarget(squat, 'force_production');
  assert.equal(target?.rpe, 8);
  assert.equal(target?.rir, 2);
  assert.equal(target?.percent, '75–80');
  assert.equal(exerciseEffortTarget({ ...squat, plannedRpe: undefined }, 'endurance')?.rpe, 6);
  assert.equal(exerciseEffortTarget(squat, 'power')?.percent, undefined);
  assert.equal(exerciseEffortTarget({ ...squat, equipmentType: 'bodyweight' }, 'hypertrophy')?.percent, undefined);
  assert.equal(exerciseEffortTarget({ ...squat, repScheme: { kind: 'duration', secondsMin: 40 } }, 'strength')?.rir, undefined);
});
