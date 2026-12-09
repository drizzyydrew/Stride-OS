import { normalizeSupportingGoals } from './trainingGoals';
import type { TrainingGoalType, RacePriority } from '../types/plan';
import type { RaceDistance } from '../types/training';
import { isValidDateOnly } from './dateOnly';
import { normalizeGoalIntent } from './goalIntent';
import type { GoalIntent } from '../types/goalIntent';

export type ProAccessStatus = 'included' | 'active' | 'checking' | 'inactive' | 'unavailable' | 'signed-out';
export type ProFeature = 'personalized-plans' | 'week-rebuild' | 'movement-lab' | 'custom-routes' | 'custom-workouts' | 'schedule-changes' | 'forecasts';
export type ProAccess = { status: ProAccessStatus; allowed: boolean; message: string };

/** Access never deletes history or media. Free data controls remain separate
 * from paid builders, forecasts and Movement Lab playback/results. */
export function evaluateProAccess(input: {
  billingEnabled: boolean;
  billingConfigured: boolean;
  owner: string | null;
  localAccess: boolean;
  online: boolean;
  membershipOwner: string | null;
  isPro: boolean;
  isLoading: boolean;
  error: string | null;
}, feature: ProFeature = 'personalized-plans'): ProAccess {
  const featureName: Record<ProFeature, string> = {
    'personalized-plans': 'Personalized training plans',
    'week-rebuild': 'Automatic plan adjustments',
    'movement-lab': 'Movement Lab recordings, playback, results and assessments',
    'custom-routes': 'Custom route builders',
    'custom-workouts': 'Custom workout builders and saved workout templates',
    'schedule-changes': 'Training schedule changes',
    'forecasts': 'Performance forecasts',
  };
  const retained = feature === 'movement-lab'
    ? 'Your saved media and results are retained for when Pro resumes. Export and deletion remain available without Pro.'
    : 'Your training history, workout tracking and data controls remain available.';
  if (!input.billingEnabled) return { status: 'included', allowed: true, message: '' };
  if (!input.owner || !input.localAccess) return { status: 'signed-out', allowed: false, message: 'Sign in with the account that owns this training history.' };
  if (!input.billingConfigured || !input.online) return { status: 'unavailable', allowed: false, message: `Connect to the internet to verify membership. ${retained}` };
  if (input.error && input.membershipOwner === input.owner) return { status: 'unavailable', allowed: false, message: `Membership could not be verified. Retry online. ${retained}` };
  if (input.membershipOwner !== input.owner || input.isLoading) return { status: 'checking', allowed: false, message: 'Checking your membership…' };
  return input.isPro
    ? { status: 'active', allowed: true, message: '' }
    : { status: 'inactive', allowed: false, message: `${featureName[feature]} are included with StrideOS Pro. ${retained}` };
}

export function adaptationNeedsPro(overlays: ReadonlyArray<{ action: string }>, requiresPro?: 'week-rebuild'): boolean {
  // Editing the plan/schedule is Pro. Recording actual performance, skipped
  // outcomes, corrections and stopping an active workout remain independent.
  return requiresPro === 'week-rebuild' || overlays.length > 0;
}

export function onboardingTrainingChoice(input: { billingEnabled: boolean; hasExistingPlan: boolean; proAllowed: boolean }): 'preserve' | 'structured' | 'open' {
  if (input.hasExistingPlan) return 'preserve';
  return !input.billingEnabled || input.proAllowed ? 'structured' : 'open';
}

/** A route hint can restore setup inputs, never activate a plan or replace one. */
export function onboardingGoalDraft(input: {
  source: unknown; openTraining: boolean; hasProgrammedBefore: boolean; today: string;
  data: { goalIntent?: GoalIntent; goalRaceLabel?: string; secondaryGoalTypes?: TrainingGoalType[]; goalType?: TrainingGoalType; raceName?: string; raceDate?: string; raceDistance?: RaceDistance; racePriority?: RacePriority };
}): { goalIntent?: GoalIntent; secondaryGoalTypes?: TrainingGoalType[]; goalType: TrainingGoalType; title: string; raceName: string; raceDate?: string; distance: RaceDistance; priority: RacePriority } | null {
  if ((input.source !== 'onboarding' && !input.data.goalIntent) || !input.openTraining || input.hasProgrammedBefore) return null;
  const { data } = input;
  const goalType = ['race_prep', 'general_running', 'get_faster', 'general_strength', 'hybrid'].includes(data.goalType ?? '') ? data.goalType! : 'general_running';
  const raceName = typeof data.raceName === 'string' ? data.raceName : '';
  const raceDate = data.raceDate && isValidDateOnly(data.raceDate) && data.raceDate >= input.today ? data.raceDate : undefined;
  const distance = ['5k', '10k', 'half_marathon', 'marathon'].includes(data.raceDistance ?? '') ? data.raceDistance! : '5k';
  const priority = ['A', 'B', 'tune_up'].includes(data.racePriority ?? '') ? data.racePriority! : 'A';
  const secondaryGoalTypes = normalizeSupportingGoals(goalType, data.secondaryGoalTypes);
  const goalIntent = normalizeGoalIntent(data.goalIntent);
  return { goalType, ...(goalIntent ? { goalIntent } : {}), ...(secondaryGoalTypes.length ? { secondaryGoalTypes } : {}), title: data.goalRaceLabel?.trim() || raceName, raceName, raceDate, distance, priority };
}
