import { buildPerformanceForecast, type PerformanceForecastMetric, type TrainingOutlook, type TrainingOutlookInput } from './trainingOutlook';

export type ForecastMetricKey = PerformanceForecastMetric['key'];

type ForecastChart =
  | { kind: 'window'; start: number; end: number; today: string; goal: string }
  | { kind: 'score'; value: number }
  | { kind: 'load'; recent: number; baseline: number };

export type ForecastReport = {
  key: ForecastMetricKey;
  label: string;
  value: string;
  context: string;
  takeaway: string;
  method: string;
  chart?: ForecastChart;
};

const DAY_MS = 86_400_000;
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function dayTimestamp(date?: string): number {
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + 'T00:00:00Z') : NaN;
}

export function forecastDaysToRace(today: string, raceDate?: string): number | undefined {
  const days = (dayTimestamp(raceDate) - dayTimestamp(today)) / DAY_MS;
  return Number.isFinite(days) && days >= 0 ? days : undefined;
}

export function buildForecastReports(
  outlook: TrainingOutlook,
  input: Pick<TrainingOutlookInput, 'trainingPhase' | 'decisionSnapshot' | 'readinessScore'> & { today: string; raceDate?: string },
): ForecastReport[] {
  const daysToRace = forecastDaysToRace(input.today, input.raceDate);
  const forecast = buildPerformanceForecast(outlook, { ...input, weeksToRace: daysToRace == null ? undefined : daysToRace / 7 });
  const readinessMetric = forecast.metrics.find(metric => metric.key === 'race_readiness');
  const hasReadiness = outlook.status !== 'insufficient_history' && readinessMetric != null;
  const checkInContext = input.readinessScore == null ? 'No check-in today' : 'Includes today’s check-in';
  const hasLoad = outlook.loadState !== 'insufficient_data' && outlook.loadTrend.chronic > 0;
  const load = outlook.loadTrend;

  // Anchor the taper window to the actual event date. A near race can
  // be inside the window already, so show only dates still ahead.
  const today = dayTimestamp(input.today);
  const race = dayTimestamp(input.raceDate);
  const start = daysToRace == null ? 0 : Math.max(0, daysToRace - (daysToRace > 14 ? 21 : 7));
  const end = daysToRace == null ? 0 : Math.max(start, daysToRace - (daysToRace > 14 ? 7 : 0));
  const hasPeak = daysToRace != null && daysToRace <= 364 && outlook.dateClaimAllowed;
  const peakWindow = hasPeak
    ? [shortDate.format(today + start * DAY_MS), shortDate.format(today + end * DAY_MS)].filter((date, index, dates) => date !== dates[index - 1]).join('–')
    : 'Unavailable';
  const peakContext = daysToRace == null
    ? 'Set a race date'
    : daysToRace > 364
      ? 'Race is over a year away'
      : hasPeak ? 'Estimated window' : 'More history needed';

  return [
    {
      key: 'peak_window',
      label: 'Peak Window',
      value: peakWindow,
      context: peakContext,
      takeaway: hasPeak ? 'Use this window to plan your final race preparation.' : '',
      method: 'The window uses your scheduled race and places the estimate near your taper. It requires at least eight weeks of training history and 16 completed sessions. It can change when your race or plan changes.',
      chart: hasPeak && daysToRace > 0
        ? { kind: 'window', start: start / daysToRace, end: end / daysToRace, today: shortDate.format(today), goal: shortDate.format(race) }
        : undefined,
    },
    {
      key: 'race_readiness',
      label: 'Race Readiness',
      value: hasReadiness ? readinessMetric.valueLabel : 'Building baseline',
      context: checkInContext,
      takeaway: hasReadiness ? readinessMetric.summary : 'Log more training to see a readiness estimate here.',
      method: 'The estimate weights readiness at 55%, load balance at 25%, and training history confidence at 20%. When you skip a check-in, the model estimates the readiness input from your training outlook.',
      chart: hasReadiness ? { kind: 'score', value: readinessMetric.headlinePercent } : undefined,
    },
    {
      key: 'training_load_trend',
      label: 'Training Load Trend',
      value: hasLoad ? outlook.loadStateLabel : 'Building baseline',
      context: hasLoad ? `${Math.round(load.ratio * 100)}% of baseline` : 'More history needed',
      takeaway: !hasLoad
        ? 'Log more training to establish your workload baseline.'
        : load.ratio > 1 ? 'Recent workload is above your baseline.'
          : load.ratio < 1 ? 'Recent workload is below your baseline.'
            : 'Recent workload is in line with your baseline.',
      method: 'Average daily whole-body load over the past 7 days is divided by the 42-day daily average. Those windows both include recent sessions. This measures training workload.',
      chart: hasLoad ? { kind: 'load', recent: load.acute, baseline: load.chronic } : undefined,
    },
  ];
}
