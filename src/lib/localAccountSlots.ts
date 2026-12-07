import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const ORIGINAL_ACCOUNT_SLOT = 'original';
const SELECTION_KEY = 'strideos-account-slots-v1';
const SLOT_KEY_PREFIX = 'strideos-account-slot.';
const SLOT_ID = /^account-[a-zA-Z0-9_-]{1,64}$/;
type AccountSelection = { version: 1; active: string; slots: string[]; consumedCallback?: string };
const ORIGINAL: AccountSelection = { version: 1, active: ORIGINAL_ACCOUNT_SLOT, slots: [ORIGINAL_ACCOUNT_SLOT] };

function decodeSelection(raw: string | null): AccountSelection {
  if (raw === null) return ORIGINAL;
  const value = JSON.parse(raw) as AccountSelection;
  if (value?.version !== 1 || !Array.isArray(value.slots) || value.slots[0] !== ORIGINAL_ACCOUNT_SLOT
    || new Set(value.slots).size !== value.slots.length
    || value.slots.slice(1).some(id => typeof id !== 'string' || !SLOT_ID.test(id))
    || !value.slots.includes(value.active)
    || (value.consumedCallback !== undefined && !/^[a-f0-9]{64}$/.test(value.consumedCallback))) {
    throw new Error('Saved account profiles are unreadable.');
  }
  return value;
}

// The selected storage root is immutable in a JS runtime. A switch writes the
// next selection, then reloads so hydrated stores and their producers cannot
// read or write under the new account's identity.
let selection: AccountSelection | null = null;
let initialization: Promise<void> | null = null;
let staged = false;
let switching = false;

export function initializeLocalAccountSlots(): Promise<void> {
  if (selection) return Promise.resolve();
  return initialization ??= (async () => {
    selection = Platform.OS === 'web' ? ORIGINAL : decodeSelection(await SecureStore.getItemAsync(SELECTION_KEY));
  })().catch(error => {
    initialization = null;
    throw error;
  });
}

function currentSelection(): AccountSelection {
  if (!selection && Platform.OS !== 'web') throw new Error('Local account profiles have not loaded.');
  return selection ?? ORIGINAL;
}

export function getLocalAccountSlots() {
  const current = currentSelection();
  return { active: current.active, slots: [...current.slots] };
}

export function isLocalAccountSwitchStaged() { return staged; }
export function isLocalAccountSwitchFenced() { return switching || staged; }
export function beginLocalAccountSwitch() {
  if (switching || staged) throw new Error('An account change is already in progress.');
  switching = true;
  return () => { switching = false; };
}

function prefix(slot: string) {
  return slot === ORIGINAL_ACCOUNT_SLOT ? '' : `${SLOT_KEY_PREFIX}${slot}.`;
}

export function localAccountKey(key: string, slot = currentSelection().active) {
  return prefix(slot) + key;
}

export function localAccountMediaRoot(root: string) {
  const { active } = currentSelection();
  return root && active !== ORIGINAL_ACCOUNT_SLOT ? `${root}strideos-account-slots/${active}/` : root;
}

function persistedKey(key: string) {
  // Appearance follows the phone. Personal preferences and records are scoped.
  return key === 'theme-store' ? key : localAccountKey(key);
}

export const accountAsyncStorage = {
  async getItem(key: string) {
    await initializeLocalAccountSlots();
    return AsyncStorage.getItem(persistedKey(key));
  },
  async setItem(key: string, value: string) {
    await initializeLocalAccountSlots();
    await AsyncStorage.setItem(persistedKey(key), value);
  },
  async removeItem(key: string) {
    await initializeLocalAccountSlots();
    await AsyncStorage.removeItem(persistedKey(key));
  },
  async getAllKeys() {
    await initializeLocalAccountSlots();
    const slotPrefix = prefix(currentSelection().active);
    const keys = await AsyncStorage.getAllKeys();
    return slotPrefix
      ? keys.filter(key => key.startsWith(slotPrefix)).map(key => key.slice(slotPrefix.length))
      : keys.filter(key => !key.startsWith(SLOT_KEY_PREFIX));
  },
};

export async function findOtherLocalAccountSlot(ownerKey: string, userId: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  await initializeLocalAccountSlots();
  const { active, slots } = currentSelection();
  for (const slot of slots) {
    if (slot === active) continue;
    const raw = await SecureStore.getItemAsync(localAccountKey(ownerKey, slot));
    if (raw !== null && JSON.parse(raw)?.ownerUserId === userId) return slot;
  }
  return null;
}

export function switchedAccountCallbackFingerprint() { return currentSelection().consumedCallback; }

export async function stageLocalAccountSlot(
  slot: string,
  prepare: (target: string) => Promise<void>,
  currentAttempt: () => boolean,
  consumedCallback?: string,
): Promise<void> {
  if (Platform.OS === 'web') throw new Error('This feature is available in the mobile app.');
  await initializeLocalAccountSlots();
  const current = currentSelection();
  if (staged) return;
  if (slot === current.active) throw new Error('This account profile is already open.');
  if (slot !== ORIGINAL_ACCOUNT_SLOT && !SLOT_ID.test(slot)) throw new Error('This account profile is unavailable.');
  const stored = decodeSelection(await SecureStore.getItemAsync(SELECTION_KEY));
  if (stored.active !== current.active || stored.slots.join(',') !== current.slots.join(',')) {
    staged = true;
    throw new Error('Close and reopen StrideOS to finish opening your account.');
  }
  const next: AccountSelection = {
    version: 1, active: slot, slots: current.slots.includes(slot) ? current.slots : [...current.slots, slot],
    ...(consumedCallback ? { consumedCallback } : {}),
  };
  if (!currentAttempt()) throw new Error('This sign-in was cancelled.');
  await prepare(slot);
  if (!currentAttempt()) throw new Error('This sign-in was cancelled.');
  // If native I/O fails after committing, preserve the original runtime's fence.
  staged = true;
  const raw = JSON.stringify(next);
  await SecureStore.setItemAsync(SELECTION_KEY, raw);
  if (await SecureStore.getItemAsync(SELECTION_KEY) !== raw) throw new Error('The account change could not be confirmed.');
}
