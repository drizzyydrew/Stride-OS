import { reloadAppAsync } from 'expo';
import * as SecureStore from 'expo-secure-store';
import type { Session } from '@supabase/supabase-js';
import { accountDeletionControl } from './accountDeletionControl';
import { accountStorageBarrier } from './localAccountCleanup';
import { beginLocalAccountSwitch, localAccountKey, stageLocalAccountSlot } from './localAccountSlots';
import { LOCAL_DATA_OWNER_KEY, type OwnerRecord } from './localDataOwner';
import { getSupabaseAvailability, localDataOwner, supabaseSessionStorageKey } from './supabase';

export async function switchToVerifiedAccount(
  session: Session, target: string | null, isCurrent: () => boolean, callbackKey?: string,
): Promise<void> {
  const current = () => isCurrent() && localDataOwner.logoutFenced
    && accountDeletionControl.getSnapshot().mode === 'open';
  const sessionKey = supabaseSessionStorageKey();
  if (!current() || !sessionKey) throw new Error('The account change could not be started.');
  const release = beginLocalAccountSwitch();
  try {
    const availability = getSupabaseAvailability();
    if (availability.status === 'available') availability.client.auth.stopAutoRefresh();
    const [gps, outdoor, notifications, voice, liveActivity, runStore, outdoorStore, strengthStore] = await Promise.all([
      import('./gpsTracking'), import('./activityGpsTracking'), import('./notifications'), import('./voiceCue'),
      import('../../modules/stride-live-activity/src'), import('../store/activeRunStore'),
      import('../store/activeActivityStore'), import('../store/activeStrengthSessionStore'),
    ]);
    voice.clearVoiceCueQueue();
    const run = runStore.useActiveRunStore.getState().workoutInstanceId;
    const activity = outdoorStore.useActiveActivityStore.getState().workoutInstanceId;
    const strength = strengthStore.useActiveStrengthSessionStore.getState().session?.workoutInstanceId;
    await Promise.all([
      gps.stopLocationTracking(), outdoor.stopActivityLocationTracking(), notifications.clearTrainingNotifications(),
      run ? liveActivity.endStrideRunLiveActivityIfMatching(run) : Promise.resolve(),
      activity ? liveActivity.endStrideRunLiveActivityIfMatching(activity) : Promise.resolve(),
      strength ? liveActivity.endNativeStrengthProjection(strength) : Promise.resolve(),
      liveActivity.endStrengthLiveActivity(),
    ]);
    await accountStorageBarrier.drain();
    let consumedCallback: string | undefined;
    if (callbackKey) {
      const { digestStringAsync, CryptoDigestAlgorithm } = await import('expo-crypto');
      consumedCallback = await digestStringAsync(CryptoDigestAlgorithm.SHA256, callbackKey);
    }
    await stageLocalAccountSlot(target ?? `account-${session.user.id}`, async slot => {
      const ownerKey = localAccountKey(LOCAL_DATA_OWNER_KEY, slot);
      const credentialKey = localAccountKey(sessionKey, slot);
      const oldOwner = await SecureStore.getItemAsync(ownerKey);
      if (oldOwner !== null) {
        const record = JSON.parse(oldOwner) as OwnerRecord;
        if (record.version !== 1 || record.ownerUserId !== session.user.id || record.unclaimed) {
          throw new Error('The saved profile belongs to another account.');
        }
      }
      const nextOwner: OwnerRecord = { version: 1, ownerUserId: session.user.id, logoutFence: false, unclaimed: false };
      // Prepare the inactive profile before the commit that selects it on
      // launch. The old process retains its original scope throughout.
      await SecureStore.setItemAsync(credentialKey, JSON.stringify(session));
      await SecureStore.setItemAsync(ownerKey, JSON.stringify(nextOwner));
    }, current, consumedCallback);
    // Keep the old process fenced if native reload is unavailable.
    await reloadAppAsync('Open verified StrideOS account');
  } finally {
    release();
  }
}
