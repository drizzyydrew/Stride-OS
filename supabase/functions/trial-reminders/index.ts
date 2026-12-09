import { timingSafeEqual } from 'node:crypto';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.48.0';
import { REVENUECAT_PROJECT_ID, REVENUECAT_PRO_ID } from '../_shared/revenueCatAccess.ts';

const DAY = 86_400_000;
const products = new Set(['strideos_pro_monthly', 'strideos_pro_annual']);
const accountId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const transactionId = /^[A-Za-z0-9_-]{1,128}$/;
const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } });
const table = () => supabase.from('stride_pro_trial_reminders');

function authorized(header: string | null, variable: string) {
  const secret = Deno.env.get(variable);
  const encoder = new TextEncoder();
  const actual = encoder.encode(header ?? '');
  const expected = encoder.encode(`Bearer ${secret ?? ''}`);
  return !!secret && secret.length >= 32 && actual.length === expected.length && timingSafeEqual(actual, expected);
}

type Job = {
  transaction_id: string;
  user_id: string;
  starts_at: number;
  expires_at: number;
  due_at: number;
};

function verifiedStart(value: unknown): Job | null {
  if (!value || typeof value !== 'object') return null;
  const event = value as Record<string, unknown>;
  const { transaction_id: transaction, app_user_id: user, purchased_at_ms: start, expiration_at_ms: expiry } = event;
  if (event.type !== 'INITIAL_PURCHASE' || event.period_type !== 'TRIAL' || event.environment !== 'PRODUCTION'
    || event.store !== 'APP_STORE' || event.is_family_share === true || !event.app_id || event.app_id !== Deno.env.get('STRIDEOS_REVENUECAT_APP_ID')
    || !products.has(String(event.product_id)) || !Array.isArray(event.entitlement_ids) || !event.entitlement_ids.includes('pro')
    || typeof transaction !== 'string' || !transactionId.test(transaction) || typeof user !== 'string' || !accountId.test(user)
    || typeof start !== 'number' || !Number.isSafeInteger(start) || start <= 0 || start > Date.now() + 60_000
    || typeof expiry !== 'number' || !Number.isSafeInteger(expiry) || expiry - start < 6 * DAY || expiry - start > 366 * DAY
    || Date.now() >= start + 5.5 * DAY) return null;
  return { transaction_id: transaction, user_id: user, starts_at: start, expires_at: expiry, due_at: start + 5 * DAY };
}

async function stillRenewing(job: Job, key: string) {
  const response = await fetch(
    `https://api.revenuecat.com/v2/projects/${REVENUECAT_PROJECT_ID}/customers/${encodeURIComponent(job.user_id)}/subscriptions?environment=production&limit=100`,
    { headers: { Authorization: `Bearer ${key}` }, redirect: 'error', signal: AbortSignal.timeout(8_000) },
  );
  if (response.status === 404) return false;
  if (!response.ok) throw new Error('Subscription status unavailable');
  const body = await response.json();
  if (!Array.isArray(body?.items) || body.next_page !== null) throw new Error('Incomplete subscription status');
  return body.items.some((item: Record<string, unknown>) => item.environment === 'production' && item.store === 'app_store'
    && item.customer_id === job.user_id && String(item.store_subscription_identifier) === job.transaction_id
    && item.current_period_starts_at === job.starts_at && item.current_period_ends_at === job.expires_at
    && item.status === 'trialing' && item.auto_renewal_status === 'will_renew' && item.gives_access === true
    && Array.isArray((item.entitlements as { items?: unknown[] } | null)?.items)
    && (item.entitlements as { items: { id?: string; state?: string }[] }).items.some(entitlement =>
      entitlement.id === REVENUECAT_PRO_ID && entitlement.state === 'active'));
}

async function handleJob(job: Job, revenueCatKey: string, mailKey: string, from: string): Promise<'sent' | 'skipped'> {
  const { data, error } = await supabase.auth.admin.getUserById(job.user_id);
  if (error && error.status !== 404) throw new Error('Account status unavailable');
  const user = data?.user;
  if (!user?.email || !user.email_confirmed_at || user.is_anonymous) return 'skipped';
  const bannedUntil = (user as { banned_until?: string }).banned_until;
  if (bannedUntil && Date.parse(bannedUntil) > Date.now()) return 'skipped';
  if (!(await stillRenewing(job, revenueCatKey))) return 'skipped';
  if (Date.now() >= job.expires_at - DAY || Date.now() >= job.due_at + DAY / 2) return 'skipped';
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8_000),
    headers: { Authorization: `Bearer ${mailKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `strideos-trial/${job.transaction_id}` },
    body: JSON.stringify({ from, to: [user.email], subject: 'Your StrideOS Pro trial is ending soon',
      text: 'Your StrideOS Pro trial is set to renew soon. To avoid renewal, cancel in Apple Subscriptions at least 24 hours before your trial ends. You can check the exact renewal date and manage your trial at https://apps.apple.com/account/subscriptions.' }),
  });
  if (!response.ok) throw new Error('Email delivery is unavailable');
  return 'sent';
}

Deno.serve(async request => {
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  const worker = new URL(request.url).pathname.endsWith('/deliver');
  if (!authorized(request.headers.get('Authorization'), worker ? 'STRIDEOS_TRIAL_CRON_TOKEN' : 'STRIDEOS_TRIAL_WEBHOOK_TOKEN')) {
    return new Response(null, { status: 401 });
  }
  try {
    if (!worker) {
      const payload = await request.json().catch(() => null);
      const job = verifiedStart(payload?.event);
      if (!job) return new Response(null, { status: 204 });
      const { error } = await table().upsert(job, { onConflict: 'transaction_id', ignoreDuplicates: true });
      if (error) throw new Error('Trial queue unavailable');
      return new Response(null, { status: 204 });
    }
    const rcKey = Deno.env.get('STRIDEOS_TRIAL_REVENUECAT_READ_KEY');
    const mailKey = Deno.env.get('STRIDEOS_TRIAL_RESEND_KEY');
    const from = Deno.env.get('STRIDEOS_TRIAL_EMAIL_FROM');
    if (Deno.env.get('STRIDEOS_TRIAL_EMAIL_ENABLED') !== 'true' || !rcKey?.startsWith('sk_') || !mailKey || !from) {
      return new Response(null, { status: 503 });
    }
    const now = Date.now();
    const { data: jobs, error } = await table().select('transaction_id,user_id,starts_at,expires_at,due_at')
      .is('outcome', null).lte('due_at', now).gt('due_at', now - DAY / 2).gt('expires_at', now + DAY)
      .order('due_at', { ascending: true }).limit(5);
    if (error) throw new Error('Trial queue unavailable');
    let processed = 0, failed = 0;
    for (const job of (jobs ?? []) as Job[]) {
      try {
        const outcome = await handleJob(job, rcKey, mailKey, from);
        const result = await table().update({ outcome, updated_at: new Date().toISOString() })
          .eq('transaction_id', job.transaction_id).is('outcome', null);
        if (result.error) throw new Error('Trial outcome unavailable');
        processed++;
      } catch { failed++; }
    }
    return Response.json({ processed, failed }, { status: failed ? 503 : 200 });
  } catch {
    return Response.json({ error: 'Trial reminders unavailable' }, { status: 503 });
  }
});
