import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

type Job = typeof import('../../src/lib/healthRestoreJob');
type Restore = typeof import('../../src/lib/healthActivityRestore').restoreHealthActivityHistory;
const result = { restored: 4, withRoutes: 2, alreadyPresent: 0, sampleCount: 4, tooShort: 0, deletedCount: 0, skippedCount: 0 };

function createJobHarness(persisted = new Map<string, string>()) {
  const lease = { ownerUserId: 'original', generation: 1 };
  let current: typeof lease | null = lease;
  let paused: ((event: { token: string }) => void) | undefined;
  let revoked: ((reason: 'revoke') => void) | undefined;
  let finish: ((value: typeof result) => void) | undefined;
  let check: (() => void) | undefined;
  let progress: Parameters<Restore>[0];
  let scans = 0;
  const taskResults: boolean[] = [];
  const native = {
    begin: async () => {},
    progress: async () => {},
    finish: async (_token: string, success: boolean) => { taskResults.push(success); },
    addListener: (_name: string, listener: typeof paused) => { paused = listener; return { remove() { paused = undefined; } }; },
  };
  const mocks: Record<string, unknown> = {
    'expo-modules-core': { requireOptionalNativeModule: () => native },
    'react-native': { AppState: { currentState: 'active' }, Platform: { OS: 'ios' } },
    '../store/persistStorage': { getAppStorage: () => ({
      getItem: async (key: string) => persisted.get(key) ?? null,
      setItem: async (key: string, value: string) => { persisted.set(key, value); },
      removeItem: async (key: string) => { persisted.delete(key); },
    }) },
    '../store/onboardingStore': { useOnboardingStore: { getState: () => ({ updateData() {} }) } },
    './localDataOwner': {
      captureOwnerLease: () => current,
      ownerLeaseIsCurrent: (value: typeof lease) => current === value,
      getLocalDataOwner: () => ({ onLeaseInvalidated: (listener: typeof revoked) => { revoked = listener; return () => {}; } }),
    },
    './healthActivityRestore': {
      restoreHealthActivityHistory: async (onProgress: typeof progress, guard: () => void) => {
        scans++;
        progress = onProgress;
        check = guard;
        const payload = await new Promise<typeof result>(resolve => { finish = resolve; });
        guard();
        return payload;
      },
    },
  };
  const exports = {};
  const source = ts.transpileModule(readFileSync('src/lib/healthRestoreJob.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(source, { exports, require: (name: string) => mocks[name], Date });
  return {
    job: exports as Job, persisted, taskResults, scans: () => scans,
    advance: () => { check?.(); progress?.(4, 25, 'reading'); },
    finish: () => finish?.(result),
    pause: () => paused?.({ token: '1' }),
    revoke: () => { current = { ...lease, ownerUserId: 'switched', generation: 2 }; revoked?.('revoke'); },
  };
}

const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test('restore survives navigation and remounts, runs once, and exposes durable completion', async () => {
  const h = createJobHarness();
  let first = 0;
  const unmount = h.job.subscribeHealthRestore(() => { first++; });
  h.job.startHealthRestore();
  h.job.startHealthRestore();
  await settle();
  unmount();
  h.advance();
  assert.equal(h.scans(), 1);
  assert.equal(first, 1);
  assert.match(h.job.healthRestoreSnapshot().progress ?? '', /4 of 25/);
  h.finish();
  await settle();
  assert.equal(h.job.healthRestoreSnapshot().status, 'complete');
  assert.equal(h.persisted.size, 0);
  assert.deepEqual(h.taskResults, [true]);
});

test('iOS expiration pauses safely and leaves an account-scoped resume marker across relaunch', async () => {
  const h = createJobHarness();
  h.job.startHealthRestore();
  await settle();
  h.pause();
  assert.throws(h.advance, /Restore paused/);
  h.finish();
  await settle();
  assert.equal(h.job.healthRestoreSnapshot().status, 'paused');
  assert.deepEqual(h.taskResults, [false]);
  const reopened = createJobHarness(h.persisted);
  await reopened.job.loadHealthRestoreStatus();
  assert.equal(reopened.job.healthRestoreSnapshot().status, 'paused');
});

test('a signed-out restore cannot publish status or success under the next account', async () => {
  const h = createJobHarness();
  h.job.startHealthRestore();
  await settle();
  h.revoke();
  h.finish();
  await settle();
  await h.job.loadHealthRestoreStatus();
  assert.equal(h.job.healthRestoreSnapshot().status, 'idle');
  assert.ok(h.taskResults.length && h.taskResults.every(success => !success));
});
