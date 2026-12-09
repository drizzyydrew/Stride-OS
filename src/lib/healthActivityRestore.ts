import { readHealthKitWorkoutHistory, requestPermissions } from './healthKit';
import { captureOwnerLease, ownerLeaseIsCurrent } from './localDataOwner';
import { waitForPersistedStoreHydration } from './trackingTaskHydration';
import { getActivityRemovalRevision, useActivityStore } from '../store/activityStore';
import { workoutWasDeleted } from '../utils/workoutDeletion';
import { buildHealthKitActivityDraft, isDuplicateHealthKitWorkout, type HealthKitWorkoutCandidate } from '../utils/healthKitImport';
import type { ActivityDraft } from '../types/activity';

const RESTORE_DAYS = 3650;
const RESTORE_LIMIT = 2000;
const MIN_WORKOUT_SECONDS = 60;
const SAVE_BATCH_SIZE = 25;

/** Keep the Health scan interruptible and confirm each batch on disk. */
export async function restoreHealthActivityHistory(
  onProgress?: (done: number, total: number, phase?: 'reading' | 'saving') => void,
  checkRunning?: () => void,
) {
  const lease = captureOwnerLease();
  if (!lease) throw new Error('Local history is locked. Sign in and retry.');
  const removalRevision = getActivityRemovalRevision();
  const requireCurrent = () => {
    checkRunning?.();
    if (!ownerLeaseIsCurrent(lease)) throw new Error('Account changed or local history is locked. Sign in and retry.');
    if (getActivityRemovalRevision() !== removalRevision) throw new Error('Activity history changed during restore. Retry if you still want to restore from Apple Health.');
  };
  requireCurrent();
  if (!await waitForPersistedStoreHydration(useActivityStore)
    || useActivityStore.getState().hydrationStatus !== 'ready') {
    throw new Error('Saved activity history is not yet readable. Unlock your iPhone and retry.');
  }
  requireCurrent();
  if (!await requestPermissions()) throw new Error('Apple Health authorization did not complete. Unlock your iPhone and retry.');
  requireCurrent();
  // Confirm previously published rows once, before using them to skip work on retry.
  await useActivityStore.getState().awaitPersistence(lease);
  requireCurrent();

  let restored = 0;
  let withRoutes = 0;
  let alreadyPresent = 0;
  let tooShort = 0;
  let deletedCount = 0;
  let processed = 0;
  let total = 0;
  const pending: ActivityDraft[] = [];

  function check(candidate: HealthKitWorkoutCandidate) {
    if (candidate.durationSeconds < MIN_WORKOUT_SECONDS) return 'short';
    const { activities, deletedActivities } = useActivityStore.getState();
    const draft = buildHealthKitActivityDraft({ candidate });
    if (workoutWasDeleted(deletedActivities, 'activity_logs', draft)) return 'deleted';
    if (isDuplicateHealthKitWorkout(candidate, activities)) return 'present';
    return 'new';
  }

  async function saveBatch() {
    if (!pending.length) return;
    requireCurrent();
    onProgress?.(processed, total, 'saving');
    const drafts = pending.splice(0);
    const added = await useActivityStore.getState().addHealthRestoreBatch(drafts, lease!, requireCurrent);
    restored += added.length;
    withRoutes += added.filter(activity => activity.metrics.routeCoordinates?.length).length;
  }

  const result = await readHealthKitWorkoutHistory({
    days: RESTORE_DAYS,
    limit: RESTORE_LIMIT,
    includeRoutes: true,
    onReadPhase: requireCurrent,
    shouldReadCandidate: candidate => check(candidate) === 'new',
    consumeCandidate: async candidate => {
      requireCurrent();
      switch (check(candidate)) {
        case 'short': tooShort++; break;
        case 'deleted': deletedCount++; break;
        case 'present': alreadyPresent++; break;
        case 'new':
          pending.push(buildHealthKitActivityDraft({ candidate }));
          if (pending.length >= SAVE_BATCH_SIZE) await saveBatch();
          break;
      }
    },
    onProgress: (done, count) => {
      requireCurrent();
      processed = done;
      total = count;
      onProgress?.(done, count, 'reading');
    },
  });
  requireCurrent();
  await saveBatch();
  requireCurrent();
  return { restored, withRoutes, alreadyPresent, tooShort, deletedCount, sampleCount: result.sampleCount, skippedCount: result.skippedCount };
}
