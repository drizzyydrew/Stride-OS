import { AppState } from 'react-native';
import {
  acknowledgeNativeStrengthSteps, endNativeStrengthProjection, hasNativeStrengthProjection, pendingNativeStrengthSteps,
  setNativeStrengthFinishing, updateNativeStrengthProjection, type NativeStrengthProjection,
} from 'stride-live-activity';
import { pauseStrideWatchWorkoutExplicit, resumeStrideWatchWorkoutExplicit } from 'stride-watch-connectivity';
import { activeStrengthElapsedSeconds, useActiveStrengthSessionStore } from '../store/activeStrengthSessionStore';
import { useSettingsStore } from '../store/settingsStore';
import { getAppStorage } from '../store/persistStorage';
import { strengthWorkoutSets } from '../utils/strengthWorkoutStep';
import { captureOwnerLease, getLocalDataOwner, ownerLeaseIsCurrent } from './localDataOwner';

let lastSnapshotAt = 0;
export function nativeStrengthProjection(now = Date.now()): NativeStrengthProjection | null {
  const { session, restTimer, completionRequestedAt } = useActiveStrengthSessionStore.getState();
  if (!session || completionRequestedAt || !ownerLeaseIsCurrent(captureOwnerLease())) return null;
  const { strengthRestTimerEnabled, workoutHapticsEnabled } = useSettingsStore.getState();
  lastSnapshotAt = Math.max(now, lastSnapshotAt + 1);
  const resting = strengthRestTimerEnabled && restTimer?.workoutId === session.workoutInstanceId ? restTimer : null;
  const restingIndex = resting ? session.exercises.findIndex(exercise => exercise.id === resting.exerciseId) : -1;
  const isPaused = session.status === 'paused';
  // A stable clock origin prevents per-second caller ticks resetting timer text.
  const clockAt = isPaused ? session.pausedAt ?? now : session.startedAt + session.pausedDurationMs;
  return {
    workoutInstanceId: session.workoutInstanceId,
    workoutName: session.workoutName,
    snapshotAt: lastSnapshotAt,
    clockAt,
    elapsedSeconds: isPaused ? activeStrengthElapsedSeconds(session, now) : 0,
    isPaused,
    sets: strengthWorkoutSets(session, strengthRestTimerEnabled),
    restTimer: resting ? {
      ...resting,
      exerciseNumber: restingIndex >= 0 ? restingIndex + 1 : undefined,
      exerciseCount: session.exercises.length,
    } : undefined,
    hapticsEnabled: workoutHapticsEnabled,
  };
}

let publishedSignature: string | undefined;
export async function publishNativeStrengthProjection(projection: NativeStrengthProjection, force = false): Promise<void> {
  const signature = JSON.stringify({ ...projection, snapshotAt: 0 });
  if (!force && publishedSignature === signature) return;
  publishedSignature = signature;
  try {
    await updateNativeStrengthProjection(projection);
  } catch (error) {
    if (publishedSignature === signature) publishedSignature = undefined;
    throw error;
  }
}

let inFlight: Promise<void> | null = null;
export async function reconcileNativeStrengthSteps(): Promise<void> {
  if (inFlight) return inFlight;
  async function reconcile(): Promise<void> {
    const owner = captureOwnerLease();
    const instance = useActiveStrengthSessionStore.getState().session?.workoutInstanceId;
    if (!ownerLeaseIsCurrent(owner) || !instance || !useActiveStrengthSessionStore.persist.hasHydrated()) return;
    const commands = await pendingNativeStrengthSteps();
    if (!ownerLeaseIsCurrent(owner) || useActiveStrengthSessionStore.getState().session?.workoutInstanceId !== instance) return;
    if (!commands.length) return;
    const matching = commands.filter(command => command.workoutInstanceId === instance);
    if (!matching.length) return;

    let watchPause: boolean | undefined;
    for (const command of matching) {
      if (!ownerLeaseIsCurrent(owner) || useActiveStrengthSessionStore.getState().session?.workoutInstanceId !== instance) return;
      const state = useActiveStrengthSessionStore.getState();
      const alreadyApplied = state.strengthStepReceipts.includes(command.id);
      if (!state.applyStrengthStep({ ...command, restEnabled: false })) {
        // Carry forward or a manual edit can invalidate the former step identity.
        // Retire that exact receipt without applying it to the replacement row.
        state.retireStrengthStep(command.id, instance);
      } else if (!alreadyApplied && (command.action === 'pause' || command.action === 'resume')) {
        watchPause = command.action === 'pause';
      }
    }

    const confirmed = new Set<string>();
    for (let attempt = 0; attempt < 5; attempt++) {
      const saved = await getAppStorage().getItemOnce('active-strength-session-v1');
      if (!ownerLeaseIsCurrent(owner) || useActiveStrengthSessionStore.getState().session?.workoutInstanceId !== instance) return;
      const data = saved ? JSON.parse(saved).state : null;
      if (data?.session?.workoutInstanceId === instance) {
        for (const command of matching) {
          if (data.strengthStepReceipts?.includes(command.id)) confirmed.add(command.id);
        }
      }
      if (confirmed.size === matching.length) break;
      if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (confirmed.size !== matching.length) throw new Error('Unlock your iPhone and try again to finish saving set changes.');
    await acknowledgeNativeStrengthSteps([...confirmed], instance);
    const projection = nativeStrengthProjection();
    if (ownerLeaseIsCurrent(owner) && projection?.workoutInstanceId === instance) {
      await publishNativeStrengthProjection(projection, true);
      if (ownerLeaseIsCurrent(owner) && watchPause != null) {
        const applyWatch = watchPause ? pauseStrideWatchWorkoutExplicit : resumeStrideWatchWorkoutExplicit;
        void applyWatch(instance).catch(() => undefined);
      }
    }
  }
  inFlight = reconcile().finally(() => { inFlight = null; });
  return inFlight;
}

/** Freeze new native button actions, then drain the journal before snapshotting a finish. */
export async function prepareStrengthFinish(workoutInstanceId: string): Promise<void> {
  const owner = captureOwnerLease();
  if (!ownerLeaseIsCurrent(owner) || useActiveStrengthSessionStore.getState().session?.workoutInstanceId !== workoutInstanceId) {
    throw new Error('This strength workout is no longer active.');
  }
  if (await setNativeStrengthFinishing(workoutInstanceId, true) === false) {
    throw new Error('Could not pause Lock Screen set controls before saving. Try again.');
  }
  await reconcileNativeStrengthSteps();
  await reconcileNativeStrengthSteps();
  if (!ownerLeaseIsCurrent(owner) || useActiveStrengthSessionStore.getState().session?.workoutInstanceId !== workoutInstanceId) {
    throw new Error('The active strength workout changed while saving.');
  }
}

export async function releaseStrengthFinish(workoutInstanceId: string): Promise<void> {
  await setNativeStrengthFinishing(workoutInstanceId, false);
}

export function startStrengthRuntime(): () => void {
  if (!hasNativeStrengthProjection()) return () => {};
  let lastInstance: string | undefined;
  const sync = () => {
    if (!useActiveStrengthSessionStore.persist.hasHydrated()) return;
    const instance = useActiveStrengthSessionStore.getState().session?.workoutInstanceId;
    if (lastInstance && lastInstance !== instance) void endNativeStrengthProjection(lastInstance).catch(() => undefined);
    lastInstance = instance;
    const projection = nativeStrengthProjection();
    if (projection) void publishNativeStrengthProjection(projection).catch(() => undefined);
  };
  const pulse = () => {
    void reconcileNativeStrengthSteps().catch(() => undefined);
    sync();
  };
  const unsubscribeOwner = getLocalDataOwner()?.onLeaseInvalidated(reason => {
    if (reason !== 'revoke') return;
    if (lastInstance) void endNativeStrengthProjection(lastInstance).catch(() => undefined);
    lastInstance = undefined;
    publishedSignature = undefined;
  });
  const unsubscribe = useActiveStrengthSessionStore.subscribe(sync);
  const subscription = AppState.addEventListener('change', state => { if (state === 'active') pulse(); });
  const id = setInterval(pulse, 1000);
  pulse();
  return () => {
    clearInterval(id);
    unsubscribe();
    unsubscribeOwner?.();
    subscription.remove();
  };
}
