import {
  addStrengthIntentListener,
  endNativeStrengthProjection,
  hasNativeStrengthProjection,
  startNativeStrengthProjection,
  endStrengthLiveActivity as endNativeStrengthLiveActivity,
  startStrengthLiveActivity as startNativeStrengthLiveActivity,
  updateStrengthLiveActivity as updateNativeStrengthLiveActivity,
  type StrideStrengthLiveActivityPayload,
} from 'stride-live-activity';
import { useActiveStrengthSessionStore } from '../store/activeStrengthSessionStore';
import { nativeStrengthProjection, publishNativeStrengthProjection } from './strengthStepBridge';

export type StrengthLiveActivityPayload = StrideStrengthLiveActivityPayload;

/**
 * Build 38 callers historically packed the prescription and load into the
 * current-exercise string. Normalize that legacy shape here so every strength
 * source gets the same readable native contract while callers migrate.
 */
export function normalizeStrengthLiveActivityPayload(
  payload: StrengthLiveActivityPayload,
): StrengthLiveActivityPayload {
  const activeSession = useActiveStrengthSessionStore.getState().session;
  let currentExercise = payload.currentExercise.trim();
  let prescription = payload.prescription?.trim() ?? '';
  let loadDisplay = payload.loadDisplay?.trim() ?? '';

  const detailSeparator = currentExercise.indexOf(' · ');
  if (detailSeparator >= 0) {
    const detail = currentExercise.slice(detailSeparator + 3).trim();
    currentExercise = currentExercise.slice(0, detailSeparator).trim();
    const loadSeparator = detail.indexOf(' @ ');
    if (loadSeparator >= 0) {
      if (!prescription) prescription = detail.slice(0, loadSeparator).trim();
      if (!loadDisplay) loadDisplay = detail.slice(loadSeparator + 3).trim();
    } else if (!prescription) {
      prescription = detail;
    }
  }

  return {
    ...payload,
    workoutInstanceId: payload.workoutInstanceId ?? activeSession?.workoutInstanceId,
    sessionId: payload.sessionId
      ?? (activeSession ? strengthLiveActivitySessionId(activeSession) : ''),
    sessionSource: payload.sessionSource ?? activeSession?.source ?? 'training_block',
    currentExercise,
    prescription,
    loadDisplay,
    progressLabel: payload.progressLabel?.trim()
      || `${Math.max(0, payload.setsCompleted)}/${Math.max(1, payload.totalSets)} exercises`,
  };
}

export function strengthLiveActivitySessionId(session: {
  source: string;
  workoutId: string;
  startedAt: number;
}): string {
  return `${session.source}:${session.workoutId}:${session.startedAt}`;
}

export async function startStrengthLiveActivity(
  payload: StrengthLiveActivityPayload,
): Promise<string | null> {
  const normalized = normalizeStrengthLiveActivityPayload(payload);
  if (hasNativeStrengthProjection()) {
    const projection = nativeStrengthProjection();
    return projection && projection.workoutInstanceId === normalized.workoutInstanceId ? startNativeStrengthProjection(projection) : null;
  }
  return startNativeStrengthLiveActivity(normalized);
}

export async function updateStrengthLiveActivity(
  payload: StrengthLiveActivityPayload,
): Promise<void> {
  const normalized = normalizeStrengthLiveActivityPayload(payload);
  if (hasNativeStrengthProjection()) {
    const projection = nativeStrengthProjection();
    if (projection && projection.workoutInstanceId === normalized.workoutInstanceId) await publishNativeStrengthProjection(projection);
    return;
  }
  await updateNativeStrengthLiveActivity(normalized);
}

export async function endStrengthLiveActivity(payload?: Partial<Pick<StrengthLiveActivityPayload, 'workoutInstanceId' | 'sessionId' | 'sessionSource'>>): Promise<void> {
  const activeSession = useActiveStrengthSessionStore.getState().session;
  const instance = payload?.workoutInstanceId ?? activeSession?.workoutInstanceId;
  if (hasNativeStrengthProjection()) {
    if (instance) await endNativeStrengthProjection(instance);
    return;
  }
  await endNativeStrengthLiveActivity({
    workoutInstanceId: payload?.workoutInstanceId ?? activeSession?.workoutInstanceId ?? undefined,
    sessionId: payload?.sessionId ?? (activeSession ? strengthLiveActivitySessionId(activeSession) : undefined),
    // Fall back to an empty source (native treats empty as a wildcard) rather
    // than a fixed 'training_block' — if the session store was already cleared
    // and the activity was started under a different source, a fixed source
    // would fail to match and leave a stale Live Activity on the Lock Screen.
    sessionSource: payload?.sessionSource ?? activeSession?.source ?? '',
  });
}

export { addStrengthIntentListener };
