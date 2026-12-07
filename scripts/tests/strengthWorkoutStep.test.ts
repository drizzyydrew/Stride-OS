import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { ensureSessionShape, type ActiveStrengthSession } from '../../src/utils/strengthSession';
import { pendingStrengthRest, reduceStrengthStep, strengthWorkoutSets } from '../../src/utils/strengthWorkoutStep';

function workout(): ActiveStrengthSession {
  return {
    workoutId: 'plan', workoutInstanceId: 'instance', workoutName: 'Full Body Strength',
    plannedDurationMin: 20, startedAt: 1000, pausedAt: null, pausedDurationMs: 0,
    currentExerciseIndex: 0, completedExerciseIds: [], rpeByExercise: {}, loadByExercise: {}, status: 'active',
    ...ensureSessionShape({
      exercises: [
        {
          id: 'squat', name: 'Squat', equipment: ['barbell'], sets: 2, reps: '5',
          plannedRestSeconds: 30,
          setEntries: [{ id: 'one', completed: false, reps: 5, weight: 135 }, { id: 'two', completed: false }],
        },
        { id: 'row', name: 'Row', equipment: ['dumbbell'], sets: 1, reps: '6', setEntries: [{ id: 'three', completed: false }] },
      ],
    }),
  };
}

test('Next logs exactly one set, preserves actual inputs, and advances after the prescribed rest', () => {
  const session = workout();
  const command = { action: 'next' as const, workoutInstanceId: 'instance', exerciseId: 'squat', setId: 'one', now: 5000 };
  const first = reduceStrengthStep(session, null, command)!;
  assert.equal(first.session.exercises[0]?.setEntries[0]?.weight, 135);
  assert.deepEqual(first.session.exercises[0]?.setEntries.map(value => value.completed), [true, false]);
  assert.equal(first.session.currentExerciseIndex, 0);
  assert.equal(first.restTimer?.endsAt, 35_000);
  assert.equal(reduceStrengthStep(first.session, first.restTimer, { ...command, now: 35_000 }), null);
  assert.equal(reduceStrengthStep(first.session, first.restTimer, { ...command, setId: 'two', now: 6000 }), null);
  assert.equal(reduceStrengthStep(first.session, first.restTimer, { ...command, action: 'skip_rest', setId: 'two' }), null);
  const skipped = reduceStrengthStep(first.session, first.restTimer, { ...command, action: 'skip_rest' })!;
  assert.equal(skipped.restTimer, null);
  const second = reduceStrengthStep(skipped.session, null, { ...command, setId: 'two', now: 6000 })!;
  assert.deepEqual(second.session.completedExerciseIds, ['squat']);
  assert.equal(strengthWorkoutSets(second.session, true)[0]?.setNumber, 1);
  assert.equal(strengthWorkoutSets(second.session, true)[0]?.exerciseNumber, 2);
  assert.ok(pendingStrengthRest(second.session, second.restTimer, 7000));
  assert.equal(pendingStrengthRest(second.session, second.restTimer, 36_000), null);
  const last = reduceStrengthStep(second.session, second.restTimer, { ...command, exerciseId: 'row', setId: 'three', now: 36_000 })!;
  assert.equal(last.session.status, 'active', 'the last set does not finish the workout');
  assert.deepEqual(last.session.completedExerciseIds, ['squat', 'row']);
  assert.equal(strengthWorkoutSets(last.session, true).length, 0);
});

test('paused, wrong-recording and stale set controls never mutate the workout', () => {
  const command = { action: 'next' as const, workoutInstanceId: 'instance', exerciseId: 'squat', setId: 'one', now: 5000 };
  const session = workout();
  assert.equal(reduceStrengthStep(session, null, { ...command, workoutInstanceId: 'old-instance' }), null);
  assert.equal(reduceStrengthStep(session, null, { ...command, setId: 'old-set' }), null);
  const paused = reduceStrengthStep(session, null, { ...command, action: 'pause' })!;
  assert.equal(paused.session.status, 'paused');
  assert.equal(reduceStrengthStep(paused.session, null, command), null);
  const resumed = reduceStrengthStep(paused.session, null, { ...command, action: 'resume', now: 6000 })!;
  assert.equal(resumed.session.pausedDurationMs, 1000);
  assert.equal(reduceStrengthStep(resumed.session, null, { ...command, now: 7000, restEnabled: false })?.restTimer, null);
});

test('new Lock Screen set intents and Watch replies require exact workout identity and preserve an explicit Finish', () => {
  const actions = readFileSync('targets/StrideRunLiveActivity/_shared/StrideControlIntents.swift', 'utf8');
  const native = readFileSync('modules/stride-live-activity/ios/Core/StrideStrengthControl.swift', 'utf8');
  const watch = readFileSync('targets/StrideOSWatch/StrideWatchWorkoutManager.swift', 'utf8');
  const phone = readFileSync('modules/stride-watch-connectivity/ios/StrideWatchConnectivityModule.swift', 'utf8');
  assert.match(actions, /StrideStrengthControl.perform/);
  assert.doesNotMatch(actions, /strength_complete|advanceStrengthSet|MarkSetCompleteIntent/);
  assert.match(native, /set.exerciseId == exerciseId, set.setId == setId/);
  assert.match(native, /state.workoutInstanceId == workoutInstanceId/);
  assert.match(native, /guard state\.perform[^\n]*write\(state\) else \{\s+var response = watchSnapshot\(previous, accepted: false\)/);
  assert.match(native, /latest.workoutInstanceId == workoutInstanceId/);
  assert.match(phone, /owned.nonce == nonce && owned.epoch == epoch/);
  assert.match(watch, /connection.activationState == .activated, connection.isReachable/);
  assert.match(watch, /if accepted, action != "status", update.hapticsEnabled/);
  assert.match(watch, /play\(\.notification\)/);
});
