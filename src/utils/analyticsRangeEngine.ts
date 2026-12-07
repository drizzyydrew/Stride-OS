import type { Activity } from '../types/activity';
import type { DailyReadiness } from '../types/readiness';
import {
  addDaysToDateOnly,
  dateOnlyToLocalTimestamp,
  daysInMonth,
  isValidDateOnly,
  timestampToDateOnly,
  type DateOnly,
} from './dateOnly';

export const ANALYTICS_PRESETS = [
  { label: 'Last 4 weeks', weeks: 4 },
  { label: 'Last 8 weeks', weeks: 8 },
  { label: 'Last 12 weeks', weeks: 12 },
  { label: 'Last 6 months', months: 6 },
  { label: 'Last 12 months', months: 12 },
] as const;

export type AnalyticsPreset = (typeof ANALYTICS_PRESETS)[number];
export type CustomAnalyticsDates = { start: DateOnly; end: DateOnly };
export type AnalyticsSelection = AnalyticsPreset | CustomAnalyticsDates;
export type AnalyticsRange = CustomAnalyticsDates & {
  label: string;
  unit: 'weeks' | 'months' | 'periods';
  buckets: CustomAnalyticsDates[];
};

const DAY_MS = 86_400_000;
const numberOfDays = (start: DateOnly, end: DateOnly) => (Date.parse(end) - Date.parse(start)) / DAY_MS + 1;
const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

function addMonthsClamped(date: DateOnly, months: number): DateOnly {
  const local = new Date(dateOnlyToLocalTimestamp(date));
  const shifted = new Date(local.getFullYear(), local.getMonth() + months, 1);
  shifted.setDate(Math.min(local.getDate(), daysInMonth(shifted.getFullYear(), shifted.getMonth())));
  return timestampToDateOnly(shifted.getTime());
}

export function validAnalyticsDates(dates: CustomAnalyticsDates, today: DateOnly): boolean {
  return isValidDateOnly(dates.start) && isValidDateOnly(dates.end)
    && dates.start <= dates.end && dates.end <= today;
}

export function describeAnalyticsDates({ start, end }: CustomAnalyticsDates): string {
  const format = start.slice(0, 4) !== end.slice(0, 4)
    ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : shortDate;
  const first = format.format(dateOnlyToLocalTimestamp(start));
  return start === end ? first : `${first} – ${format.format(dateOnlyToLocalTimestamp(end))}`;
}

export function resolveAnalyticsRange(selection: AnalyticsSelection, today: DateOnly): AnalyticsRange {
  if ('months' in selection) {
    const afterEnd = addDaysToDateOnly(today, 1);
    const start = addMonthsClamped(afterEnd, -selection.months);
    const buckets = Array.from({ length: selection.months }, (_, i) => ({
      start: addMonthsClamped(afterEnd, i - selection.months),
      end: addDaysToDateOnly(addMonthsClamped(afterEnd, i + 1 - selection.months), -1),
    }));
    return { start, end: today, label: selection.label, unit: 'months', buckets };
  }

  const dates = 'weeks' in selection
    ? { start: addDaysToDateOnly(today, 1 - selection.weeks * 7), end: today }
    : selection;
  const { start, end } = dates;
  const label = 'label' in selection ? selection.label : describeAnalyticsDates(dates);
  const days = numberOfDays(start, end);
  const buckets: CustomAnalyticsDates[] = [];

  if (days <= 84) {
    for (let i = 0; i < days; i += 7) {
      buckets.push({ start: addDaysToDateOnly(start, i), end: addDaysToDateOnly(start, Math.min(i + 6, days - 1)) });
    }
    return { start, end, label, unit: 'weeks', buckets };
  }

  // Align custom windows to calendar months. Group longer ranges to cap the
  // number of bars while retaining every date in the requested range.
  const firstMonth = start.slice(0, 7) + '-01';
  const months = (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12
    + Number(end.slice(5, 7)) - Number(start.slice(5, 7)) + 1;
  const step = Math.ceil(months / 12);
  for (let i = 0; i < months; i += step) {
    buckets.push({
      start: i === 0 ? start : addMonthsClamped(firstMonth, i),
      end: i + step >= months ? end : addDaysToDateOnly(addMonthsClamped(firstMonth, i + step), -1),
    });
  }
  return { start, end, label, unit: step === 1 ? 'months' : 'periods', buckets };
}

type Observation = { date: DateOnly; value: number | null };
export type AnalyticsBucket = CustomAnalyticsDates & { label: string; count: number; value: number | null };

function groupObservations(observations: Observation[], range: AnalyticsRange, average = false): AnalyticsBucket[] {
  const month = new Intl.DateTimeFormat(undefined, { month: 'short' });
  return range.buckets.map(bucket => {
    const inputs = observations.filter(item => item.date >= bucket.start && item.date <= bucket.end);
    const values = inputs.flatMap(item => item.value == null ? [] : [item.value]);
    const total = values.reduce((sum, value) => sum + value, 0);
    return {
      ...bucket,
      label: range.unit === 'weeks'
        ? shortDate.format(dateOnlyToLocalTimestamp(bucket.start))
        : month.format(dateOnlyToLocalTimestamp(bucket.end)),
      count: inputs.length,
      value: values.length ? average ? total / values.length : total : null,
    };
  });
}

function positive(value?: number) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function summarizeAnalytics(
  activities: readonly Activity[],
  history: readonly DailyReadiness[],
  range: AnalyticsRange,
  now: number,
) {
  const runs: Observation[] = [];
  const strength: Observation[] = [];
  let distance = 0;
  let paceDistance = 0;
  let paceSeconds = 0;
  let timedRuns = 0;

  for (const activity of activities) {
    if (activity.status === 'skipped' || !Number.isFinite(activity.startTime) || activity.startTime > now) continue;
    const date = timestampToDateOnly(activity.startTime);
    if (date < range.start || date > range.end) continue;
    if (activity.activityType === 'strength') strength.push({ date, value: 1 });
    if (activity.activityType !== 'running') continue;
    const meters = positive(activity.metrics.distanceMeters);
    const seconds = positive(activity.metrics.durationSeconds);
    runs.push({ date, value: meters });
    distance += meters ?? 0;
    if (meters != null && seconds != null) {
      paceDistance += meters;
      paceSeconds += seconds;
      timedRuns += 1;
    }
  }

  const recovery = history.filter(entry => entry.date >= range.start && entry.date <= range.end
    && Number.isFinite(entry.score) && entry.score >= 0 && entry.score <= 100);
  return {
    run: {
      count: runs.length,
      distance,
      averageSecondsPerMeter: paceDistance > 0 ? paceSeconds / paceDistance : null,
      timedRuns,
      buckets: groupObservations(runs, range),
    },
    strength: { count: strength.length, buckets: groupObservations(strength, range) },
    recovery: {
      count: recovery.length,
      average: recovery.length > 0 ? Math.round(recovery.reduce((sum, entry) => sum + entry.score, 0) / recovery.length) : null,
      buckets: groupObservations(recovery.map(entry => ({ date: entry.date, value: entry.score })), range, true),
    },
  };
}
