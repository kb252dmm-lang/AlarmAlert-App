-- Міграція 3 (ЛР №5): Нормалізовані таблиці під Supabase Auth (auth.users) + спільний каталог регіонів + суворий RLS

-- 1. Спільний довідник регіонів (доступний на читання всім авторизованим користувачам)
create table if not exists public.alert_regions (
  id text primary key,
  name_ua text not null,
  name_en text not null,
  oblast_name_ua text not null,
  short_subtitle text not null,
  lat double precision not null,
  lon double precision not null,
  updated_at timestamptz not null default now()
);

-- 2. Приватні будильники користувача (кожен запис належить auth.users.id)
create table if not exists public.alarms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  time text not null check (time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  label text not null default '',
  location_label text not null default 'Житомирська обл. · Житомирський р-н',
  oblast_name_ua text not null default 'Житомирська область',
  lat double precision null,
  lon double precision null,
  enabled boolean not null default true,
  conditions text[] not null default array['alert']::text[],
  days text not null default 'Пн–Пт',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_alarms_user_created
  on public.alarms (user_id, created_at desc);

-- 3. Приватні налаштування користувача (1 рядок на користувача)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  region_id text null references public.alert_regions(id) on delete set null,
  selected_location jsonb not null default '{"displayName":"Житомирський район, Житомирська область","oblast":"Житомирська область","oblastShort":"Житомирська обл.","raion":"Житомирський р-н","lat":50.2547,"lon":28.6587}'::jsonb,
  alerts_enabled boolean not null default true,
  weather_enabled boolean not null default true,
  vibration_enabled boolean not null default true,
  melody text not null default 'Тихий схід',
  theme_label text not null default 'Світла',
  grid_density text not null default '3x3' check (grid_density in ('2x2', '3x3')),
  language text not null default 'uk' check (language in ('uk', 'en')),
  transport_profile text not null default 'foot-walking' check (transport_profile in ('foot-walking', 'driving-car', 'cycling-regular')),
  active_days text[] not null default array['Пн','Вт','Ср','Пт']::text[],
  active_conditions text[] not null default array['alert','rain']::text[],
  updated_at timestamptz not null default now()
);

-- 4. Приватна історія чату ШІ-помічника
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sender text not null check (sender in ('user', 'bot')),
  text text not null,
  timestamp_label text not null,
  provider_badge text null,
  smart_alarm_chip jsonb null,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_user_created
  on public.chat_messages (user_id, created_at asc);

-- Спільна функція оновлення updated_at (SECURITY INVOKER, порожній search_path)
create or replace function public.set_row_updated_at()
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

drop trigger if exists trg_alarms_updated_at on public.alarms;
create trigger trg_alarms_updated_at
before update on public.alarms
for each row execute function public.set_row_updated_at();

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
before update on public.user_settings
for each row execute function public.set_row_updated_at();

drop trigger if exists trg_alert_regions_updated_at on public.alert_regions;
create trigger trg_alert_regions_updated_at
before update on public.alert_regions
for each row execute function public.set_row_updated_at();

-- Увімкнення Row-Level Security (RLS)
alter table public.alert_regions enable row level security;
alter table public.alarms enable row level security;
alter table public.user_settings enable row level security;
alter table public.chat_messages enable row level security;

-- Мінімально необхідні права для ролі authenticated (anon не має доступу до приватних таблиць)
revoke all on public.alert_regions from anon, authenticated;
revoke all on public.alarms from anon, authenticated;
revoke all on public.user_settings from anon, authenticated;
revoke all on public.chat_messages from anon, authenticated;

grant select on public.alert_regions to authenticated;
grant select, insert, update, delete on public.alarms to authenticated;
grant select, insert, update, delete on public.user_settings to authenticated;
grant select, insert, delete on public.chat_messages to authenticated;

-- RLS політики: alert_regions (спільне читання для авторизованих)
drop policy if exists alert_regions_select_auth on public.alert_regions;
create policy alert_regions_select_auth on public.alert_regions
  for select to authenticated
  using (true);

-- RLS політики: alarms (лише власні записи auth.uid() = user_id)
drop policy if exists alarms_select_own on public.alarms;
create policy alarms_select_own on public.alarms
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists alarms_insert_own on public.alarms;
create policy alarms_insert_own on public.alarms
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists alarms_update_own on public.alarms;
create policy alarms_update_own on public.alarms
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists alarms_delete_own on public.alarms;
create policy alarms_delete_own on public.alarms
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- RLS політики: user_settings (лише власний рядок auth.uid() = user_id)
drop policy if exists user_settings_select_own on public.user_settings;
create policy user_settings_select_own on public.user_settings
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists user_settings_insert_own on public.user_settings;
create policy user_settings_insert_own on public.user_settings
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists user_settings_update_own on public.user_settings;
create policy user_settings_update_own on public.user_settings
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists user_settings_delete_own on public.user_settings;
create policy user_settings_delete_own on public.user_settings
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- RLS політики: chat_messages (лише власна історія auth.uid() = user_id)
drop policy if exists chat_messages_select_own on public.chat_messages;
create policy chat_messages_select_own on public.chat_messages
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists chat_messages_insert_own on public.chat_messages;
create policy chat_messages_insert_own on public.chat_messages
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists chat_messages_delete_own on public.chat_messages;
create policy chat_messages_delete_own on public.chat_messages
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Навчальне наповнення спільного каталогу регіонів
insert into public.alert_regions (id, name_ua, name_en, oblast_name_ua, short_subtitle, lat, lon)
values
  ('zhytomyr', 'Житомирський р-н', 'Zhytomyr District', 'Житомирська область', 'Житомирська обл. · Житомирський р-н', 50.2547, 28.6587),
  ('kyiv', 'Київський р-н', 'Kyiv Region', 'Київська область', 'Київська обл. · Бучанський р-н', 50.4501, 30.5234),
  ('lviv', 'Львівська ТГ', 'Lviv Community', 'Львівська область', 'Львівська обл. · Львівський р-н', 49.8397, 24.0297),
  ('odesa', 'Одеський р-н', 'Odesa District', 'Одеська область', 'Одеська обл. · Одеський р-н', 46.4825, 30.7233),
  ('kharkiv', 'Харківський р-н', 'Kharkiv District', 'Харківська область', 'Харківська обл. · Харківський р-н', 49.9935, 36.2304),
  ('dnipro', 'Дніпровський р-н', 'Dnipro District', 'Дніпропетровська область', 'Дніпропетровська обл. · Дніпровський р-н', 48.4647, 35.0462)
on conflict (id) do nothing;
