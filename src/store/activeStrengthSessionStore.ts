import { groupStrengthExercises, addStrengthDropSet } from '../utils/strengthTemplates';
import type { HeartRateSample } from '../types/activity';
import { appendOutdoorHeartRate } from '../utils/outdoorTelemetry';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAppJSONStorage } from './persistStorage';
import { pendingStrengthRest, reduceStrengthStep, strengthWorkoutSets, type StrengthRestTimer, type StrengthStepCommand, type StrengthWorkoutSet } from '../utils/strengthWorkoutStep';
import { buildWorkoutInstanceId, synthesizeWorkoutInstanceId } from '../utils/workoutInstance';
import {
  addExercise as addExerciseReducer,
  addSet as addSetReducer,
  duplicateSet as duplicateSetReducer,
  editSet as editSetReducer,
  ensureSessionShape,
  removeExercise as removeExerciseReducer,
  removeSet as removeSetReducer,
  reorderExercise as reorderExerciseReducer,
  skipExercise as skipExerciseReducer,
  substituteExercise as substituteExerciseReducer,
  toggleSetCompleted as toggleSetCompletedReducer,
  toggleSetWarmup as toggleSetWarmupReducer,
  type ActiveSetEntry,
  type ActiveStrengthExercise,
  type ActiveStrengthSession as BaseActiveStrengthSession,
  type AddExerciseInput,
  type BandLevel,
  type EquipmentType,
} from '../utils/strengthSession';

export type { ActiveSetEntry, ActiveStrengthExercise, AddExerciseInput, BandLevel, EquipmentType } from '../utils/strengthSession';

// Which screen a live strength session belongs to — kept here (not in the
// pure strengthSession.ts reducer module) because it's navigation/UI
// concern, not session-data shape.
export type ActiveStrengthSource = 'training_block' | 'preset' | 'custom';

export type ActiveStrengthSession = BaseActiveStrengthSession & { source: ActiveStrengthSource };

// Loose exercise shape accepted by startSession — training_block/preset
// launch sites don't have setEntries/equipmentType yet; ensureSessionShape
// synthesizes them from sets/reps/equipment, exactly like legacy-draft
// rehydrate does below.
export type StartSessionExerciseInput = {
  id: string;
  name: string;
  sets: number;
  reps: string;
  equipment: string[];
  notes?: string;
  plannedRpe?: number;
  plannedRestSeconds?: number;
  plannedLoadTarget?: string;
  equipmentType?: EquipmentType;
  setEntries?: ActiveSetEntry[];
};

type StartSessionInput = {
  templateId?: string;
  source: ActiveStrengthSource;
  trackingContext?: import('../utils/strengthSession').TrainingBlockTrackingContext;
  workoutId: string;
  workoutName: string;
  plannedDurationMin: number;
  exercises: StartSessionExerciseInput[];
  // Present when launched against a scheduled session (Do My Own Workout) —
  // used to link the finished Activity and drive substitution classification.
  scheduledSessionId?: string;
  scheduledCategory?: string;
  workoutInstanceId?: string;
};

type ActiveStrengthSessionStore = {
  session: ActiveStrengthSession | null;
  restTimer: StrengthRestTimer | null;
  strengthStepReceipts: string[];
  getStrengthStep: (now?: number) => StrengthWorkoutSet | null;
  applyStrengthStep: (command: StrengthStepCommand) => boolean;
  retireStrengthStep: (id: string, workoutInstanceId: string) => void;
  startRestTimer: (exerciseId: string, setId: string, seconds: number) => void;
  clearRestTimer: () => void;
  completionRequestedAt: number | null;
  startSession: (session: StartSessionInput) => void;
  appendHeartRate: (workoutId: string, samples: HeartRateSample[]) => void;
  groupExercises: (ids: string[], kind:'superset'|'circuit'|null) => void;
  addDropSet: (exerciseId:string) => void;
  attachTemplate: (workoutInstanceId:string, templateId:string) => void;
  pause: () => void;
  resume: () => void;
  setExerciseRpe: (exerciseId: string, rpe: number) => void;
  setExerciseLoad: (exerciseId: string, load: string) => void;
  completeExercise: (exerciseId: string) => void;
  uncompleteExercise: (exerciseId: string) => void;
  goToExercise: (index: number) => void;
  requestCompletion: () => void;
  clearCompletionRequest: () => void;
  clearSession: () => void;

  // ── Exercise-level ops (add-as-you-go, substitution, skip, reorder) ──────
  addExercise: (input: AddExerciseInput) => void;
  removeExercise: (exerciseId: string) => void;
  reorderExercise: (exerciseId: string, direction: 'up' | 'down') => void;
  substituteExercise: (exerciseId: string, replacement: AddExerciseInput) => void;
  skipExercise: (exerciseId: string, skipped?: boolean) => void;

  // ── Set-level ops ─────────────────────────────────────────────────────────
  addSet: (exerciseId: string, template?: Partial<Omit<ActiveSetEntry, 'id'>>) => void;
  removeSet: (exerciseId: string, setId: string) => void;
  duplicateSet: (exerciseId: string, setId: string) => void;
  editSet: (exerciseId: string, setId: string, patch: Partial<Omit<ActiveSetEntry, 'id'>>) => void;
  toggleSetWarmup: (exerciseId: string, setId: string, isWarmup?: boolean) => void;
  toggleSetCompleted: (exerciseId: string, setId: string, completed?: boolean) => void;
};

export function activeStrengthElapsedSeconds(session: ActiveStrengthSession | null, now = Date.now()): number {
  if (!session) return 0;
  const currentPause = session.status === 'paused' && session.pausedAt ? now - session.pausedAt : 0;
  return Math.max(0, Math.floor((now - session.startedAt - session.pausedDurationMs - currentPause) / 1000));
}

export const useActiveStrengthSessionStore = create<ActiveStrengthSessionStore>()(
  persist(
    (set, get) => {
      // Every set/exercise op is a no-op when there's no active session, and
      // a pure transform of it otherwise — mirrors the existing pause/resume
      // style used by the actions below.
      const withSession = (fn: (session: ActiveStrengthSession) => ActiveStrengthSession) => {
        const session = get().session;
        if (!session) return;
        set({ session: fn(session) });
      };

      return {
      session: null,
      restTimer: null,
      strengthStepReceipts: [],
      getStrengthStep: (now = Date.now()) => {
        const { session, restTimer, completionRequestedAt } = get();
        if (!session || session.status !== 'active' || completionRequestedAt || pendingStrengthRest(session, restTimer, now)) return null;
        return strengthWorkoutSets(session, true)[0] ?? null;
      },
      applyStrengthStep: (command) => {
        const state = get();
        if (!state.session || state.session.workoutInstanceId !== command.workoutInstanceId) return false;
        if (command.id && state.strengthStepReceipts.includes(command.id)) return true;
        if (state.completionRequestedAt) return false;
        const result = reduceStrengthStep(state.session, state.restTimer, command);
        if (!result) return false;
        set({
          ...result,
          strengthStepReceipts: command.id ? [...state.strengthStepReceipts, command.id] : state.strengthStepReceipts,
        });
        return true;
      },
      retireStrengthStep: (id, workoutInstanceId) => set(state => {
        if (state.session?.workoutInstanceId !== workoutInstanceId || state.strengthStepReceipts.includes(id)) return state;
        return { strengthStepReceipts: [...state.strengthStepReceipts, id] };
      }),
      startRestTimer: (exerciseId, setId, seconds) => set(state => {
        const session = state.session;
        if (!session || !Number.isFinite(seconds) || seconds <= 0
          || !session.exercises.find(item => item.id === exerciseId)?.setEntries.some(set => set.id === setId && set.completed)) return state;
        return { restTimer: { workoutId: session.workoutInstanceId, exerciseId, setId, endsAt: Date.now() + seconds * 1000 } };
      }),
      clearRestTimer: () => set({ restTimer: null }),
      completionRequestedAt: null,
      appendHeartRate: (workoutId, incoming) => set(state => {
        const session = state.session;
        if (!session || session.workoutInstanceId !== workoutId || session.status !== 'active'
          || state.completionRequestedAt || !incoming.length) return state;
        return { session: { ...session,
          rawHeartRateSamples: appendOutdoorHeartRate(session.rawHeartRateSamples ?? [], incoming, session.startedAt, Date.now()),
        } };
      }),
      startSession: input => {
        const now = Date.now();
        const shaped = ensureSessionShape({ exercises: input.exercises });
        set({
          session: {
            ...input,
            exercises: shaped.exercises,
            currentExerciseIndex: 0,
            completedExerciseIds: [],
            rpeByExercise: {},
            loadByExercise: {},
            startedAt: now,
            pausedAt: null,
            pausedDurationMs: 0,
            recordingPauses: [],
            status: 'active',
            workoutInstanceId: input.workoutInstanceId ?? buildWorkoutInstanceId(input.workoutId ?? null, now),
          },
          completionRequestedAt: null,
          restTimer: null,
          strengthStepReceipts: [],
        });
      },
      pause: () => set(state => state.session?.status === 'active'
        ? { session: { ...state.session, status: 'paused', pausedAt: Date.now() } }
        : state),
      resume: () => set(state => {
        if (!state.session || state.session.status !== 'paused') return state;
        const now = Date.now();
        const pausedFor = state.session.pausedAt ? now - state.session.pausedAt : 0;
        return {
          session: {
            ...state.session,
            status: 'active',
            pausedAt: null,
            pausedDurationMs: state.session.pausedDurationMs + pausedFor,
            recordingPauses: state.session.pausedAt == null ? state.session.recordingPauses : [
              ...(state.session.recordingPauses ?? []), { startTime: state.session.pausedAt, endTime: now },
            ],
          },
        };
      }),
      setExerciseRpe: (exerciseId, rpe) => set(state => state.session ? ({
        session: {
          ...state.session,
          rpeByExercise: { ...state.session.rpeByExercise, [exerciseId]: Math.max(1, Math.min(10, Math.round(rpe))) },
        },
      }) : state),
      setExerciseLoad: (exerciseId, load) => set(state => state.session ? ({
        session: {
          ...state.session,
          loadByExercise: { ...state.session.loadByExercise, [exerciseId]: load },
        },
      }) : state),
      completeExercise: exerciseId => set(state => {
        if (!state.session) return state;
        const completed = state.session.completedExerciseIds.includes(exerciseId)
          ? state.session.completedExerciseIds
          : [...state.session.completedExerciseIds, exerciseId];
        const nextIndex = state.session.exercises.findIndex((exercise, index) =>
          index > state.session!.currentExerciseIndex && !completed.includes(exercise.id));
        return {
          session: {
            ...state.session,
            completedExerciseIds: completed,
            currentExerciseIndex: nextIndex >= 0 ? nextIndex : state.session.currentExerciseIndex,
          },
        };
      }),
      uncompleteExercise: exerciseId => set(state => state.session ? ({
        session: {
          ...state.session,
          completedExerciseIds: state.session.completedExerciseIds.filter(id => id !== exerciseId),
        },
      }) : state),
      goToExercise: index => set(state => state.session ? ({
        session: {
          ...state.session,
          currentExerciseIndex: Math.max(0, Math.min(state.session.exercises.length - 1, index)),
        },
      }) : state),
      requestCompletion: () => set(state => state.session ? ({ completionRequestedAt: Date.now() }) : state),
      clearCompletionRequest: () => set({ completionRequestedAt: null }),
      clearSession: () => set({ session: null, completionRequestedAt: null, restTimer: null, strengthStepReceipts: [] }),

      groupExercises: (ids,kind) => withSession(session=>groupStrengthExercises(session,ids,kind)),
      addDropSet: id => withSession(session=>addStrengthDropSet(session,id)),
      attachTemplate: (instance,templateId) => withSession(session=>session.workoutInstanceId===instance?{...session,templateId,exercises:session.exercises.map(ex=>({...ex,templateExerciseId:ex.id}))}:session),
      addExercise: input => withSession(session => ({ ...session, ...addExerciseReducer(session, input) })),
      removeExercise: exerciseId => withSession(session => ({ ...session, ...removeExerciseReducer(session, exerciseId) })),
      reorderExercise: (exerciseId, direction) => withSession(session => ({ ...session, ...reorderExerciseReducer(session, exerciseId, direction) })),
      substituteExercise: (exerciseId, replacement) => withSession(session => ({ ...session, ...substituteExerciseReducer(session, exerciseId, replacement) })),
      skipExercise: (exerciseId, skipped) => withSession(session => ({ ...session, ...skipExerciseReducer(session, exerciseId, skipped) })),

      addSet: (exerciseId, template) => withSession(session => ({ ...session, ...addSetReducer(session, exerciseId, template) })),
      removeSet: (exerciseId, setId) => withSession(session => ({ ...session, ...removeSetReducer(session, exerciseId, setId) })),
      duplicateSet: (exerciseId, setId) => withSession(session => ({ ...session, ...duplicateSetReducer(session, exerciseId, setId) })),
      editSet: (exerciseId, setId, patch) => withSession(session => ({ ...session, ...editSetReducer(session, exerciseId, setId, patch) })),
      toggleSetWarmup: (exerciseId, setId, isWarmup) => withSession(session => ({ ...session, ...toggleSetWarmupReducer(session, exerciseId, setId, isWarmup) })),
      toggleSetCompleted: (exerciseId, setId, completed) => withSession(session => ({ ...session, ...toggleSetCompletedReducer(session, exerciseId, setId, completed) })),
      };
    },
    {
      name: 'active-strength-session-v1',
      storage: createAppJSONStorage(),
      partialize: state => ({
        session: state.session,
        completionRequestedAt: state.completionRequestedAt,
        restTimer: state.restTimer,
        strengthStepReceipts: state.strengthStepReceipts,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<ActiveStrengthSessionStore> | undefined;
        let session = p?.session ?? current.session;
        if (session) {
          // Legacy drafts (predating per-set structure) get setEntries/
          // equipmentType synthesized from their sets/reps/equipment —
          // exactly like the old save-time synthesis did, just moved to
          // rehydrate time so it only ever needs to run once.
          session = { ...session, ...ensureSessionShape(session) };
        }
        if (session && !session.workoutInstanceId) {
          session = {
            ...session,
            workoutInstanceId: synthesizeWorkoutInstanceId({
              scheduledSessionId: session.workoutId ?? null,
              startedAtMs: session.startedAt,
            }) ?? buildWorkoutInstanceId(session.workoutId ?? null, session.startedAt ?? Date.now()),
          };
        }
        const savedRest = p?.restTimer;
        return {
          ...current, ...p, session,
          restTimer: session && savedRest && savedRest.workoutId === session.workoutInstanceId && Number.isFinite(savedRest.endsAt) ? savedRest : null,
          strengthStepReceipts: session && Array.isArray(p?.strengthStepReceipts) ? p.strengthStepReceipts.filter(id => typeof id === 'string') : [],
        };
      },
    },
  ),
);
