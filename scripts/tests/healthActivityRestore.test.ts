import assert from 'node:assert/strict';
import Module from 'node:module';
import test from 'node:test';
import type { WorkoutDeletion } from '../../src/utils/workoutDeletion';
import { sameRecording } from '../../src/utils/runCompletionIdentity';
import type { Activity, ActivityDraft } from '../../src/types/activity';
import type { HealthKitWorkoutCandidate } from '../../src/utils/healthKitImport';

const candidate: HealthKitWorkoutCandidate = {
  uuid: 'health-rome', sourceBundleIdentifier: 'com.mooremovement.strideos.watch',
  workoutInstanceId: 'adhoc:synthetic-health-recording', activityType: 'running',
  startTime: 1760000000000, endTime: 1760005400000, durationSeconds: 5400,
  averageHeartRateBpm: 150, distanceMeters: 15000, energyKcal: 900,
  routeCoordinates: [{ latitude: 45, longitude: -120, timestamp: 1760000000000 }],
};
function harness(initial: Activity[] = []) {
  let activities = initial;
  const deletedActivities: WorkoutDeletion[] = [];
  let current = true;
  let revision = 0;
  let hydrated = true;
  let hydrationStatus = 'ready';
  let authorized = true;
  let diskFailure = false;
  let queryFailure = false;
  let saveGate: Promise<void> | null = null;
  let queryAction = () => {};
  let queuedAction = () => {};
  let candidates = [structuredClone(candidate)];
  let commits = 0;
  let permissions = 0;
  const durable: string[] = [];
  const lease = { ownerUserId: 'athlete', generation: 1 };
  let verifications = 0;
  let detailReads = 0;
  const store = { getState: () => ({ activities, deletedActivities, hydrationStatus,
    awaitPersistence: async () => {
      verifications += 1;
      if (diskFailure && activities.length) throw new Error('Disk write failed');
      durable.push(...activities.map(activity => activity.id));
    },
    addHealthRestoreBatch: async (drafts: readonly ActivityDraft[], owner: unknown, requireCurrent: () => void) => {
      queuedAction();
      assert.equal(owner, lease);
      requireCurrent();
      commits += 1;
      const added: Activity[] = [];
      for (const draft of drafts) {
        if ([...activities, ...added].some(activity => sameRecording(activity, draft as Activity))) continue;
        added.push(draft as Activity);
      }
      activities = [...activities, ...added];
      if (saveGate) await saveGate;
      if (diskFailure) throw new Error('Disk write failed');
      durable.push(...added.map(activity => activity.id));
      return added;
    },
  }) };
  const mocks: Record<string, unknown> = {
    './healthKit': {
      requestPermissions: async () => { permissions += 1; return authorized; },
      readHealthKitWorkoutHistory: async (options: {
        includeRoutes: boolean;
        onReadPhase: () => void;
        onProgress: (done: number, total: number) => void;
        shouldReadCandidate: (candidate: HealthKitWorkoutCandidate) => boolean;
        consumeCandidate: (candidate: HealthKitWorkoutCandidate) => Promise<void>;
      }) => {
        assert.equal(options.includeRoutes, true);
        queryAction();
        if (queryFailure) throw new Error('Health read failed');
        for (const [index, item] of candidates.entries()) {
          options.onReadPhase();
          const readDetails = options.shouldReadCandidate(item);
          if (readDetails) detailReads += 1;
          await options.consumeCandidate(readDetails ? item : { ...item, routeCoordinates: undefined });
          options.onProgress(index + 1, candidates.length);
        }
        return { candidates: [], sampleCount: candidates.length, skippedCount: 0 };
      },
    },
    './localDataOwner': { captureOwnerLease: () => current ? lease : null, ownerLeaseIsCurrent: (value: unknown) => current && value === lease },
    './trackingTaskHydration': { waitForPersistedStoreHydration: async () => hydrated },
    '../store/activityStore': { useActivityStore: store, getActivityRemovalRevision: () => revision },
  };
  const loader = Module as unknown as { _load: (id: string, ...args: unknown[]) => unknown };
  const original = loader._load;
  const file = '../../src/lib/healthActivityRestore';
  delete require.cache[require.resolve(file)];
  loader._load = function (id, ...args) { return Object.hasOwn(mocks, id) ? mocks[id] : original.call(this, id, ...args); };
  let restore: typeof import('../../src/lib/healthActivityRestore').restoreHealthActivityHistory;
  try { restore = require(file).restoreHealthActivityHistory; } finally { loader._load = original; }
  return { restore, durable, get verifications() { return verifications; }, get detailReads() { return detailReads; },
    expand: (size: number) => { candidates = Array.from({ length: size }, (_, count) => ({
      ...candidate, uuid: 'sample-' + count, workoutInstanceId: 'adhoc:sample-' + count,
    })); },
    get activities() { return activities; }, get commits() { return commits; }, get permissions() { return permissions; },
    holdSave: () => { let release!: () => void; saveGate = new Promise(resolve => { release = resolve; }); return release; },
    lock: () => { current = false; }, unhydrated: () => { hydrated = false; }, corrupt: () => { hydrationStatus = 'error'; },
    deny: () => { authorized = false; }, failRead: () => { queryFailure = true; }, failDisk: () => { diskFailure = true; },
    allowDisk: () => { diskFailure = false; }, empty: () => { candidates = []; },
    switchDuringRead: () => { queryAction = () => { current = false; }; },
    omitDeletedCandidate: () => {
      deletedActivities.push({ ownerUserId: 'athlete', activityId: 'deleted', deletedAt: 1760000000000,
        keys: [`instance:${candidate.workoutInstanceId}`] });
      candidates = [candidate, { ...candidate, uuid: 'kept', workoutInstanceId: 'adhoc:kept' }];
    },
    deleteDuringRead: () => { queryAction = () => { revision += 1; }; },
    deleteDuringQueue: () => { queuedAction = () => { revision += 1; }; },
  };
}

test('explicit Health restore retains exact recording identity and is durable and idempotent', async () => {
  const h = harness();
  assert.deepEqual(await h.restore(), { restored: 1, withRoutes: 1, alreadyPresent: 0, tooShort: 0, deletedCount: 0, sampleCount: 1, skippedCount: 0 });
  assert.equal(h.activities[0]?.workoutInstanceId, candidate.workoutInstanceId);
  assert.equal(h.activities[0]?.metrics.averageHeartRateBpm, 150);
  assert.equal(h.activities[0]?.metrics.routeCoordinates?.length, 1);
  assert.equal(h.durable.length, 1);
  assert.equal((await h.restore()).restored, 0);
  assert.equal(h.activities.length, 1);
  assert.equal(h.durable.length, 2, 'Existing rows receive one preflight verification');
  assert.equal(h.verifications, 2);
  assert.equal(h.detailReads, 1, 'Already saved rows skip expensive route and metrics reads');
});

test('edited exact matches are never overwritten or inferred from a nearby workout', async () => {
  const edited = { id: 'edited', workoutInstanceId: candidate.workoutInstanceId, notes: 'Race notes', metrics: { durationSeconds: 8000 } } as Activity;
  const nearby = { id: 'nearby', activityType: 'running', startTime: candidate.startTime, metrics: { durationSeconds: 5400 } } as Activity;
  const h = harness([edited, nearby]);
  assert.equal((await h.restore()).alreadyPresent, 1);
  assert.equal(h.activities[0], edited);
  assert.equal(h.activities[1], nearby);
  assert.deepEqual(h.durable, ['edited', 'nearby']);
  assert.equal(h.detailReads, 0);
});

test('blocked history, failed reads, account switches and new deletions cause no restore writes', async () => {
  for (const prepare of ['lock', 'unhydrated', 'corrupt', 'deny', 'failRead', 'switchDuringRead', 'deleteDuringRead', 'deleteDuringQueue'] as const) {
    const h = harness(); h[prepare]();
    await assert.rejects(h.restore(), undefined, prepare);
    assert.equal(h.commits, 0, prepare);
    assert.equal(h.durable.length, 0, prepare);
  }
});

test('failed persistence never reports success and retry flushes the same published row', async () => {
  const h = harness(); h.failDisk();
  await assert.rejects(h.restore(), /Disk write/);
  assert.equal(h.activities.length, 1);
  await assert.rejects(h.restore(), /Disk write/);
  h.allowDisk();
  assert.equal((await h.restore()).alreadyPresent, 1);
  assert.equal(h.activities.length, 1);
  assert.equal(h.durable.length, 1);
});

test('genuinely empty Health results stay distinct from failed reads', async () => {
  const h = harness(); h.empty();
  assert.equal((await h.restore()).sampleCount, 0);
  assert.equal(h.commits, 0);
});

test('finishing reads enters a distinct saving phase and never reports completion before durable commit', async () => {
  const h = harness(); const release = h.holdSave();
  const phases: { done: number; total: number; phase?: string }[] = [];
  let complete = false;
  const pending = h.restore((done, total, phase) => phases.push({ done, total, phase })).then(() => { complete = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(phases.some(p => p.phase === 'reading' && p.done === p.total));
  assert.deepEqual(phases.at(-1), { done: 1, total: 1, phase: 'saving' });
  assert.equal(complete, false);
  release(); await pending;
  assert.deepEqual(phases.at(-1), { done: 1, total: 1, phase: 'saving' });
  assert.equal(h.durable.length, 1);
});

test('bulk Apple Health restore skips a deleted workout and continues with the other workouts', async () => {
  const h = harness();
  h.omitDeletedCandidate();
  const result = await h.restore();
  assert.equal(result.restored, 1);
  assert.equal(result.deletedCount, 1);
  assert.deepEqual(h.activities.map(activity => activity.workoutInstanceId), ['adhoc:kept']);
});

test('large restore confirms bounded batches and resumes without rereading saved workouts', async () => {
  const h = harness();
  h.expand(76);
  let paused = false;
  await assert.rejects(h.restore(done => { if (done === 25) paused = true; }, () => {
    if (paused) throw new Error('Restore paused');
  }), /Restore paused/);
  assert.equal(h.activities.length, 25);
  assert.equal(h.commits, 1);
  const result = await h.restore();
  assert.equal(result.restored, 51);
  assert.equal(result.alreadyPresent, 25);
  assert.equal(h.detailReads, 76);
  assert.equal(h.commits, 4);
  assert.equal(h.activities.length, 76);
});
