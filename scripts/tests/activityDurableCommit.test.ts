import { originalAccountSlots } from './helpers/originalAccountSlots';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { LocalDataOwner } from '../../src/lib/localDataOwner';
import { createHydrationSafeStorage } from '../../src/store/hydrationSafeStorage';
import type { Activity } from '../../src/types/activity';
import { buildHealthKitActivityDraft } from '../../src/utils/healthKitImport';
import { decodeHealthDistanceEvidence } from '../../src/utils/healthDistanceImport';
import { buildHealthDistanceSplits } from '../../src/utils/healthDistanceSplits';

function loadSource<T>(file: string, mocks: Record<string, unknown>): T {
  const filename = resolve(file);
  const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
    // Zustand tests Promise identity. Downlevel async to the injected host
    // Promise so VM modules share the app's single-realm storage semantics.
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2016, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const nativeRequire = createRequire(filename);
  vm.runInNewContext(compiled, { module, exports: module.exports,
    require: (id: string) => Object.hasOwn(mocks, id) ? mocks[id] : nativeRequire(id),
    console, setTimeout, clearTimeout, Date, Promise, process: { env: {} },
  }, { filename });
  return module.exports as T;
}

const { WorkoutActivityType, WorkoutEventType } = require(join(dirname(require.resolve('@kingstinct/react-native-healthkit/package.json')),
  'lib/commonjs/generated/healthkit.generated.js'));
const uuid = '11111111-1111-4111-8111-111111111111';
const bundle = 'synthetic.watch';
const startDate = new Date('2026-10-01T07:00:00Z');
const endDate = new Date('2026-10-01T08:30:00Z');
const draft = buildHealthKitActivityDraft({ candidate: { uuid, sourceBundleIdentifier: bundle,
  workoutInstanceId: 'synthetic-recording', activityType: 'running', durationSeconds: 5400,
  startTime: startDate.getTime(), endTime: endDate.getTime(), distanceMeters: 15000 } });
const tick = () => new Promise<void>(done => setImmediate(done));
function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

async function harness(options: { throwStatistics?: boolean; distanceFailure?: 'sync' | 'async'; redundantResume?: boolean;
  associatedWriters?: boolean; emptyDistance?: boolean } = {}) {
  const values = new Map<string, string>();
  const hooks: {
    readError?: Error;
    readValue?: string | null;
    afterRead?: () => void;
    beforeWrite?: (value: string) => Promise<void>;
  } = {};
  let activityReads = 0;
  let recalculations = 0;
  let routeReads = 0;
  let statisticReads = 0;
  const nativeStorage = {
    getItem: async (key: string) => {
      if (key === 'activity-store') {
        activityReads += 1;
        if (hooks.readError) {
          const error = hooks.readError; delete hooks.readError; throw error;
        }
        if (Object.hasOwn(hooks, 'readValue')) {
          const value = hooks.readValue!; delete hooks.readValue; return value;
        }
      }
      const value = values.get(key) ?? null;
      if (key === 'activity-store') hooks.afterRead?.();
      return value;
    },
    setItem: async (key: string, value: string) => {
      if (key === 'activity-store') await hooks.beforeWrite?.(value);
      values.set(key, value);
    },
    removeItem: async (key: string) => { values.delete(key); },
  };
  const owner = new LocalDataOwner(nativeStorage);
  await owner.initialize('athlete', async () => false);
  await owner.accept('athlete');
  const ownership = { captureOwnerLease: () => owner.capture(),
    ownerLeaseIsCurrent: (lease: Parameters<LocalDataOwner['isCurrent']>[0]) => owner.isCurrent(lease) };
  const platform = { Platform: { OS: 'ios', Version: '26.5' } };
  const cleanup = loadSource<typeof import('../../src/lib/localAccountCleanup')>('src/lib/localAccountCleanup.ts', {});
  // Exercise the actual app storage factory and its hydration-safe wrapper.
  // Native receipt bootstrap is outside this synthetic Health/storage harness;
  // admit the fresh real barrier without loading SecureStore or React Native.
  const persistence = loadSource<typeof import('../../src/store/persistStorage')>('src/store/persistStorage.ts', {
    '../lib/localAccountSlots': originalAccountSlots(nativeStorage),
    '@react-native-async-storage/async-storage': nativeStorage, 'react-native': platform,
    '../lib/localAccountCleanup': cleanup,
    '../lib/accountDeletionControl': { initializeAccountDeletionControl: async () => { cleanup.accountStorageBarrier.setMode('open'); } },
  });
  const activity = loadSource<typeof import('../../src/store/activityStore')>('src/store/activityStore.ts', {
    './persistStorage': persistence, '@react-native-async-storage/async-storage': nativeStorage,
    '../lib/localDataOwner': ownership, '../lib/recalculation': { runRecalculation: () => { recalculations += 1; } },
  });
  const store = activity.useActivityStore;
  await tick();
  assert.equal(store.getState().hydrationStatus, 'ready');
  await store.getState().awaitPersistence(owner.capture()!);

  const queries: { filter?: { uuid?: string } }[] = [];
  const sample = { uuid, workoutActivityType: WorkoutActivityType.running, startDate, endDate,
    duration: { quantity: 5400, unit: 's' }, totalDistance: { quantity: 15000, unit: 'meters' },
    events: options.redundantResume ? [{ type: WorkoutEventType.resume, startDate, endDate: startDate }] : [],
    metadata: { StrideOSWorkoutInstanceId: 'synthetic-recording' },
    sourceRevision: { source: { bundleIdentifier: bundle, name: 'SourceProxy',
      toJSON: () => ({ bundleIdentifier: bundle, name: 'StrideOS' }) } } };
  const health = loadSource<typeof import('../../src/lib/healthKit')>('src/lib/healthKit.ts', {
    'react-native': platform,
    '@kingstinct/react-native-healthkit': { WorkoutActivityType, WorkoutEventType, default: {
      isHealthDataAvailableAsync: async () => true, requestAuthorization: async () => true,
      queryQuantitySamples: () => {
        if (options.distanceFailure === 'sync') throw new Error('private native error');
        if (options.distanceFailure === 'async') return Promise.reject(new Error('private native error'));
        if (options.emptyDistance) return Promise.resolve([]);
        if (options.associatedWriters) return Promise.resolve(Array.from({ length: 180 }, (_, index) => ({
          uuid: `associated-${index}`, quantity: 15000 / 180, startDate: new Date(startDate.getTime() + index * 30_000),
          endDate: new Date(startDate.getTime() + (index + 1) * 30_000),
          sourceRevision: { source: { bundleIdentifier: 'com.apple.synthetic-sensor' } },
        })));
        return Promise.resolve([{ uuid: 'synthetic-distance', quantity: 100, startDate,
          endDate: new Date(startDate.getTime() + 30_000), sourceRevision: { source: { bundleIdentifier: bundle } } }]);
      },
      queryWorkoutSamples: async (request: typeof queries[number]) => {
        queries.push(request);
        return [{ ...sample, toJSON: () => sample, getWorkoutRoutes: async () => { routeReads++; return [{ locations: [
          { latitude: 45, longitude: -120, date: startDate },
          { latitude: 45.01, longitude: -120.01, date: endDate },
        ] }]; }, getStatistic: () => {
          statisticReads++;
          if (options.throwStatistics) throw new Error('unneeded native statistic');
          return Promise.resolve(undefined);
        } }];
      },
    } },
  });
  const createRecovery = loadSource<typeof import('../../src/lib/healthWorkoutRecovery')>('src/lib/healthWorkoutRecovery.ts', {
    './healthKit': health, './localDataOwner': ownership, '../store/activityStore': activity,
  }).createHealthWorkoutRecovery;
  const recovery = createRecovery();
  const refresh = loadSource<typeof import('../../src/lib/healthDistanceRefresh')>('src/lib/healthDistanceRefresh.ts', {
    './healthKit': health, './localDataOwner': ownership, '../store/activityStore': activity,
  }).refreshActivityHealthDistance;
  return { values, hooks, owner, store, recovery, refresh, queries, linkRecovery: (id: string) => createRecovery(() => true, id),
    diskActivities: () => JSON.parse(values.get('activity-store')!).state.activities as Activity[],
    get activityReads() { return activityReads; }, get recalculations() { return recalculations; },
    get routeReads() { return routeReads; }, get statisticReads() { return statisticReads; } };
}

test('one-shot reads require prior safe hydration and propagate one base error without retries', async () => {
  const original = 'retained-history';
  let saved = original, readable = false, reads = 0, writes = 0, waits = 0;
  const failure = new Error('protected data unavailable');
  const base = {
    getItem: async () => { reads += 1; if (!readable) throw failure; return saved; },
    setItem: async (_key: string, value: string) => { writes += 1; saved = value; },
    removeItem: async () => { saved = ''; },
  };
  const storage = createHydrationSafeStorage(base, async () => {
    waits += 1;
    await storage.setItem('activity-store', 'empty');
    await storage.removeItem('activity-store');
    assert.equal(saved, original);
    assert.equal(writes, 0);
    readable = true;
  });
  await assert.rejects(storage.getItemOnce('activity-store'), /not been read safely/);
  assert.equal(reads, 0, 'one-shot reads cannot establish hydration');
  assert.equal(await storage.getItem('activity-store'), original);
  assert.equal(waits, 1, 'initial hydration still retries a failed read');
  assert.equal(storage.droppedWriteCount('activity-store'), 1);
  readable = false;
  const before = reads;
  await assert.rejects(storage.getItemOnce('activity-store'), error => error === failure);
  assert.equal(reads, before + 1);
  assert.equal(waits, 1, 'confirmation must not enter the hydration retry loop');
  readable = true;
  await storage.setItem('activity-store', 'updated');
  assert.equal(await storage.getItemOnce('activity-store'), 'updated');
});

test('native-like selection through actual adapter/service/store rejects readback failure and retries the same edited row', async () => {
  const h = await harness();
  const [listed] = await h.recovery.listRecent();
  assert.equal(listed.sourceName, 'StrideOS');
  const failure = new Error('activity readback unavailable');
  h.hooks.readError = failure;
  const before = h.activityReads;
  const phases: string[] = [];
  await assert.rejects(h.recovery.restoreSelected(uuid, phase => phases.push(phase)), error => error === failure);
  assert.equal(h.activityReads, before + 1, 'a rejected base read is attempted only once');
  assert.ok(phases.includes('saving'));
  assert.equal(phases.includes('opening'), false);
  assert.equal(h.store.getState().activities.length, 1);
  const published = h.store.getState().activities[0];
  assert.equal(published.healthKit?.workoutUuid, uuid);
  assert.equal(published.metrics.routeCoordinates?.length, 2);
  assert.equal(h.diskActivities()[0].id, published.id, 'write succeeded but confirmation failed');
  h.store.getState().updateActivity(published.id, { notes: 'Keep this edit' });
  const edited = h.store.getState().getById(published.id)!;
  const recalculations = h.recalculations;
  const id = await h.recovery.restoreSelected(uuid, phase => phases.push(phase));
  assert.equal(id, published.id);
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.store.getState().getById(id), edited);
  assert.equal(h.recalculations, recalculations, 'retry does not add or recalculate the existing row');
  assert.equal(h.diskActivities()[0].notes, edited.notes);
  assert.equal(phases.at(-1), 'opening');
  assert.equal(h.queries.at(-1)?.filter?.uuid, uuid);
});

test('actual recovery rejects conflicting UUID lineage and split claims before writing a selected workout', async () => {
  const byUuid = { ...draft, id: 'retained-uuid', workoutInstanceId: 'conflicting-instance' } as Activity;
  const metadataOnlyUuid = { ...byUuid, workoutInstanceId: undefined,
    healthKit: { ...byUuid.healthKit!, workoutInstanceId: undefined } };
  const byInstance = { ...draft, id: 'retained-instance', healthKit: undefined } as Activity;
  const nestedConflict = { ...byUuid, workoutInstanceId: draft.workoutInstanceId,
    healthKit: { ...byUuid.healthKit!, workoutInstanceId: 'conflicting-instance' } };
  const hiddenIntersection = { ...byUuid, healthKit: { ...byUuid.healthKit!, workoutUuid: 'earlier-export' } };
  for (const records of [[byUuid], [metadataOnlyUuid, byInstance], [nestedConflict], [hiddenIntersection]]) {
    const h = await harness();
    h.store.setState({ activities: records });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    const before = h.values.get('activity-store');
    await h.recovery.listRecent();
    await assert.rejects(h.recovery.restoreSelected(uuid), /conflicting recording identities|More than one saved activity claims/);
    assert.equal(h.store.getState().activities, records);
    assert.equal(h.values.get('activity-store'), before);
    assert.equal(h.recalculations, 0);
  }
});

test('actual recovery preserves one consistently identified edited canonical row across Health exports', async () => {
  const h = await harness();
  const id = h.store.getState().addActivity({ ...draft, id: 'edited-canonical', notes: 'Keep original edits',
    healthKit: { ...draft.healthKit!, workoutUuid: 'earlier-export' },
    metrics: { ...draft.metrics, durationSeconds: 5300 } });
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  const retained = h.store.getState().getById(id)!;
  const before = h.values.get('activity-store');
  const recalculations = h.recalculations;
  await h.recovery.listRecent();
  assert.equal(await h.recovery.restoreSelected(uuid), id);
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.store.getState().getById(id), retained);
  assert.equal(h.store.getState().getById(id)?.healthKit?.workoutUuid, 'earlier-export');
  assert.equal(h.values.get('activity-store'), before);
  assert.equal(h.recalculations, recalculations);
});

test('actual queued recovery rechecks identity when a competing Health claim arrives after the initial guard', async () => {
  const h = await harness();
  await h.recovery.listRecent();
  const conflict = { ...draft, id: 'arrived-before-queued-commit', workoutInstanceId: 'conflicting-instance' } as Activity;
  const reads = h.activityReads;
  await assert.rejects(h.recovery.restoreSelected(uuid, phase => {
    if (phase === 'saving') h.store.setState({ activities: [conflict] });
  }), /conflicting recording identities/);
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.store.getState().activities[0], conflict);
  assert.equal(h.store.getState().getById(draft.id!), undefined);
  assert.equal(h.activityReads, reads, 'queued guard rejects before a confirmation read');
  assert.equal(h.recalculations, 0, 'the selected draft was never added');
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  assert.equal(h.diskActivities()[0].id, conflict.id);
});

test('actual selected recovery rejects contradictory top-level and nested instance claims without acknowledgment', async () => {
  const h = await harness();
  const id = h.store.getState().addActivity({ ...draft, id: 'contradictory-row',
    healthKit: { ...draft.healthKit!, workoutInstanceId: 'conflicting-instance' } });
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  await h.recovery.listRecent();
  const row = h.store.getState().getById(id);
  const before = h.values.get('activity-store');
  const phases: string[] = [];
  await assert.rejects(h.recovery.restoreSelected(uuid, phase => phases.push(phase)), /conflicting recording identities/);
  assert.equal(phases.includes('opening'), false);
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.store.getState().getById(id), row);
  assert.equal(h.values.get('activity-store'), before);
});

test('explicit flush surfaces a failed read and mismatched bytes without poisoning either queue', async () => {
  const h = await harness();
  const lease = h.owner.capture()!;
  const id = await h.store.getState().addActivityAndPersist(draft, lease, { onlyIfMissing: true });
  h.hooks.readError = new Error('flush readback failed');
  await assert.rejects(h.store.getState().awaitPersistence(lease), /flush readback failed/);
  h.hooks.readValue = null;
  await assert.rejects(h.store.getState().awaitPersistence(lease), /persistence could not be confirmed/);
  await h.store.getState().awaitPersistence(lease);
  assert.equal(h.diskActivities().length, 1);
  assert.equal(h.diskActivities()[0].id, id);
});

test('an edit during readback drains its queued write before recovery confirms the edited snapshot', async () => {
  const h = await harness();
  await h.recovery.listRecent();
  const entered = gate(), release = gate();
  h.hooks.afterRead = () => {
    delete h.hooks.afterRead;
    h.store.getState().updateActivity(draft.id!, { notes: 'Edited during readback' });
  };
  h.hooks.beforeWrite = async value => {
    if (!JSON.parse(value).state.activities[0]?.notes) return;
    delete h.hooks.beforeWrite;
    entered.resolve();
    await release.promise;
  };
  let acknowledged = false;
  const pending = h.recovery.restoreSelected(uuid).then(id => { acknowledged = true; return id; });
  try {
    await entered.promise;
    await tick();
    assert.equal(acknowledged, false, 'the old snapshot cannot acknowledge the concurrent edit');
    assert.equal(h.diskActivities()[0].notes, undefined);
  } finally { release.resolve(); }
  const id = await pending;
  assert.equal(h.store.getState().getById(id)?.notes, 'Edited during readback');
  assert.equal(h.diskActivities()[0].notes, 'Edited during readback');
});

test('continuous edits exhaust three confirmations and leave both queues usable for a later retry', async () => {
  const h = await harness();
  let changes = 0;
  h.hooks.afterRead = () => {
    changes += 1;
    h.store.getState().updateActivity(draft.id!, { notes: `Edit ${changes}` });
  };
  const lease = h.owner.capture()!;
  await assert.rejects(h.store.getState().addActivityAndPersist(draft, lease, { onlyIfMissing: true }), /kept changing.*retry/);
  assert.equal(changes, 3, 'confirmation retries have a fixed bound');
  delete h.hooks.afterRead;
  const edited = h.store.getState().getById(draft.id!)!;
  assert.equal(await h.store.getState().addActivityAndPersist(draft, lease, { onlyIfMissing: true }), edited.id);
  assert.equal(h.store.getState().getById(edited.id), edited);
  assert.equal(h.diskActivities().length, 1);
  assert.equal(h.diskActivities()[0].notes, 'Edit 3');
});

test('owner revocation during one-shot readback rejects and fences a queued addition', async () => {
  const h = await harness();
  const lease = h.owner.capture()!;
  h.hooks.afterRead = () => { delete h.hooks.afterRead; h.owner.block('signed-out'); };
  const first = assert.rejects(h.store.getState().addActivityAndPersist(draft, lease), /Account changed/);
  const queued = assert.rejects(h.store.getState().addActivityAndPersist({ ...draft, id: 'queued', workoutInstanceId: 'queued' }, lease), /Account changed/);
  await Promise.all([first, queued]);
  assert.equal(h.store.getState().getById('queued'), undefined);
  assert.equal(h.store.getState().activities.length, 1);
  await h.owner.accept('athlete', { explicitSignIn: true });
  await h.store.getState().addActivityAndPersist(draft, h.owner.capture()!, { onlyIfMissing: true });
  assert.equal(h.diskActivities().length, 1);
});

test('deletion during confirmation cannot be resurrected or acknowledged as recovered', async () => {
  const h = await harness();
  await h.recovery.listRecent();
  h.hooks.afterRead = () => {
    delete h.hooks.afterRead;
    h.store.getState().removeActivity(draft.id!);
  };
  await assert.rejects(h.recovery.restoreSelected(uuid), /Activity history changed/);
  assert.equal(h.store.getState().activities.length, 0);
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  assert.equal(h.diskActivities().length, 0);
});

function distanceEvidence() {
  return decodeHealthDistanceEvidence([{ uuid: 'synthetic-distance', quantity: 100,
    startDate, endDate: new Date(startDate.getTime() + 30_000), sourceRevision: { source: { bundleIdentifier: bundle } } }],
  { uuid, sourceBundleIdentifier: bundle, startTime: startDate.getTime(), endTime: endDate.getTime(), durationSeconds: 5400, distanceMeters: 15000 }, []);
}

test('actual evidence refresh preserves latest edits, recording data, summaries, links and load without recalculation or duplicate completion', async () => {
  const h = await harness();
  const id = h.store.getState().addActivity({ ...draft, id: 'canonical', notes: 'Athlete edit', scheduledSessionId: 'keep-schedule',
    metrics: { ...draft.metrics, distanceMeters: 14900, distanceSource: 'manual_entry', metricSources: { distance: 'manual_entry' },
      rawHeartRateSamples: [{ timestamp: startDate.getTime(), bpm: 150, source: 'apple_watch' }] } });
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  const before = h.store.getState().getById(id)!;
  const recalcs = h.recalculations;
  const evidence = distanceEvidence();
  await h.store.getState().refreshHealthDistanceAndPersist(id, evidence, h.owner.capture()!, { isCurrent: () => true });
  const after = h.store.getState().getById(id)!;
  const { healthKitDistance: _evidence, ...retainedMetrics } = after.metrics;
  assert.equal(JSON.stringify({ ...after, metrics: retainedMetrics, updatedAt: before.updatedAt }), JSON.stringify(before));
  assert.equal(after.trainingLoad, before.trainingLoad);
  assert.equal(after.metrics.rawHeartRateSamples, before.metrics.rawHeartRateSamples);
  assert.deepEqual(h.diskActivities()[0].metrics.healthKitDistance, evidence);
  assert.equal(h.recalculations, recalcs);
  assert.equal(h.store.getState().activities.length, 1);
  await h.store.getState().refreshHealthDistanceAndPersist(id, { ...evidence, retrievedAt: evidence.retrievedAt + 1 }, h.owner.capture()!, { isCurrent: () => true });
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.recalculations, recalcs);
});

test('actual evidence refresh rejects missing, duplicated and contradictory identities before a mutation', async () => {
  for (const mode of ['missing', 'duplicate', 'contradiction', 'instance-claim']) {
    const h = await harness();
    const id = h.store.getState().addActivity({ ...draft, id: 'canonical' });
    if (mode === 'missing') h.store.getState().removeActivity(id);
    if (mode === 'duplicate') h.store.setState({ activities: [...h.store.getState().activities, { ...h.store.getState().getById(id)!, id: 'duplicate' }] });
    if (mode === 'contradiction') h.store.getState().updateActivity(id, { workoutInstanceId: 'contradiction' });
    if (mode === 'instance-claim') h.store.setState({ activities: [...h.store.getState().activities, { ...h.store.getState().getById(id)!, id: 'other', healthKit: undefined }] });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    const before = h.values.get('activity-store');
    await assert.rejects(h.store.getState().refreshHealthDistanceAndPersist(id, distanceEvidence(), h.owner.capture()!, { isCurrent: () => true }));
    assert.equal(h.values.get('activity-store'), before, mode);
  }
});

test('actual evidence readback failure is not success and retry confirms the existing row', async () => {
  const h = await harness();
  const id = h.store.getState().addActivity({ ...draft, id: 'canonical' });
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  const evidence = distanceEvidence();
  h.hooks.readError = new Error('refresh confirmation failed');
  await assert.rejects(h.store.getState().refreshHealthDistanceAndPersist(id, evidence, h.owner.capture()!, { isCurrent: () => true }), /confirmation failed/);
  assert.equal(h.store.getState().activities.length, 1);
  await h.store.getState().refreshHealthDistanceAndPersist(id, evidence, h.owner.capture()!, { isCurrent: () => true });
  assert.deepEqual(h.diskActivities()[0].metrics.healthKitDistance, evidence);
});

test('actual evidence refresh handles concurrent edit and rejects deletion, cancellation and owner revocation during confirmation', async () => {
  for (const mode of ['edit', 'delete', 'cancel', 'owner']) {
    const h = await harness();
    const id = h.store.getState().addActivity({ ...draft, id: 'canonical' });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    let current = true;
    h.hooks.afterRead = () => {
      delete h.hooks.afterRead;
      if (mode === 'edit') h.store.getState().updateActivity(id, { notes: 'Concurrent edit' });
      if (mode === 'delete') h.store.getState().removeActivity(id);
      if (mode === 'cancel') current = false;
      if (mode === 'owner') h.owner.block('signed-out');
    };
    const pending = h.store.getState().refreshHealthDistanceAndPersist(id, distanceEvidence(), h.owner.capture()!, { isCurrent: () => current });
    if (mode === 'edit') {
      await pending;
      assert.equal(h.diskActivities()[0].notes, 'Concurrent edit');
    } else await assert.rejects(pending);
    assert.ok(h.store.getState().activities.length <= 1);
    if (mode === 'delete') assert.equal(h.store.getState().getById(id), undefined);
  }
});

test('refresh service through actual adapter and store targets the linked UUID and durably enriches the existing edited row', async () => {
  const h = await harness({ throwStatistics: true, redundantResume: true });
  const id = h.store.getState().addActivity({ ...draft, id: 'already-recovered', notes: 'Retain this note' });
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  const recalcs = h.recalculations;
  await h.refresh(id, () => true);
  assert.equal(h.queries.at(-1)?.filter?.uuid, uuid);
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.diskActivities()[0].id, id);
  assert.equal(h.diskActivities()[0].notes, 'Retain this note');
  assert.equal(h.diskActivities()[0].metrics.healthKitDistance?.workoutUuid, uuid);
  assert.equal(h.recalculations, recalcs);
  assert.equal(h.routeReads, 0); assert.equal(h.statisticReads, 0);
  await assert.rejects(h.refresh(id, () => false), /not confirmed/);
});

test('selected Health distance attaches to an unlinked GPS row through actual adapter, picker service and durable store without another completion', async () => {
  const h = await harness({ throwStatistics: true, redundantResume: true });
  const id = h.store.getState().addActivity({ ...draft, id: 'gps-row', source: 'tracked', healthKit: undefined,
    notes: 'Original race note', scheduledSessionId: 'keep-link', legacyWorkoutId: 'keep-workout',
    metrics: { ...draft.metrics, distanceMeters: 15200, distanceSource: 'gps' } });
  await h.store.getState().awaitPersistence(h.owner.capture()!);
  const before = h.store.getState().getById(id)!;
  const recalcs = h.recalculations;
  const recovery = h.linkRecovery(id);
  await recovery.listRecent();
  assert.equal(await recovery.restoreSelected(uuid), id);
  const after = h.store.getState().getById(id)!;
  assert.equal(h.routeReads, 0);
  assert.equal(h.statisticReads, 0);
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.recalculations, recalcs);
  assert.equal(after.trainingLoad, before.trainingLoad);
  assert.equal(after.metrics.distanceMeters, before.metrics.distanceMeters);
  assert.equal(after.notes, before.notes);
  assert.equal(after.scheduledSessionId, before.scheduledSessionId);
  assert.equal(h.diskActivities()[0].healthKit?.workoutUuid, uuid);
  assert.equal(h.diskActivities()[0].healthKit?.routeStatus, 'not_read');
  assert.equal(h.diskActivities()[0].metrics.healthKitDistance?.workoutUuid, uuid);
  await recovery.restoreSelected(uuid);
  assert.equal(h.store.getState().activities.length, 1);
  assert.equal(h.recalculations, recalcs);
});

test('distance query failures leave linked and first-link activities byte-for-byte unchanged before persistence', async () => {
  for (const linked of [true, false]) for (const distanceFailure of ['sync', 'async'] as const) {
    const h = await harness({ throwStatistics: true, distanceFailure });
    const id = h.store.getState().addActivity({ ...draft, id: 'retained-race', notes: 'Keep edits',
      healthKit: linked ? draft.healthKit : undefined });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    const before = h.values.get('activity-store');
    const beforeReads = h.activityReads;
    const recalcs = h.recalculations;
    const recovery = h.linkRecovery(id);
    if (!linked) await recovery.listRecent();
    await assert.rejects(linked ? h.refresh(id, () => true) : recovery.restoreSelected(uuid), error => {
      assert.match((error as Error).message, /DISTANCE_QUERY_FAILED/);
      assert.doesNotMatch((error as Error).message, /private native|unlock/i);
      return true;
    });
    assert.equal(h.values.get('activity-store'), before);
    assert.equal(h.activityReads, beforeReads, 'A read failure never enters the durable mutation');
    assert.equal(h.recalculations, recalcs);
    assert.equal(h.routeReads, 0); assert.equal(h.statisticReads, 0);
  }
});

test('associated-writer distance reaches both refresh paths and durable readback without changing race summaries or claiming early success', async () => {
  for (const linked of [true, false]) {
    const h = await harness({ throwStatistics: true, associatedWriters: true });
    const id = h.store.getState().addActivity({ ...draft, id: 'kept-race', notes: 'Keep my race note',
      healthKit: linked ? draft.healthKit : undefined, metrics: { ...draft.metrics, distanceMeters: 15200, distanceSource: 'gps' } });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    const before = h.store.getState().getById(id)!;
    const recalcs = h.recalculations;
    const recovery = h.linkRecovery(id);
    if (!linked) await recovery.listRecent();
    const refresh = () => linked ? h.refresh(id, () => true) : recovery.restoreSelected(uuid);
    h.hooks.readError = new Error('Unconfirmed scope save');
    await assert.rejects(refresh(), /Unconfirmed scope save/);
    await refresh();
    const saved = h.diskActivities()[0];
    assert.equal(h.diskActivities().length, 1);
    assert.equal(saved.id, id);
    assert.equal(saved.notes, before.notes);
    assert.equal(saved.metrics.distanceMeters, before.metrics.distanceMeters);
    assert.deepEqual(saved.trainingLoad, before.trainingLoad);
    assert.equal(saved.metrics.healthKitDistance?.version, 2);
    assert.deepEqual(saved.metrics.healthKitDistance?.sampleScope, { kind: 'exact_workout', workoutUuid: uuid });
    assert.equal(saved.metrics.healthKitDistance?.sourceBundleIdentifier, bundle);
    assert.ok(saved.metrics.healthKitDistance?.samples.every(s => s.sourceBundleIdentifier === 'com.apple.synthetic-sensor'));
    assert.equal(buildHealthDistanceSplits(saved, 'metric')?.status, 'complete');
    assert.equal(h.routeReads, 0); assert.equal(h.statisticReads, 0); assert.equal(h.recalculations, recalcs);
  }
});

test('empty reader responses preserve existing linked and unlinked recordings without entering the mutation', async () => {
  for (const linked of [true, false]) {
    const h = await harness({ throwStatistics: true, emptyDistance: true });
    const id = h.store.getState().addActivity({ ...draft, id: 'kept-race', healthKit: linked ? draft.healthKit : undefined });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    const before = h.values.get('activity-store');
    const recovery = h.linkRecovery(id);
    if (!linked) await recovery.listRecent();
    await assert.rejects(linked ? h.refresh(id, () => true) : recovery.restoreSelected(uuid), /DISTANCE_SAMPLES_EMPTY/);
    assert.equal(h.values.get('activity-store'), before);
    assert.equal(h.store.getState().activities.length, 1);
  }
});

test('first-link requires exact lineage and preserves unlinked data on failed confirmation and retry', async () => {
  for (const identity of ['synthetic-recording', undefined, 'different-instance']) {
    const h = await harness();
    const id = h.store.getState().addActivity({ ...draft, id: 'gps-row', source: 'tracked', healthKit: undefined, workoutInstanceId: identity });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    const recovery = h.linkRecovery(id);
    await recovery.listRecent();
    const before = h.values.get('activity-store');
    if (identity !== 'synthetic-recording') {
      await assert.rejects(recovery.restoreSelected(uuid), /exact StrideOS recording identity|conflicting/);
      assert.equal(h.values.get('activity-store'), before);
      assert.equal(h.store.getState().getById(id)?.healthKit, undefined);
    } else {
      h.hooks.readError = new Error('link confirmation failed');
      await assert.rejects(recovery.restoreSelected(uuid), /confirmation failed/);
      assert.equal(h.store.getState().activities.length, 1);
      assert.equal(await recovery.restoreSelected(uuid), id);
      assert.equal(h.diskActivities().length, 1);
    }
  }
});

test('first-link final readback revalidates lineage and sport after early Health publication', async () => {
  for (const change of ['activity-claim', 'legacy-proof', 'sport']) {
    const h = await harness();
    const id = h.store.getState().addActivity({ ...draft, id: 'gps-row', source: 'tracked', healthKit: undefined,
      workoutInstanceId: change === 'legacy-proof' ? undefined : draft.workoutInstanceId,
      legacyWorkoutId: change === 'legacy-proof' ? 'retained-legacy' : undefined });
    await h.store.getState().awaitPersistence(h.owner.capture()!);
    const metadata = { ...draft.healthKit!, ...(change === 'legacy-proof'
      ? { workoutInstanceId: undefined, strideOSWorkoutId: 'retained-legacy' } : {}) };
    h.hooks.afterRead = () => {
      delete h.hooks.afterRead;
      const published = h.store.getState().getById(id)!;
      if (change === 'activity-claim') h.store.getState().updateActivity(id, { healthKit: { ...published.healthKit!, strideOSActivityId: 'another-activity' } });
      if (change === 'legacy-proof') h.store.getState().updateActivity(id, { legacyWorkoutId: undefined });
      if (change === 'sport') h.store.getState().updateActivity(id, { activityType: 'walking' });
    };
    await assert.rejects(h.store.getState().refreshHealthDistanceAndPersist(id, distanceEvidence(), h.owner.capture()!, {
      isCurrent: () => true, link: { activityType: 'running', metadata },
    }), /contradictory|exact StrideOS recording identity|not compatible/);
    assert.equal(h.store.getState().activities.length, 1);
    if (change === 'activity-claim') assert.equal(h.store.getState().getById(id)?.healthKit?.strideOSActivityId, 'another-activity');
    if (change === 'legacy-proof') assert.equal(h.store.getState().getById(id)?.legacyWorkoutId, undefined);
    if (change === 'sport') assert.equal(h.store.getState().getById(id)?.activityType, 'walking');
  }
});
