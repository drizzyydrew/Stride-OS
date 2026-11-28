import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Activity } from '../../types/activity';
import { readinessAdjustment, trainingDay, trainingPointsSummary, trainingRewardFor } from '../trainingRewards';

function stamp(day: number, hour = 12) {
  return new Date(2026, 10, day, hour).getTime();
}

function run(id: string, day: number, distanceMeters: number, rpe: number, overrides: Partial<Activity> = {}): Activity {
  const startTime = stamp(day);
  return {
    id, activityType: 'running', source: 'tracked', status: 'completed', scheduled: false,
    startTime, endTime: startTime + 1800_000, indoor: false, rpe,
    metrics: { durationSeconds: 1800, distanceMeters, distanceSource: 'gps' },
    trainingLoad: { method: 'session_rpe', confidence: 'high', wholeBody: 60, running: 60,
      walking: 0, strength: 0, crossTraining: 0, impactBearing: 60, nonImpactAerobic: 0 },
    createdAt: startTime, updatedAt: startTime, ...overrides,
  };
}

const history = [3, 10, 17, 23].map(day => run('run-' + day, day, 10_000, 5));

test('a major distance spike needs independently high effort and baseline evidence', () => {
  assert.equal(trainingRewardFor(run('normal', 27, 11_000, 5), history, stamp(27, 13))?.points, 14);
  assert.equal(trainingRewardFor(run('long', 27, 14_000, 5), history, stamp(27, 13))?.points, 10);
  const spike = trainingRewardFor(run('spike', 27, 14_000, 7), history, stamp(27, 13));
  assert.equal(spike?.reason, 'spike');
  assert.equal(spike?.points, 10);
  assert.equal(trainingRewardFor(run('cold', 27, 14_000, 7), history.slice(0, 2), stamp(27, 13))?.points, 10);
});

test('an extra unplanned workout, late entry, or Health import cannot farm points', () => {
  const first = run('first', 27, 10_000, 5);
  first.trainingReward = trainingRewardFor(first, history, stamp(27, 13));
  assert.equal(trainingRewardFor(run('extra', 27, 10_000, 5), [...history, first], stamp(27, 13))?.reason, 'limit');
  assert.equal(trainingRewardFor(run('backdated', 26, 10_000, 5), history, stamp(27, 13)), undefined);
  assert.equal(trainingRewardFor(run('restored', 27, 10_000, 5, { source: 'healthkit' }), history, stamp(27, 13)), undefined);
});

test('only separate planned slots on the same day can both earn points', () => {
  const first = run('first', 27, 10_000, 5, { scheduled: true, scheduledSessionId: 'run' });
  first.trainingReward = trainingRewardFor(first, history, stamp(27, 13));
  const second = run('second', 27, 10_000, 5, { scheduled: true, scheduledSessionId: 'lift' });
  second.trainingReward = trainingRewardFor(second, [...history, first], stamp(27, 13));
  assert.equal(second.trainingReward?.points, 14);
  assert.equal(trainingRewardFor(run('dupe', 27, 10_000, 5, { scheduledSessionId: 'run' }), [...history, first], stamp(27, 13))?.points, 0);
  assert.equal(trainingRewardFor(run('third', 27, 10_000, 5, { scheduledSessionId: 'third' }), [...history, first, second], stamp(27, 13))?.points, 0);
});

test('a short lift or planned slot cannot earn points or advance a streak', () => {
  const now = stamp(27, 13);
  const shortLift = run('short-lift', 27, 0, 8, {
    activityType: 'strength', scheduled: true, scheduledSessionId: 'lift',
    metrics: { durationSeconds: 60, strength: { sets: 1 } },
  });
  const shortRun = run('short-run', 27, 450, 5, {
    scheduled: true, scheduledSessionId: 'run',
    metrics: { durationSeconds: 900, activeTimeSeconds: 180, elapsedTimeSeconds: 900 },
  });
  for (const activity of [shortLift, shortRun]) {
    activity.trainingReward = trainingRewardFor(activity, history, now);
    assert.equal(activity.trainingReward?.reason, 'too_short');
    assert.equal(activity.trainingReward?.points, 0);
  }
  const result = trainingPointsSummary([shortLift, shortRun], [trainingDay(stamp(25)), trainingDay(stamp(26))], [], now);
  assert.equal(result.workoutPoints, 0);
  assert.equal(result.streakPoints, 0);
  assert.equal(result.streak, 2);
  const qualified = { ...shortLift, id: 'later-lift', metrics: { ...shortLift.metrics, durationSeconds: 300, activeTimeSeconds: 300 } };
  assert.equal(trainingRewardFor(qualified, [shortLift, shortRun], now)?.points, 10);
});

test('rest acknowledgments count once before midnight and recovery releases without paying points', () => {
  const spike = run('spike', 27, 14_000, 8);
  spike.trainingReward = trainingRewardFor(spike, history, stamp(27, 13));
  const restDays = [trainingDay(stamp(25)), trainingDay(stamp(26)), trainingDay(stamp(27))];
  const after = trainingDay(stamp(28));
  const before = trainingPointsSummary([spike], restDays, ['badge', 'badge'], stamp(27, 14));
  assert.deepEqual(before, { workoutPoints: 10, streakPoints: 2, badgePoints: 25, streak: 3, lifetime: 37, recoveryAdjustment: -4 });
  const next = trainingPointsSummary([spike], restDays, ['badge'], stamp(28, 13), [after, after]);
  assert.deepEqual(next, { workoutPoints: 10, streakPoints: 2, badgePoints: 25, streak: 3, lifetime: 37, recoveryAdjustment: -2 });
  const later = trainingPointsSummary([spike], restDays, ['badge'], stamp(29, 14), [after]);
  assert.deepEqual(later, { workoutPoints: 10, streakPoints: 2, badgePoints: 25, streak: 0, lifetime: 37, recoveryAdjustment: 0 });
  assert.equal(readinessAdjustment(null, false), 0);
  assert.equal(readinessAdjustment(82, true), 1);
  assert.equal(readinessAdjustment(44, false), -2);
});

test('a Build 129 flagged workout restores completion credit and maintains the local streak', () => {
  const old = run('legacy-spike', 27, 14_000, 8);
  old.trainingReward = { ...trainingDay(stamp(27, 13)), points: 0, reason: 'spike' };
  const previousDays = [25, 26].map(day => trainingDay(stamp(day)));
  const result = trainingPointsSummary([old], previousDays, [], stamp(27, 14));
  assert.equal(result.lifetime, 12);
  assert.equal(result.streak, 3);
  assert.equal(trainingRewardFor(run('another', 27, 10_000, 5), [...history, old], stamp(27, 15))?.reason, 'limit');
});
