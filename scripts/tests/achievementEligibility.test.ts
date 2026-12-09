import assert from 'node:assert/strict';
import test from 'node:test';

import { achievementActivities, achievementStartTime, eligibleAchievementRacePrs, eligibleSavedAwards } from '../../src/utils/achievementEligibility';
import { CUMULATIVE_ELEVATION_ACHIEVEMENTS, evaluateAchievementAwards } from '../../src/utils/achievements';
import { evaluateAchievementSystem } from '../../src/utils/achievementSystem';
import type { Activity } from '../../src/types/activity';
import type { RacePR } from '../../src/types/athlete';

const accountDate = '2026-11-12T17:00:00Z';
const start = Date.parse(accountDate);
const now = start + 2 * 86_400_000;
const run = (id: string, startTime: number, elevationGainMeters: number, source: Activity['source'] = 'healthkit') => ({
  id, startTime, status: 'completed', source, activityType: 'running',
  metrics: { distanceMeters: 8000, durationSeconds: 3600, elevationGainMeters },
} as Activity);

test('pre-StrideOS imports stay in history but add no award progress, including mountain milestones', () => {
  const archive = run('archive', start - 86_400_000, 20_000);
  const newRun = run('new', start + 86_400_000, 60);
  const activities = [archive, newRun];
  const since = achievementStartTime(accountDate, undefined, activities, now);
  const eligible = achievementActivities(activities, since);
  assert.deepEqual(eligible, [newRun]);
  assert.equal(activities.length, 2);
  const persisted = eligibleSavedAwards([
    { id: 'elevation_mount_hood', awardedAt: now, supportingActivityIds: ['archive'] },
    { id: 'first_run', awardedAt: now, supportingActivityIds: ['new'] },
  ], activities, since);
  assert.deepEqual(persisted.map(item => item.id), ['first_run']);
  const badges = evaluateAchievementSystem({ activities: eligible, units: 'imperial', awarded: persisted, now });
  const elevation = badges.filter(badge => badge.family === 'elevation');
  assert.equal(elevation.length, CUMULATIVE_ELEVATION_ACHIEVEMENTS.length);
  assert.ok(elevation.every(badge => badge.state === 'locked' && badge.currentProgress === 60 && badge.artworkPath?.endsWith('.png')));
  assert.ok(evaluateAchievementAwards(eligible, [], now).every(award => !award.id.startsWith('elevation_')));
});

test('an earlier genuine StrideOS recording can establish a start date, a historical import cannot', () => {
  const tracked = run('tracked', start - 5000, 0, 'tracked');
  const imported = run('apple', start - 10000, 0);
  assert.equal(achievementStartTime(accountDate, undefined, [tracked, imported], now), tracked.startTime);
  assert.equal(achievementStartTime(undefined, tracked.startTime, [imported], now), tracked.startTime);
  assert.equal(achievementStartTime(undefined, undefined, [imported], now), undefined);
});

test('an old Health race remains training history without qualifying for a PR badge', () => {
  const race = (id: string, date: string, patch?: Partial<RacePR>) => ({
    id, date, distanceKey: '5k', distanceMeters: 5000, distanceLabel: '5K', timeSeconds: 1500,
    official: true, ...patch,
  } as RacePR);
  const beforeSignup = run('old-recorded', start - 1000, 0);
  const archivedPR = race('archive', '2025-11-12');
  const linkedOld = race('linked', '2026-11-12', { source: { kind: 'activity', activityId: beforeSignup.id, ownerUserId: 'owner' } });
  const newPR = race('new', '2026-11-13');
  assert.deepEqual(eligibleAchievementRacePrs([archivedPR, linkedOld, newPR], start, [beforeSignup]), [newPR]);
});
