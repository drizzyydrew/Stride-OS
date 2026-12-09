import { requireOptionalNativeModule } from 'expo-modules-core';
import { AppState, Platform } from 'react-native';
import { useOnboardingStore } from '../store/onboardingStore';
import { getAppStorage } from '../store/persistStorage';
import { captureOwnerLease, getLocalDataOwner, ownerLeaseIsCurrent } from './localDataOwner';
import { restoreHealthActivityHistory } from './healthActivityRestore';

type NativeRestore = {
  begin(token: string): Promise<void>;
  progress(token: string, done: number, total: number): Promise<void>;
  finish(token: string, success: boolean): Promise<void>;
  addListener(event: 'onRestorePaused', listener: (event: { token: string }) => void): { remove(): void };
};
const native = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeRestore>('StrideHealthRestore') : null;
const PENDING_KEY = 'apple-health-restore-pending';
type Snapshot = {
  status: 'idle' | 'running' | 'paused' | 'complete' | 'error';
  owner?: string;
  progress?: string;
  message?: string;
};
const idle: Snapshot = { status: 'idle' };
let snapshot: Snapshot = idle;
let running: Promise<void> | null = null;
let sequence = 0;
const listeners = new Set<() => void>();

function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach(listener => listener());
}

export function subscribeHealthRestore(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function healthRestoreSnapshot() {
  return snapshot.owner === captureOwnerLease()?.ownerUserId ? snapshot : idle;
}

export async function loadHealthRestoreStatus() {
  const lease = captureOwnerLease();
  if (!lease || running || snapshot.owner === lease.ownerUserId) return;
  const saved = await getAppStorage().getItem(PENDING_KEY);
  if (!running && ownerLeaseIsCurrent(lease) && saved === lease.ownerUserId) {
    publish({ status: 'paused', owner: lease.ownerUserId, message: 'Previously saved workouts are ready. Resume to finish the import.' });
  }
}

export function startHealthRestore() {
  const lease = captureOwnerLease();
  if (!lease || running) return;
  const owner = lease.ownerUserId;
  const token = String(++sequence);
  publish({ status: 'running', owner, progress: 'Connecting to Apple Health…' });
  let paused = false;
  let success = false;
  let reportedAt = 0;
  const checkRunning = () => {
    if (paused || !ownerLeaseIsCurrent(lease)) throw new Error('Restore paused');
  };
  const subscription = native?.addListener('onRestorePaused', event => {
    if (event.token === token) paused = true;
  });
  const unsubscribe = getLocalDataOwner()?.onLeaseInvalidated(reason => {
    paused = true;
    if (reason === 'revoke') publish(idle);
    void native?.finish(token, false).catch(() => {});
  });

  running = (async () => {
    try {
      await native?.begin(token).catch(() => {});
      checkRunning();
      const storage = getAppStorage();
      await storage.setItem(PENDING_KEY, owner);
      checkRunning();
      const result = await restoreHealthActivityHistory((done, total, phase) => {
        // Limit React and native bridge work while the samples flow in.
        const now = Date.now();
        if (done !== total && now - reportedAt < 250) return;
        reportedAt = now;
        publish({ status: 'running', owner, progress: total
          ? `${phase === 'saving' ? 'Saving' : 'Checking'} ${done.toLocaleString()} of ${total.toLocaleString()} workouts…`
          : 'Reading Apple Health…' });
        if (total) void native?.progress(token, Math.min(done, total - 1), total).catch(() => {});
      }, checkRunning);
      checkRunning();
      await storage.removeItem(PENDING_KEY);
      checkRunning();
      success = true;
      if (result.restored || result.alreadyPresent) {
        useOnboardingStore.getState().updateData({ profileChecklistRestoredHealth: true });
      }
      const summary = result.restored
        ? `${result.restored.toLocaleString()} workouts added${result.withRoutes ? `, including ${result.withRoutes.toLocaleString()} with routes` : ''}.`
        : result.sampleCount ? 'No new workouts to add.' : 'Apple Health returned no readable workouts. Check Health permissions for StrideOS.';
      publish({ status: 'complete', owner, message: summary });
    } catch (error) {
      if (!ownerLeaseIsCurrent(lease)) return;
      if (paused || AppState.currentState === 'background') {
        publish({ status: 'paused', owner, message: 'Previously saved workouts are ready. Resume to finish the import.' });
      } else {
        publish({ status: 'error', owner, message: error instanceof Error ? error.message : 'Apple Health could not be read.' });
      }
    } finally {
      subscription?.remove();
      unsubscribe?.();
      await native?.finish(token, success).catch(() => {});
      running = null;
    }
  })();
}
