-- Міграція 1: Таблиці хмарного сейфа будильників і журналу пуш-подій із Row-Level Security (RLS)

create table if not exists public.alarm_vaults (
  id uuid primary key default gen_random_uuid(),
  key_hash text not null unique check (key_hash ~ '^[a-f0-9]{64}$'),
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.push_events (
  id bigint generated always as identity primary key,
  vault_id uuid not null references public.alarm_vaults(id) on delete cascade,
  event_type text not null check (
    event_type in ('ring', 'postponed_silent', 'alert_lifted', 'test_loud', 'test_silent')
  ),
  alarm_time text not null,
  postponed_to text null,
  sound_enabled boolean not null,
  reason text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_push_events_vault_created
  on public.push_events (vault_id, created_at desc);

create or replace function public.touch_alarm_vault_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_alarm_vaults_updated_at on public.alarm_vaults;
create trigger trg_alarm_vaults_updated_at
before update on public.alarm_vaults
for each row execute function public.touch_alarm_vault_updated_at();

create or replace function public.current_alarm_key_hash()
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select nullif(
    trim(coalesce(current_setting('request.headers', true)::jsonb ->> 'x-client-info', '')),
    ''
  );
$$;

alter table public.alarm_vaults enable row level security;
alter table public.push_events enable row level security;

grant usage on schema public to anon, authenticated;
grant select, update on public.alarm_vaults to anon, authenticated;
grant select, insert on public.push_events to anon, authenticated;
grant usage, select on sequence public.push_events_id_seq to anon, authenticated;
