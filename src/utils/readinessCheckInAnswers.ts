import type { ReadinessInputs, ReadinessRatings } from '../types/readiness';

export type ReadinessScale = 'sleep' | keyof ReadinessRatings;
export type ReadinessDraft = Partial<Record<ReadinessScale, number>>;

export const READINESS_SCALES = {
  sleep: { label: 'Sleep duration', max: 12, step: 0.5, initial: 8, anchors: ['0 Hours', '6 Hours', '12 Hours'] },
  sleepQuality: { label: 'Sleep quality', max: 10, step: 1, initial: 5, anchors: ['Worst sleep ever', 'Fair', 'Best sleep of your life'] },
  body: { label: 'Body', max: 10, step: 1, initial: 5, anchors: ['Out of commission', 'Okay', 'Refreshed'] },
  energy: { label: 'Energy', max: 10, step: 1, initial: 5, anchors: ['Low', 'Steady', 'High'] },
  stress: { label: 'Stress', max: 10, step: 1, initial: 5, anchors: ['Low', 'Moderate', 'High'] },
} as const;

export const READINESS_STEPS: readonly (readonly ReadinessScale[])[] = [
  ['sleep', 'sleepQuality'],
  ['body', 'energy', 'stress'],
];

export function formatReadinessAnswer(key: ReadinessScale, value: number): string {
  if (key !== 'sleep') return value + ' / 10';
  const minutes = Math.round(value * 60);
  if (minutes % 30 === 0) return minutes / 60 + ' Hours';
  return Math.floor(minutes / 60) + ' Hours ' + minutes % 60 + ' min';
}

function validRating(value: number | undefined): value is number {
  return value != null && Number.isInteger(value) && value >= 0 && value <= 10;
}

function legacyRating(value: number, invert = false): number | undefined {
  if (!Number.isFinite(value) || value < 1 || value > 5) return undefined;
  const rating = Math.round((value - 1) * 2.5);
  return invert ? 10 - rating : rating;
}

export function readinessDraftFromInputs(inputs?: ReadinessInputs): ReadinessDraft {
  if (!inputs) return {};
  const { ratings, sleepHours, sleepMinutes } = inputs;
  const storedSleep = Number.isInteger(sleepHours) && sleepHours >= 0 && sleepHours <= 14
    && Number.isInteger(sleepMinutes) && sleepMinutes >= 0 && sleepMinutes < 60;
  return {
    sleep: storedSleep && (ratings || sleepHours + sleepMinutes > 0) ? sleepHours + sleepMinutes / 60 : undefined,
    sleepQuality: validRating(ratings?.sleepQuality) ? ratings.sleepQuality : legacyRating(inputs.sleepQuality),
    body: validRating(ratings?.body) ? ratings.body : legacyRating(inputs.bodyStatus),
    energy: validRating(ratings?.energy) ? ratings.energy : legacyRating(inputs.energy),
    stress: validRating(ratings?.stress) ? ratings.stress : legacyRating(inputs.stress, true),
  };
}

export function readinessInputsFromDraft(draft: ReadinessDraft, optionalFactor: string): ReadinessInputs | null {
  const { sleep, sleepQuality, body, energy, stress } = draft;
  if (sleep == null || !Number.isFinite(sleep) || sleep < 0 || sleep >= 15
    || !validRating(sleepQuality) || !validRating(body) || !validRating(energy) || !validRating(stress)) return null;
  const minutes = Math.round(sleep * 60);
  const toTrainingChoice = (rating: number) => Math.round(1 + rating * 0.4);
  return {
    sleepHours: Math.floor(minutes / 60),
    sleepMinutes: minutes % 60,
    sleepQuality: toTrainingChoice(sleepQuality),
    bodyStatus: toTrainingChoice(body),
    energy: toTrainingChoice(energy),
    stress: toTrainingChoice(10 - stress),
    optionalFactor,
    ratings: { sleepQuality, body, energy, stress },
  };
}
