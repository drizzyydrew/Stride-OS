import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { Activity } from '../../src/types/activity';
import type { DailyReadiness } from '../../src/types/readiness';
import {
  ANALYTICS_PRESETS, resolveAnalyticsRange, summarizeAnalytics, validAnalyticsDates, type AnalyticsRange,
} from '../../src/utils/analyticsRangeEngine';
import { addDaysToDateOnly, dateOnlyToLocalTimestamp } from '../../src/utils/dateOnly';

function checkCompleteBuckets(range: AnalyticsRange) {
  assert.equal(range.buckets[0]?.start, range.start);
  assert.equal(range.buckets.at(-1)?.end, range.end);
  for (const [i, bucket] of range.buckets.entries()) {
    assert.ok(bucket.start <= bucket.end);
    if (i > 0) assert.equal(bucket.start, addDaysToDateOnly(range.buckets[i - 1]!.end, 1));
  }
}

test('Analytics presets use full inclusive calendar windows with gapless buckets', () => {
  const weeks = resolveAnalyticsRange(ANALYTICS_PRESETS[1], '2026-11-29');
  assert.equal(weeks.start, '2026-10-05');
  assert.equal(weeks.end, '2026-11-29');
  assert.equal(weeks.buckets.length, 8);
  checkCompleteBuckets(weeks);

  for (const end of ['2026-08-30', '2026-08-31', '2028-02-29']) {
    for (const [preset, count] of [[ANALYTICS_PRESETS[3], 6], [ANALYTICS_PRESETS[4], 12]] as const) {
      const months = resolveAnalyticsRange(preset, end);
      assert.equal(months.buckets.length, count);
      assert.equal(months.unit, 'months');
      checkCompleteBuckets(months);
    }
  }
});

test('Custom dates accept a single day and reject reversal, invalid dates, and future events', () => {
  const today = '2026-03-08';
  assert.equal(validAnalyticsDates({ start: today, end: today }, today), true);
  assert.equal(validAnalyticsDates({ start: '2026-03-08', end: '2026-03-07' }, today), false);
  assert.equal(validAnalyticsDates({ start: '2026-02-30', end: today }, today), false);
  assert.equal(validAnalyticsDates({ start: today, end: '2026-03-09' }, today), false);
  const single = resolveAnalyticsRange({ start: today, end: today }, today);
  assert.deepEqual(single.buckets, [{ start: today, end: today }]);
  const long = resolveAnalyticsRange({ start: '2023-03-07', end: today }, today);
  assert.ok(long.buckets.length <= 12);
  checkCompleteBuckets(long);
});

test('Analytics shares exact dates across views, counts missing distance honestly, and keeps each workout in one bucket', () => {
  const end = '2026-03-09';
  const range = resolveAnalyticsRange({ start: '2026-03-02', end }, end);
  const workout = (date: string, changes: Partial<Activity> = {}): Activity => ({
    status: 'completed',
    activityType: 'running',
    startTime: dateOnlyToLocalTimestamp(date),
    metrics: { distanceMeters: 5000, durationSeconds: 1800 },
    ...changes,
  } as Activity);
  const activities = [
    workout('2026-03-01'),
    workout('2026-03-02', { startTime: dateOnlyToLocalTimestamp('2026-03-02', 0) }),
    workout('2026-03-08', { startTime: dateOnlyToLocalTimestamp('2026-03-08', 23) }),
    workout(end, { metrics: { durationSeconds: 900 } }),
    workout(end, { activityType: 'strength' }),
    workout(end, { status: 'skipped' }),
    workout('2026-03-10'),
  ];
  const history = [
    { date: '2026-03-01', score: 99 },
    { date: '2026-03-08', score: 0 },
    { date: end, score: 82 },
  ] as DailyReadiness[];
  const { run, strength, recovery } = summarizeAnalytics(activities, history, range, dateOnlyToLocalTimestamp(end, 13));
  assert.equal(run.count, 3);
  assert.equal(run.distance, 10_000);
  assert.equal(run.timedRuns, 2);
  assert.equal(run.averageSecondsPerMeter, 0.36);
  assert.deepEqual(run.buckets.map(bucket => [bucket.count, bucket.value]), [[2, 10_000], [1, null]]);
  assert.deepEqual(strength.buckets.map(bucket => bucket.count), [0, 1]);
  assert.equal(recovery.average, 41);
  assert.deepEqual(recovery.buckets.map(bucket => bucket.value), [0, 82]);
});

test('Analytics uses one date selector for all panels and opens the existing Today check-in', () => {
  const analytics = readFileSync('app/(tabs)/analytics/index.tsx', 'utf8');
  const today = readFileSync('app/(tabs)/dashboard/index.tsx', 'utf8');
  assert.match(analytics, /\['Run', 'Strength', 'Recovery'\]/);
  assert.match(analytics, /useState<AnalyticsSelection>\(ANALYTICS_PRESETS\[1\]\)/);
  assert.match(analytics, /summarizeAnalytics\(activities, checkIns, range, now\)/);
  assert.match(analytics, /validAnalyticsDates\(customDraft, today\)/);
  assert.match(analytics, /params: \{ checkIn: '1' \}/);
  assert.match(today, /if \(checkIn !== '1'\) return;\s*setCheckInOpen\(true\);/);
});
