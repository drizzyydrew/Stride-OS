import type { CompletedSet, RepScheme, StrengthGoal, StrengthLogRecord } from '../types/strength';
import { lastRecordedExercise } from './exerciseVolume';
import { generateSetId, type ActiveSetEntry, type ActiveStrengthExercise, type EquipmentType } from './strengthSession';

export type StrengthWorkoutPurpose = StrengthGoal | 'strength' | 'running_support' | 'endurance' | 'activation' | 'recovery';

const INTENTION: Record<StrengthWorkoutPurpose, { label: string; guidance: string; defaultRpe: number }> = {
  force_production: { label: 'Strength', guidance: 'Build force with controlled working sets and enough rest to repeat the effort.', defaultRpe: 8 },
  strength: { label: 'Strength', guidance: 'Build force with controlled working sets and enough rest to repeat the effort.', defaultRpe: 7 },
  hypertrophy: { label: 'Muscle growth', guidance: 'Use controlled repetitions and leave the prescribed reps in reserve.', defaultRpe: 8 },
  endurance: { label: 'Muscular endurance', guidance: 'Repeat steady, controlled work with a load you can sustain.', defaultRpe: 6 },
  running_economy: { label: 'Running support', guidance: 'Build repeatable force while keeping enough energy for your runs.', defaultRpe: 6 },
  running_support: { label: 'Running support', guidance: 'Build repeatable force while keeping enough energy for your runs.', defaultRpe: 6 },
  power: { label: 'Power', guidance: 'Move quickly and cleanly. Stop a set when speed or landing control falls off.', defaultRpe: 6 },
  tendon_capacity: { label: 'Tendon capacity', guidance: 'Build tolerance with steady loading and controlled repetitions.', defaultRpe: 6 },
  injury_resilience: { label: 'Technique and control', guidance: 'Practice controlled movement and choose a comfortable range.', defaultRpe: 5 },
  maintenance: { label: 'Maintenance', guidance: 'Keep familiar movements and use a repeatable effort.', defaultRpe: 6 },
  deload: { label: 'Deload', guidance: 'Use an easier dose and leave extra reps in reserve.', defaultRpe: 5 },
  taper_support: { label: 'Taper support', guidance: 'Keep movements familiar and finish feeling fresh.', defaultRpe: 5 },
  activation: { label: 'Activation', guidance: 'Use easy prep work and stop while the movements feel fresh.', defaultRpe: 3 },
  recovery: { label: 'Recovery', guidance: 'Use gentle movement at an easy effort.', defaultRpe: 3 },
};

export function strengthWorkoutIntention(purpose?: StrengthWorkoutPurpose) {
  return INTENTION[purpose ?? 'maintenance'];
}

const LOAD_BASED_EQUIPMENT = new Set<EquipmentType>(['barbell', 'dumbbell', 'kettlebell', 'machine', 'cable']);

export function exerciseEffortTarget(exercise: {
  plannedRpe?: number;
  repScheme?: RepScheme;
  equipmentType?: EquipmentType;
}, purpose?: StrengthWorkoutPurpose) {
  const supplied = exercise.plannedRpe;
  const rpe = supplied != null && Number.isFinite(supplied) && supplied >= 1 && supplied <= 10
    ? supplied
    : purpose ? strengthWorkoutIntention(purpose).defaultRpe : undefined;
  if (rpe == null) return null;
  const ordinaryReps = exercise.repScheme?.kind === 'reps' || exercise.repScheme?.kind === 'reps_tempo';
  // RIR is more interpretable near the top of the exertion scale. Keep power
  // and movement practice governed by quality, since stopping at slowed
  // repetitions is different from estimating repetitions to failure.
  const rir = ordinaryReps && rpe >= 6 && purpose !== 'power' ? Math.round(10 - rpe) : undefined;
  const scheme = exercise.repScheme;
  const recordedLoadExercise = exercise.equipmentType && LOAD_BASED_EQUIPMENT.has(exercise.equipmentType);
  const percent = (() => {
    if (!recordedLoadExercise || rir == null || scheme?.kind !== 'reps' || scheme.perSide || scheme.repsMin == null) return undefined;
    const min = scheme.repsMin + rir;
    const max = (scheme.repsMax ?? scheme.repsMin) + rir;
    // Invert the existing Epley model for a short, straight set. Round to
    // five-point bands so this never appears to be a measured personal max.
    if (min < 2 || max > 12) return undefined;
    const lower = Math.round((100 / (1 + max / 30)) / 5) * 5;
    const upper = Math.round((100 / (1 + min / 30)) / 5) * 5;
    return lower === upper ? String(lower) : `${lower}–${upper}`;
  })();
  return { rpe, rir, percent };
}

export function strengthExerciseReference(
  history: readonly StrengthLogRecord[], exercise: Pick<ActiveStrengthExercise, 'id' | 'canonicalExerciseId' | 'name' | 'equipmentType'>,
  now = Date.now(),
) {
  return lastRecordedExercise(history, { id: exercise.canonicalExerciseId ?? exercise.id, name: exercise.name }, exercise.equipmentType, now);
}

function historicalLoad(set: CompletedSet): Pick<ActiveSetEntry, 'weight' | 'weightUnit'> {
  if (set.weight != null) {
    return Number.isFinite(set.weight) && set.weight >= 0 && (set.weightUnit === 'lb' || set.weightUnit === 'kg')
      ? { weight: set.weight, weightUnit: set.weightUnit } : {};
  }
  const legacy = set.load?.trim().match(/^(\d+(?:\.\d+)?)\s*(lb|lbs|kg)$/i);
  if (!legacy) return {};
  return { weight: Number(legacy[1]), weightUnit: /^kg$/i.test(legacy[2]!) ? 'kg' : 'lb' };
}

export function canCarryStrengthSets(exercise: Pick<ActiveStrengthExercise, 'skipped' | 'setEntries'>): boolean {
  return !exercise.skipped && !exercise.setEntries.some(set => (!set.isWarmup && set.completed) || set.dropSetGroupId);
}

export function carryStrengthSets(
  exercise: ActiveStrengthExercise,
  prior: readonly CompletedSet[],
): ActiveStrengthExercise {
  if (!canCarryStrengthSets(exercise)) return exercise;
  const existing = exercise.setEntries.filter(set => !set.isWarmup);
  const historical = prior.filter(set => set.completed && !set.isWarmup);
  if (!historical.length || historical.some(set => !!set.dropSetGroupId)) return exercise;
  const scheme = exercise.repScheme;
  const usesReps = scheme && ['reps','reps_hold','reps_tempo'].includes(scheme.kind);
  const conflictingScheme = historical.some(set => (usesReps && !set.reps)
    || (scheme?.kind === 'duration' && !set.holdSeconds) || (scheme?.kind === 'distance' && !set.distanceMeters)
    || (scheme?.kind === 'reps_hold' && !set.holdSeconds));
  if (conflictingScheme) return exercise;

  const repeated: ActiveSetEntry[] = historical.map((set, index) => ({
    id: generateSetId(),
    reps: set.reps,
    ...historicalLoad(set),
    bandLevel: set.bandLevel,
    bandCustomLabel: set.bandCustomLabel,
    holdSeconds: set.holdSeconds,
    distanceMeters: set.distanceMeters,
    restSeconds: existing[index]?.restSeconds,
    completed: false,
    previousPerformance: {
      reps: set.reps, ...historicalLoad(set), rpe: set.rpe,
      holdSeconds: set.holdSeconds, distanceMeters: set.distanceMeters,
    },
  }));
  const modifiedTargets = exercise.modifiedTargets === true || repeated.length !== existing.length
    || repeated.some((set, index) => set.reps !== existing[index]?.reps
      || set.holdSeconds !== existing[index]?.holdSeconds || set.distanceMeters !== existing[index]?.distanceMeters);
  // Preserve warm-ups in their original positions relative to working sets.
  const pending = [...repeated];
  const merged = exercise.setEntries.flatMap(set => {
    if (set.isWarmup) return [set];
    const next = pending.shift();
    return next ? [next] : [];
  });
  return { ...exercise, modifiedTargets, setEntries: [...merged, ...pending] };
}

export function historicalStrengthSetLabel(set: CompletedSet, unit: 'lb' | 'kg'): string {
  const load = historicalLoad(set);
  const factor = load.weightUnit === unit ? 1 : unit === 'lb' ? 2.2046226218 : 1 / 2.2046226218;
  return [
    set.reps ? `${set.reps} reps` : null,
    set.holdSeconds ? `${set.holdSeconds}s` : null,
    set.distanceMeters ? `${set.distanceMeters} m` : null,
    load.weight != null ? `${Math.round(load.weight * factor * 10) / 10} ${unit}` : set.bandCustomLabel ?? set.bandLevel?.replace(/_/g, ' '),
    set.rpe != null ? `RPE ${set.rpe}` : null,
  ].filter(Boolean).join(' · ');
}
