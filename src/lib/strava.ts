// ─── Strava OAuth Integration ─────────────────────────────────────────────────
//
// Requires EXPO_PUBLIC_STRAVA_CLIENT_ID in .env. STRAVA_CLIENT_ID and
// STRAVA_CLIENT_SECRET must be set as Supabase Edge Function secrets.
// Token refresh is handled transparently without bundling the client secret.

import * as WebBrowser from 'expo-web-browser';
import * as SecureStore from 'expo-secure-store';
import { initializeLocalAccountSlots, localAccountKey } from './localAccountSlots';
import type { CompletedWorkoutRecord } from '../types/training';
import { getSupabaseFunctionHeaders, getSupabaseFunctionUrl } from './supabase';
import { captureOwnerLease, ownerLeaseIsCurrent, type OwnerLease } from './localDataOwner';

const CLIENT_ID     = process.env.EXPO_PUBLIC_STRAVA_CLIENT_ID;
const REDIRECT_URI  = 'strideos://strava-callback';

const STORE_ACCESS_TOKEN  = 'strava_access_token';
const STORE_REFRESH_TOKEN = 'strava_refresh_token';
const STORE_EXPIRY        = 'strava_token_expiry';
let credentialWrites: Promise<unknown> = Promise.resolve();
function serializeCredentialWrite<T>(work: () => Promise<T>): Promise<T> {
  const next = credentialWrites.then(work);
  credentialWrites = next.catch(() => undefined);
  return next;
}
export async function drainStravaCredentialWrites(): Promise<void> { await credentialWrites; }
function requireCurrent(lease: OwnerLease | null): asserts lease is OwnerLease {
  if (!ownerLeaseIsCurrent(lease, true)) throw new Error('Strava connection was cancelled because account access changed.');
}

function createOAuthState(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// ── OAuth ─────────────────────────────────────────────────────────────────────

export async function startStravaOAuth(): Promise<StravaTokens> {
  const lease = captureOwnerLease(true);
  requireCurrent(lease);
  if (!CLIENT_ID) {
    throw new Error('Missing Strava client ID. Add EXPO_PUBLIC_STRAVA_CLIENT_ID to .env.');
  }
  assertStravaTokenProxyConfigured();

  const state = createOAuthState();
  const url =
    `https://www.strava.com/oauth/mobile/authorize` +
    `?client_id=${CLIENT_ID}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&response_type=code` +
    `&approval_prompt=auto` +
    `&scope=activity%3Awrite` +
    `&state=${encodeURIComponent(state)}`;

  const result = await WebBrowser.openAuthSessionAsync(url, REDIRECT_URI);
  requireCurrent(lease);
  if (result.type !== 'success') throw new Error('Strava sign-in was cancelled.');

  const callbackUrl = new URL(result.url);
  const returnedState = callbackUrl.searchParams.get('state');
  if (returnedState !== state) {
    throw new Error('Strava sign-in returned an invalid state. Please try connecting again.');
  }

  const code = callbackUrl.searchParams.get('code');
  if (!code) throw new Error('Strava did not return an authorization code.');

  const tokens = await requestStravaTokens({
    grant_type: 'authorization_code',
    code,
  }, lease);
  await storeTokens(tokens, lease);
  requireCurrent(lease);
  return tokens;
}

type StravaTokenRequest =
  | { grant_type: 'authorization_code'; code: string }
  | { grant_type: 'refresh_token'; refresh_token: string };

export type StravaSetupStatus = {
  ok: boolean;
  clientConfigured: boolean;
  proxyConfigured: boolean;
  error?: string;
};

function assertStravaTokenProxyConfigured(): void {
  if (!getSupabaseFunctionUrl('strava-token')) {
    throw new Error('Missing Supabase configuration for Strava token exchange.');
  }
}

export function isStravaClientConfigured(): boolean {
  return Boolean(CLIENT_ID);
}

export async function checkStravaSetup(): Promise<StravaSetupStatus> {
  const clientConfigured = isStravaClientConfigured();
  const proxyEndpoint = getSupabaseFunctionUrl('strava-token');
  const proxyBaseConfigured = Boolean(proxyEndpoint);

  if (!clientConfigured) {
    return {
      ok: false,
      clientConfigured,
      proxyConfigured: proxyBaseConfigured,
      error: 'Missing EXPO_PUBLIC_STRAVA_CLIENT_ID in the app .env file.',
    };
  }

  if (!proxyBaseConfigured) {
    return {
      ok: false,
      clientConfigured,
      proxyConfigured: false,
      error: 'Missing Supabase configuration for Strava token exchange.',
    };
  }

  try {
    const headers = await getSupabaseFunctionHeaders();
    if (!proxyEndpoint || !headers) {
      return {
        ok: false,
        clientConfigured,
        proxyConfigured: false,
        error: 'Missing Supabase configuration for Strava token exchange.',
      };
    }

    const response = await fetch(proxyEndpoint, {
      method: 'GET',
      headers,
    });
    const body = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
    if (!response.ok) {
      return {
        ok: false,
        clientConfigured,
        proxyConfigured: false,
        error: body.error ?? `Strava setup check failed with HTTP ${response.status}.`,
      };
    }
    return {
      ok: Boolean(body.ok),
      clientConfigured,
      proxyConfigured: Boolean(body.ok),
      error: body.ok ? undefined : 'STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET are not set on the Supabase Edge Function.',
    };
  } catch (error) {
    return {
      ok: false,
      clientConfigured,
      proxyConfigured: false,
      error: error instanceof Error ? error.message : 'Could not reach Strava token setup check.',
    };
  }
}

async function requestStravaTokens(body: StravaTokenRequest, lease: OwnerLease): Promise<StravaTokens> {
  assertStravaTokenProxyConfigured();
  const proxyEndpoint = getSupabaseFunctionUrl('strava-token');
  const headers = await getSupabaseFunctionHeaders();
  requireCurrent(lease);
  if (!proxyEndpoint || !headers) {
    throw new Error('Missing Supabase configuration for Strava token exchange.');
  }

  const res = await fetch(proxyEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string; message?: string }).error ?? (body as { message?: string }).message ?? `Strava OAuth failed with HTTP ${res.status}.`);
  }
  const tokens = await res.json();
  requireCurrent(lease);
  return tokens;
}

// ── Token management ──────────────────────────────────────────────────────────

export type StravaTokens = {
  access_token:  string;
  refresh_token: string;
  expires_at:    number;
};

async function storeTokens(tokens: StravaTokens, lease: OwnerLease): Promise<void> {
  return serializeCredentialWrite(async () => {
    requireCurrent(lease);
    try {
      // Wait for every native write, including siblings of a rejected write,
      // before cleanup can drain this transaction and verify absence.
      const results = await Promise.allSettled([
        SecureStore.setItemAsync(localAccountKey(STORE_ACCESS_TOKEN), tokens.access_token),
        SecureStore.setItemAsync(localAccountKey(STORE_REFRESH_TOKEN), tokens.refresh_token),
        SecureStore.setItemAsync(localAccountKey(STORE_EXPIRY), String(tokens.expires_at)),
      ]);
      const failed = results.find(result => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
      requireCurrent(lease);
    } catch (error) {
      // This transaction still owns the serial queue: no newer credentials can
      // be removed by cancellation of its in-flight native writes.
      await removeTokens();
      throw error;
    }
  });
}

async function removeTokens(): Promise<void> {
  await initializeLocalAccountSlots();
  const results = await Promise.allSettled([
    SecureStore.deleteItemAsync(localAccountKey(STORE_ACCESS_TOKEN)),
    SecureStore.deleteItemAsync(localAccountKey(STORE_REFRESH_TOKEN)),
    SecureStore.deleteItemAsync(localAccountKey(STORE_EXPIRY)),
  ]);
  const failed = results.find(result => result.status === 'rejected');
  if (failed?.status === 'rejected') throw failed.reason;
}
export async function clearStravaTokens(): Promise<void> { await serializeCredentialWrite(removeTokens); }

export async function hasStoredStravaTokens(): Promise<boolean> {
  const lease = captureOwnerLease();
  if (!lease) return false;
  const [token, refresh] = await Promise.all([
    SecureStore.getItemAsync(localAccountKey(STORE_ACCESS_TOKEN)),
    SecureStore.getItemAsync(localAccountKey(STORE_REFRESH_TOKEN)),
  ]);
  return ownerLeaseIsCurrent(lease) && Boolean(token && refresh);
}

async function getValidAccessToken(lease: OwnerLease): Promise<string | null> {
  const [token, refresh, expiryStr] = await Promise.all([
    SecureStore.getItemAsync(localAccountKey(STORE_ACCESS_TOKEN)),
    SecureStore.getItemAsync(localAccountKey(STORE_REFRESH_TOKEN)),
    SecureStore.getItemAsync(localAccountKey(STORE_EXPIRY)),
  ]);
  requireCurrent(lease);

  if (!token || !refresh) return null;

  const expiry = Number(expiryStr ?? '0');
  if (Date.now() / 1000 < expiry - 300) return token;

  const tokens = await requestStravaTokens({
    grant_type: 'refresh_token',
    refresh_token: refresh,
  }, lease);
  await storeTokens(tokens, lease);
  return tokens.access_token;
}

// ── Activity upload ───────────────────────────────────────────────────────────

const WORKOUT_TYPE_TO_STRAVA: Record<string, string> = {
  easy_run:     'Run',
  long_run:     'Run',
  tempo_run:    'Run',
  interval:     'Run',
  recovery_run: 'Run',
  race:         'Run',
};

export async function uploadActivityToStrava(workout: CompletedWorkoutRecord): Promise<void> {
  const lease = captureOwnerLease(true);
  if (!lease) return;
  const token = await getValidAccessToken(lease);
  requireCurrent(lease);
  if (!token) return;

  const durationMin  = workout.actualDurationMinutes ?? workout.durationMinutes;
  const distanceMi   = workout.actualDistanceMiles ?? workout.estimatedDistanceMiles;
  if (!durationMin || durationMin <= 0 || !distanceMi || distanceMi <= 0) {
    throw new Error('Strava upload requires a workout duration and distance.');
  }
  const startDate    = new Date(workout.timestamp - durationMin * 60 * 1000);
  const sportType    = WORKOUT_TYPE_TO_STRAVA[workout.type] ?? 'Run';
  const body         = new URLSearchParams({
    name:             workout.type.replace(/_/g, ' '),
    sport_type:       sportType,
    type:             sportType,
    start_date_local: startDate.toISOString(),
    elapsed_time:     String(Math.round(durationMin * 60)),
    distance:         String(distanceMi * 1609.344),
  });

  const response = await fetch('https://www.strava.com/api/v3/activities', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });
  requireCurrent(lease);

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const message = (data as { message?: string; error?: string }).message
      ?? (data as { error?: string }).error
      ?? `Strava upload failed with HTTP ${response.status}.`;
    throw new Error(message);
  }
}
