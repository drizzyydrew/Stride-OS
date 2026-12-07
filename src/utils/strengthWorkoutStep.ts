import { toggleSetCompleted, type ActiveStrengthSession } from './strengthSession';

export type StrengthRestTimer = {
  workoutId: string;
  exerciseId: string;
  setId: string;
  endsAt: number;
};

export type StrengthWorkoutSet = {
  exerciseId: string;
  exerciseName: string;
  exerciseNumber: number;
  exerciseCount: number;
  setId: string;
  setNumber: number;
  setCount: number;
  restSeconds: number;
};

export type StrengthStepCommand = {
  id?: string;
  workoutInstanceId: string;
  exerciseId: string;
  setId: string;
  action: 'next' | 'skip_rest' | 'pause' | 'resume';
  now?: number;
  restEnabled?: boolean;
  restEndsAt?: number;
};

export function strengthWorkoutSets(session: ActiveStrengthSession, restEnabled: boolean): StrengthWorkoutSet[] {
  const ordered = [
    ...session.exercises.slice(session.currentExerciseIndex),
    ...session.exercises.slice(0, session.currentExerciseIndex),
  ];
  return ordered.flatMap(exercise => {
    if (exercise.skipped || session.completedExerciseIds.includes(exercise.id)) return [];
    return exercise.setEntries.flatMap((set, index) => {
      if (set.completed) return [];
      const restSeconds = set.restSeconds ?? exercise.plannedRestSeconds ?? 0;
      return [{
        exerciseId: exercise.id,
        exerciseName: exercise.name,
        exerciseNumber: session.exercises.indexOf(exercise) + 1,
        exerciseCount: session.exercises.length,
        setId: set.id,
        setNumber: index + 1,
        setCount: exercise.setEntries.length,
        restSeconds: restEnabled && !set.isWarmup && Number.isFinite(restSeconds)
          ? Math.max(0, Math.min(600, Math.floor(restSeconds))) : 0,
      }];
    });
  });
}

export function pendingStrengthRest(session: ActiveStrengthSession, timer: StrengthRestTimer | null, now: number) {
  return timer?.workoutId === session.workoutInstanceId && timer.endsAt > now ? timer : null;
}

export function reduceStrengthStep<S extends ActiveStrengthSession>(
  session: S,
  timer: StrengthRestTimer | null,
  command: StrengthStepCommand,
): { session: S; restTimer: StrengthRestTimer | null } | null {
  if (session.workoutInstanceId !== command.workoutInstanceId) return null;
  const now = command.now ?? Date.now();
  if (!Number.isFinite(now) || now < session.startedAt) return null;
  if (command.action === 'pause') {
    if (session.status !== 'active') return null;
    return { session: { ...session, status: 'paused', pausedAt: now }, restTimer: timer };
  }
  if (command.action === 'resume') {
    if (session.status !== 'paused') return null;
    return {
      session: {
        ...session, status: 'active', pausedAt: null,
        pausedDurationMs: session.pausedDurationMs + Math.max(0, now - (session.pausedAt ?? now)),
      },
      restTimer: timer,
    };
  }
  if (session.status !== 'active') return null;

  if (command.action === 'skip_rest') {
    if (timer?.workoutId !== session.workoutInstanceId || timer.exerciseId !== command.exerciseId || timer.setId !== command.setId) return null;
    return { session, restTimer: null };
  }
  if (pendingStrengthRest(session, timer, now)) return null;

  const [step] = strengthWorkoutSets(session, command.restEnabled !== false);
  if (!step || step.exerciseId !== command.exerciseId || step.setId !== command.setId) return null;
  const updated = toggleSetCompleted(session, step.exerciseId, step.setId, true);
  const exercise = updated.exercises[step.exerciseNumber - 1]!;
  const finishedExercise = exercise.setEntries.every(set => set.completed);
  const after = {
    ...session,
    ...updated,
    completedExerciseIds: finishedExercise ? [...session.completedExerciseIds, exercise.id] : session.completedExerciseIds,
  };
  const [next] = strengthWorkoutSets(after, false);
  const end = command.restEndsAt ?? now + step.restSeconds * 1000;
  return {
    session: { ...after, currentExerciseIndex: next ? next.exerciseNumber - 1 : step.exerciseNumber - 1 },
    restTimer: Number.isFinite(end) && end > now && end <= now + 600_000
      ? { workoutId: session.workoutInstanceId, exerciseId: step.exerciseId, setId: step.setId, endsAt: end } : null,
  };
}
