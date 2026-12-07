import type { CustomRunSegment } from '../types/customWorkout';
import type { TrainingPhase, ProgressionLevel } from '../types/training';

export type AdvancedIntervalEligibilityInput = {
  progressionLevel: ProgressionLevel;
  trainingPhase: TrainingPhase;
  recentConsistentWeeks: number;
  weeklyRunningMinutes: number;
  toleratedLowerIntensityIntervals: boolean;
  hasNearbyHardSession: boolean;
  hasAdjacentHardLowerBodySession?: boolean;
  readinessScore: number;
  hasCurrentSymptoms: boolean;
  beginnerFoundationPlanActive: boolean;
  featureFlagEnabled?: boolean;
};

export type Norwegian4x4Template = {
  id: 'norwegian_4x4';
  title: 'Norwegian 4×4 Intervals';
  warmup: string;
  warmupDurationMinutes: number;
  workIntervals: number;
  workDurationMinutes: number;
  recoveryDurationMinutes: number;
  intensity: string;
  cooldown: string;
  cooldownDurationMinutes: number;
  automaticSchedulingEnabled: boolean;
};

export const NORWEGIAN_4X4_TEMPLATE: Norwegian4x4Template = {
  id: 'norwegian_4x4',
  title: 'Norwegian 4×4 Intervals',
  warmup: 'Progressive warm-up before the first work interval.',
  warmupDurationMinutes: 10,
  workIntervals: 4,
  workDurationMinutes: 4,
  recoveryDurationMinutes: 3,
  intensity: 'Approximately 85–95% of HRmax during work intervals when appropriate.',
  cooldown: 'Easy cool-down after the final work interval.',
  cooldownDurationMinutes: 5,
  automaticSchedulingEnabled: false,
};

export function buildNorwegian4x4Segments(): CustomRunSegment[] {
  const template = NORWEGIAN_4X4_TEMPLATE;
  const segments: CustomRunSegment[] = [{
    id: 'norwegian_warmup', label: 'Warm-up', kind: 'warmup', target: 'time',
    durationMinutes: template.warmupDurationMinutes, targetHrZone: 2,
  }];
  for (let rep = 1; rep <= template.workIntervals; rep += 1) {
    segments.push({
      id: `norwegian_work_${rep}`, label: `Work ${rep}`, kind: 'run', target: 'time',
      durationMinutes: template.workDurationMinutes, targetHrZone: 4,
    });
    if (rep < template.workIntervals) {
      segments.push({
        id: `norwegian_recovery_${rep}`, label: `Recovery ${rep}`, kind: 'recovery', target: 'time',
        durationMinutes: template.recoveryDurationMinutes, targetHrZone: 2,
      });
    }
  }
  segments.push({
    id: 'norwegian_cooldown', label: 'Cool-down', kind: 'cooldown', target: 'time',
    durationMinutes: template.cooldownDurationMinutes, targetHrZone: 2,
  });
  return segments;
}

export function isEligibleForNorwegian4x4(input: AdvancedIntervalEligibilityInput): boolean {
  if (!input.featureFlagEnabled) return false;
  if (input.beginnerFoundationPlanActive) return false;
  if (input.progressionLevel === 'beginner') return false;
  if (input.trainingPhase === 'foundation' || input.trainingPhase === 'base') return false;
  if (input.trainingPhase === 'deload' || input.trainingPhase === 'taper' || input.trainingPhase === 'recovery' || input.trainingPhase === 'transition') return false;
  if (input.recentConsistentWeeks < 8) return false;
  if (input.weeklyRunningMinutes < 180) return false;
  if (!input.toleratedLowerIntensityIntervals) return false;
  if (input.hasNearbyHardSession) return false;
  if (input.hasAdjacentHardLowerBodySession) return false;
  if (input.readinessScore < 70) return false;
  if (input.hasCurrentSymptoms) return false;
  return true;
}
