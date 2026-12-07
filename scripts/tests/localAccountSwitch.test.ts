import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const TOKEN = 'sb-example-auth-token';
const OWNER = 'strideos-local-data-owner-v1';
const ACTIVE_SLOT = 'strideos-account-slots-v1';
const PROFILE = 'onboarding-store';
const WORKOUTS = 'workout-store';
const account = (id: string) => ({ user: { id }, access_token: id + '-access', refresh_token: id + '-refresh', expires_at: 9999999999 });
const oldPlan = JSON.stringify({ state: { onboardingComplete: true, data: { name: 'Original' } } });
const oldHistory = JSON.stringify({ state: { history: [{ id: 'original local-only workout' }] } });
const newPlan = JSON.stringify({ state: { onboardingComplete: true, data: { name: 'Second' } } });

function device() {
  const disk = new Map([[PROFILE, oldPlan], [WORKOUTS, oldHistory]]);
  const keychain = new Map([[TOKEN, JSON.stringify(account('A'))]]);
  const faults = { interruptedWrite: false, blockCommit: false, failNativeReload: false };
  let reloads = 0;
  const AsyncStorage = {
    getItem: async (key: string) => disk.get(key) ?? null,
    getAllKeys: async () => [...disk.keys()],
    setItem: async (key: string, value: string) => { disk.set(key, value); },
    removeItem: async (key: string) => { disk.delete(key); },
  };
  const secure = {
    getItemAsync: async (key: string) => keychain.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => {
      if (faults.interruptedWrite && key.includes('account-B.') && key.endsWith(OWNER)) throw new Error('synthetic protected write failure');
      if (faults.blockCommit && key === ACTIVE_SLOT) throw new Error('synthetic switch commit failure');
      keychain.set(key, value);
    },
    deleteItemAsync: async (key: string) => { keychain.delete(key); },
  };
  async function boot() {
    const modules = new Map<string, { exports: any }>();
    let callbackExchanges = 0;
    const native = createRequire(resolve('package.json'));
    const fakeStore = { getState: () => ({ restorePendingCompletions: async () => {} }) };
    const stopped = async () => {};
    const stubs: Record<string, unknown> = {
      'react-native': { Platform: { OS: 'ios' }, AppState: { addEventListener() {} } },
      '@react-native-async-storage/async-storage': AsyncStorage,
      'expo-secure-store': secure,
      'expo': { reloadAppAsync: async () => { reloads++; if (faults.failNativeReload) throw new Error('synthetic reload failure'); } },
      'expo-linking': { createURL: (path: string) => 'strideos://' + path },
      'expo-crypto': {
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        digestStringAsync: async (_: string, value: string) => createHash('sha256').update(value).digest('hex'),
      },
      'expo-apple-authentication': { addRevokeListener() {} },
      'expo-web-browser': {},
      '@supabase/supabase-js': {
        isAuthRetryableFetchError: () => false,
        createClient: (_url: string, _key: string, { auth: { storage } }: any) => {
          async function authenticate(id: string) {
            const session = account(id);
            await storage.setItem(TOKEN, JSON.stringify(session));
            return { data: { session }, error: null };
          }
          return { auth: {
            getSession: async () => ({ data: { session: JSON.parse(await storage.getItem(TOKEN) ?? 'null') }, error: null }),
            signOut: async () => { await storage.removeItem(TOKEN); return { error: null }; },
            signInWithPassword: async ({ email }: { email: string }) => authenticate(email.toUpperCase()),
            signUp: async () => ({ data: { session: null }, error: null }),
            exchangeCodeForSession: async (code: string) => { callbackExchanges++; return authenticate(code.toUpperCase()); },
            onAuthStateChange() {}, stopAutoRefresh() {},
          } };
        },
      },
      [resolve('src/lib/gpsTracking')]: { stopLocationTracking: stopped },
      [resolve('src/lib/activityGpsTracking')]: { stopActivityLocationTracking: stopped },
      [resolve('src/lib/notifications')]: { clearTrainingNotifications: stopped },
      [resolve('src/lib/voiceCue')]: { clearVoiceCueQueue() {} },
      [resolve('modules/stride-live-activity/src')]: { endStrengthLiveActivity: stopped, endStrideRunLiveActivityIfMatching: stopped },
      [resolve('src/store/activeRunStore')]: { useActiveRunStore: fakeStore },
      [resolve('src/store/activeActivityStore')]: { useActiveActivityStore: fakeStore },
      [resolve('src/store/activeStrengthSessionStore')]: { useActiveStrengthSessionStore: fakeStore },
      [resolve('src/store/workoutStore')]: { useWorkoutStore: fakeStore },
      [resolve('src/store/customWorkoutStore')]: { useCustomWorkoutStore: fakeStore },
      [resolve('src/store/strengthStore')]: { useStrengthStore: fakeStore },
      [resolve('src/store/checkInStore')]: { useCheckInStore: fakeStore },
      [resolve('src/store/activityStore')]: { useActivityStore: fakeStore },
      [resolve('src/lib/syncService')]: { hydrateFromSupabase: async () => { throw new Error('Network fixture'); } },
    };
    function load(filename: string): any {
      const absolute = resolve(filename).replace(/\.ts$/, '');
      if (Object.hasOwn(stubs, absolute)) return stubs[absolute];
      const loaded = modules.get(absolute);
      if (loaded) return loaded.exports;
      const module = { exports: {} };
      modules.set(absolute, module);
      const code = ts.transpileModule(readFileSync(absolute + '.ts', 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
      }).outputText;
      vm.runInNewContext(code, { module, exports: module.exports, URL, URLSearchParams, Date, setTimeout, clearTimeout, console,
        process: { env: { EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'synthetic-public' } },
        require: (id: string) => Object.hasOwn(stubs, id) ? stubs[id] : id.startsWith('.') ? load(resolve(dirname(absolute), id)) : native(id),
      }, { filename: absolute + '.ts' });
      return module.exports;
    }
    load('src/lib/accountDeletionControl'); // installs the actual startup guard
    const auth = load('src/store/authStore') as typeof import('../../src/store/authStore');
    const slots = load('src/lib/localAccountSlots') as typeof import('../../src/lib/localAccountSlots');
    await auth.useAuthStore.getState().initialize();
    return { auth, slots, callbackExchanges: () => callbackExchanges, state: () => auth.useAuthStore.getState() };
  }
  return { boot, disk, keychain, faults, reloads: () => reloads };
}

test('sign out, confirm a new account, and sign back into the original across restarts', async () => {
  const phone = device();
  const a = await phone.boot();
  assert.equal(a.state().user?.id, 'A');
  assert.equal(await a.slots.accountAsyncStorage.getItem(WORKOUTS), oldHistory);
  await a.state().signOut();
  assert.equal(await a.state().signUp('b', 'synthetic-password'), null);
  const link = 'strideos://auth/callback?code=b&type=signup';
  const result = await a.auth.completeAuthLink(link);
  assert.equal(result.error, null);
  assert.equal(result.switched, true);
  assert.equal(phone.reloads(), 1);
  assert.equal(a.state().canAccessLocalData, false, 'the old runtime never mounts B');
  assert.equal(await a.slots.accountAsyncStorage.getItem(PROFILE), oldPlan, 'the old runtime retains its storage root');
  assert.equal(phone.keychain.has(TOKEN), false);
  assert.equal(JSON.parse(phone.keychain.get(OWNER)!).ownerUserId, 'A');

  const b = await phone.boot();
  assert.equal(b.state().user?.id, 'B');
  assert.equal(await b.slots.accountAsyncStorage.getItem(PROFILE), null, 'a new account starts onboarding');
  assert.equal(await b.slots.accountAsyncStorage.getItem(WORKOUTS), null);
  assert.deepEqual(Array.from(await b.slots.accountAsyncStorage.getAllKeys()), []);
  assert.equal(b.slots.localAccountMediaRoot('file:///Documents/'), 'file:///Documents/strideos-account-slots/account-B/');
  assert.equal((await b.auth.completeAuthLink(link)).error, null);
  assert.equal(b.callbackExchanges(), 0, 'reload does not exchange the consumed signup link again');
  await b.slots.accountAsyncStorage.setItem(PROFILE, newPlan);
  await b.state().signOut();
  assert.equal(await b.state().signIn('a', 'synthetic-password'), null);
  const aAgain = await phone.boot();
  assert.equal(aAgain.state().user?.id, 'A');
  assert.equal(await aAgain.slots.accountAsyncStorage.getItem(PROFILE), oldPlan);
  assert.equal(await aAgain.slots.accountAsyncStorage.getItem(WORKOUTS), oldHistory);
  assert.equal(aAgain.slots.localAccountMediaRoot('file:///Documents/'), 'file:///Documents/');
  await aAgain.state().signOut();
  assert.equal(await aAgain.state().signIn('b', 'synthetic-password'), null);
  const bAgain = await phone.boot();
  assert.equal(bAgain.state().user?.id, 'B');
  assert.equal(await bAgain.slots.accountAsyncStorage.getItem(PROFILE), newPlan);
  assert.equal(await bAgain.slots.accountAsyncStorage.getItem(WORKOUTS), null);
  await bAgain.slots.accountAsyncStorage.removeItem(PROFILE);
  assert.equal(phone.disk.get(PROFILE), oldPlan, 'removal in B never deletes A data');
});

test('storage failures leave the original account and its training history intact', async () => {
  for (const fault of ['interruptedWrite', 'blockCommit'] as const) {
    const phone = device();
    const a = await phone.boot();
    await a.state().signOut();
    phone.faults[fault] = true;
    assert.ok(await a.state().signIn('b', 'synthetic-password'));
    assert.equal(phone.reloads(), 0);
    assert.equal(phone.keychain.has(ACTIVE_SLOT), false);
    assert.equal(phone.disk.get(PROFILE), oldPlan);
    assert.equal(phone.disk.get(WORKOUTS), oldHistory);
    phone.faults[fault] = false;
    const reopened = await phone.boot();
    assert.equal(reopened.state().canAccessLocalData, false);
    assert.equal(await reopened.state().signIn('a', 'synthetic-password'), null);
    assert.equal(reopened.state().user?.id, 'A');
  }
});

test('a native reload failure can resume the committed account after reopening', async () => {
  const phone = device();
  const a = await phone.boot();
  await a.state().signOut();
  phone.faults.failNativeReload = true;
  assert.match((await a.state().signIn('b', 'synthetic-password'))!, /Close and reopen/);
  assert.equal(a.state().canAccessLocalData, false);
  assert.equal(phone.disk.get(WORKOUTS), oldHistory);
  const b = await phone.boot();
  assert.equal(b.state().user?.id, 'B');
  assert.equal(await b.slots.accountAsyncStorage.getItem(PROFILE), null);
});


test('an interrupted selection for one new account cannot prevent a different account from opening', async () => {
  const phone = device();
  const first = await phone.boot();
  await first.state().signOut();
  phone.faults.blockCommit = true;
  assert.ok(await first.state().signIn('b', 'synthetic-password'));
  phone.faults.blockCommit = false;

  const reopened = await phone.boot();
  assert.equal(await reopened.state().signIn('c', 'synthetic-password'), null);
  const c = await phone.boot();
  assert.equal(c.state().user?.id, 'C');
  assert.equal(await c.slots.accountAsyncStorage.getItem(WORKOUTS), null);
  assert.equal(phone.disk.get(WORKOUTS), oldHistory);
});

test('a second account cannot take over a profile before the original owner signs out', async () => {
  const phone = device();
  const a = await phone.boot();
  const result = await a.auth.completeAuthLink('strideos://auth/callback?code=b&type=signup');
  assert.equal(result.accessIssue, 'owner-conflict');
  assert.equal(phone.reloads(), 0);
  assert.equal(phone.keychain.has(ACTIVE_SLOT), false);
  assert.equal(JSON.parse(phone.keychain.get(OWNER)!).ownerUserId, 'A');
  assert.equal(phone.disk.get(WORKOUTS), oldHistory);
});
