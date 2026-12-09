create table public.stride_pro_trial_reminders (
  transaction_id text primary key check (length(transaction_id) between 1 and 128),
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_at bigint not null check (starts_at > 0),
  expires_at bigint not null,
  due_at bigint not null check (due_at = starts_at + 432000000),
  outcome text check (outcome in ('sent', 'skipped')),
  updated_at timestamptz not null default now(),
  check (expires_at - starts_at between 518400000 and 31622400000)
);

alter table public.stride_pro_trial_reminders enable row level security;
revoke all on public.stride_pro_trial_reminders from public, anon, authenticated;
grant select, insert, update on public.stride_pro_trial_reminders to service_role;

create index stride_pro_trial_reminders_due
  on public.stride_pro_trial_reminders (due_at) where outcome is null;
create index stride_pro_trial_reminders_owner
  on public.stride_pro_trial_reminders (user_id);

-- Delivery retries expire after half a day. Keep the ledger long enough to
-- cover all webhook retries, then purge identifiers without storing addresses.
select cron.schedule(
  'strideos-pro-trial-reminder-retention',
  '23 4 * * *',
  $job$delete from public.stride_pro_trial_reminders where updated_at < now() - interval '14 days'$job$
);
