-- Міграція 2: Термін дії ключів (TTL), захист expires_at та заборона самостійного створення/видалення ключів клієнтом

alter table public.alarm_vaults
  add column if not exists expires_at timestamptz null;

create index if not exists idx_alarm_vaults_expires_at
  on public.alarm_vaults (expires_at)
  where expires_at is not null;

create or replace function public.prevent_vault_expiry_tamper()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and new.expires_at is distinct from old.expires_at then
    raise exception 'expires_at cannot be modified by client';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_alarm_vaults_protect_expiry on public.alarm_vaults;
create trigger trg_alarm_vaults_protect_expiry
before update on public.alarm_vaults
for each row execute function public.prevent_vault_expiry_tamper();

drop policy if exists vault_insert_by_key on public.alarm_vaults;
drop policy if exists vault_delete_by_key on public.alarm_vaults;
revoke insert, delete on public.alarm_vaults from anon, authenticated;
grant select, update on public.alarm_vaults to anon, authenticated;

drop policy if exists vault_select_by_key on public.alarm_vaults;
create policy vault_select_by_key on public.alarm_vaults
  for select to anon, authenticated
  using (
    key_hash = (select public.current_alarm_key_hash())
    and (expires_at is null or expires_at > now())
  );

drop policy if exists vault_update_by_key on public.alarm_vaults;
create policy vault_update_by_key on public.alarm_vaults
  for update to anon, authenticated
  using (
    key_hash = (select public.current_alarm_key_hash())
    and (expires_at is null or expires_at > now())
  )
  with check (
    key_hash = (select public.current_alarm_key_hash())
    and (expires_at is null or expires_at > now())
  );

drop policy if exists push_events_select_by_vault on public.push_events;
create policy push_events_select_by_vault on public.push_events
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.alarm_vaults v
      where v.id = push_events.vault_id
        and v.key_hash = (select public.current_alarm_key_hash())
        and (v.expires_at is null or v.expires_at > now())
    )
  );

drop policy if exists push_events_insert_by_vault on public.push_events;
create policy push_events_insert_by_vault on public.push_events
  for insert to anon, authenticated
  with check (
    exists (
      select 1 from public.alarm_vaults v
      where v.id = push_events.vault_id
        and v.key_hash = (select public.current_alarm_key_hash())
        and (v.expires_at is null or v.expires_at > now())
    )
  );
