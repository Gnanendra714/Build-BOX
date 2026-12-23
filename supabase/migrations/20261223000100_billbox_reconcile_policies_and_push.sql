-- Bill Box — Safe, Idempotent Policy Reconciliation & Push Subscriptions Migration
-- Run this in Supabase Dashboard → SQL Editor AFTER migrations 000100, 000200, and 000300
-- (or safely on any pre-existing Bill Box database).
--
-- Safety guarantees:
--   * Never drops tables, columns, or existing user data.
--   * Never weakens RLS policies.
--   * Only replaces public.profiles.billbox_owner_access if it is overly permissive
--     (e.g., grants access to public/anon, allows unconditional access, or lacks strict auth.uid() = id).
--   * Provisions public.push_subscriptions and private receipts/avatars buckets if missing.
--   * Reloads PostgREST schema cache at the end.

-- ---------------------------------------------------------------------------
-- 1. Inspect & safely reconcile public.profiles.billbox_owner_access
-- ---------------------------------------------------------------------------
do $$
declare
  pol record;
  other_pol record;
  norm_qual text;
  norm_check text;
  roles_ok boolean;
  qual_ok boolean;
  check_ok boolean;
  cmd_ok boolean;
  safe_exprs text[] := array[
    'auth.uid()=id',
    '(auth.uid()=id)',
    '((auth.uid()=id))',
    '(auth.uid())=id',
    '((auth.uid())=id)',
    '(((auth.uid())=id))',
    'id=auth.uid()',
    '(id=auth.uid())',
    '((id=auth.uid()))',
    '(selectauth.uid())=id',
    '((selectauth.uid())=id)',
    '(((selectauth.uid())=id))',
    'id=(selectauth.uid())',
    '(id=(selectauth.uid()))',
    '((id=(selectauth.uid())))'
  ];
begin
  -- Always guarantee RLS is enabled on profiles
  if to_regclass('public.profiles') is not null then
    alter table public.profiles enable row level security;
  end if;

  select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    into pol
  from pg_policies
  where schemaname = 'public'
    and tablename = 'profiles'
    and policyname = 'billbox_owner_access';

  if found then
    if pol.permissive = 'PERMISSIVE' then
      norm_qual := lower(regexp_replace(coalesce(pol.qual, ''), '\s+', '', 'g'));
      norm_check := lower(regexp_replace(coalesce(pol.with_check, ''), '\s+', '', 'g'));

      roles_ok := coalesce(array_length(pol.roles, 1), 0) > 0
                  and (pol.roles <@ array['authenticated']::name[])
                  and not ('public' = any(pol.roles))
                  and not ('anon' = any(pol.roles));

      qual_ok := norm_qual = any(safe_exprs);
      check_ok := norm_check = any(safe_exprs);

      if pol.cmd in ('SELECT', 'DELETE') then
        cmd_ok := roles_ok and qual_ok;
      elsif pol.cmd = 'INSERT' then
        cmd_ok := roles_ok and check_ok;
      elsif pol.cmd in ('UPDATE', 'ALL') then
        cmd_ok := roles_ok and qual_ok and check_ok;
      else
        cmd_ok := false;
      end if;

      if cmd_ok then
        raise notice 'billbox_owner_access on public.profiles is already strictly owner-scoped (cmd=%, roles=%). Preserving it.', pol.cmd, pol.roles;
      else
        raise notice 'billbox_owner_access on public.profiles was overly broad or incomplete (cmd=%, roles=%, qual=%, with_check=%). Replacing with strict owner-scoped policies (no user data affected).', pol.cmd, pol.roles, pol.qual, pol.with_check;
        drop policy billbox_owner_access on public.profiles;
      end if;
    else
      raise notice 'billbox_owner_access on public.profiles is RESTRICTIVE; leaving intact.';
    end if;
  else
    raise notice 'No legacy billbox_owner_access policy found on public.profiles.';
  end if;

  -- Ensure canonical strict owner-scoped policies exist on public.profiles
  if to_regclass('public.profiles') is not null then
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_select_own'
    ) then
      create policy profiles_select_own on public.profiles
        for select to authenticated using (auth.uid() = id);
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_insert_own'
    ) then
      create policy profiles_insert_own on public.profiles
        for insert to authenticated with check (auth.uid() = id);
    end if;

    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_update_own'
    ) then
      create policy profiles_update_own on public.profiles
        for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
    end if;
  end if;

  -- Report any other unexpected permissive policies on public Bill Box tables without dropping them blindly
  for other_pol in
    select tablename, policyname, cmd, roles, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and permissive = 'PERMISSIVE'
      and tablename in (
        'profiles', 'notification_preferences', 'products', 'receipts', 'warranties',
        'emis', 'emi_payments', 'credit_cards', 'card_payments', 'payment_history',
        'notification_states', 'notifications', 'push_subscriptions'
      )
      and (
        'anon' = any(roles)
        or 'public' = any(roles)
        or lower(regexp_replace(coalesce(qual, ''), '\s+', '', 'g')) in ('true', '(true)')
        or lower(regexp_replace(coalesce(with_check, ''), '\s+', '', 'g')) in ('true', '(true)')
      )
  loop
    raise warning 'REVIEW REQUIRED: Permissive policy %.% (cmd=%, roles=%, qual=%, with_check=%) allows broad access.',
      other_pol.tablename, other_pol.policyname, other_pol.cmd, other_pol.roles, other_pol.qual, other_pol.with_check;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Ensure notification_preferences additive columns & defaults exist
-- ---------------------------------------------------------------------------
alter table if exists public.notification_preferences
  add column if not exists warranty_reminders_enabled boolean not null default true,
  add column if not exists emi_reminders_enabled boolean not null default true,
  add column if not exists card_reminders_enabled boolean not null default true,
  add column if not exists email_reminders_enabled boolean not null default false,
  add column if not exists push_reminders_enabled boolean not null default false,
  add column if not exists reminder_intervals integer[] not null default array[30, 7, 3, 1, 0],
  add column if not exists timezone text not null default 'Asia/Kolkata';

-- Backfill any profile missing a notification_preferences row (never overwrites existing preferences)
insert into public.notification_preferences (
  user_id,
  warranty_reminders_enabled,
  emi_reminders_enabled,
  card_reminders_enabled,
  email_reminders_enabled,
  push_reminders_enabled,
  reminder_intervals,
  timezone
)
select
  pr.id,
  true,
  true,
  true,
  false,
  false,
  array[30, 7, 3, 1, 0],
  coalesce(nullif(pr.timezone, ''), 'Asia/Kolkata')
from public.profiles pr
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Ensure public.push_subscriptions exists (observed missing on live DB)
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) > 0 and endpoint ~ '^https://'),
  p256dh text not null check (char_length(p256dh) > 0),
  auth text not null check (char_length(auth) > 0),
  user_agent text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_push_subscriptions_user on public.push_subscriptions (user_id);

do $$
begin
  if not exists (
    select 1 from pg_trigger where tgname = 'trg_push_subscriptions_updated_at'
  ) and exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'set_updated_at'
  ) then
    create trigger trg_push_subscriptions_updated_at
      before update on public.push_subscriptions
      for each row execute function public.set_updated_at();
  end if;
end $$;

alter table public.push_subscriptions enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_select_own'
  ) then
    create policy push_subscriptions_select_own on public.push_subscriptions
      for select to authenticated using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_insert_own'
  ) then
    create policy push_subscriptions_insert_own on public.push_subscriptions
      for insert to authenticated with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_update_own'
  ) then
    create policy push_subscriptions_update_own on public.push_subscriptions
      for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'push_subscriptions' and policyname = 'push_subscriptions_delete_own'
  ) then
    create policy push_subscriptions_delete_own on public.push_subscriptions
      for delete to authenticated using (auth.uid() = user_id);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Re-confirm least-privilege grants & RLS on all 13 tables
-- ---------------------------------------------------------------------------
revoke all on public.profiles,
  public.notification_preferences,
  public.products,
  public.receipts,
  public.warranties,
  public.emis,
  public.emi_payments,
  public.credit_cards,
  public.card_payments,
  public.payment_history,
  public.notification_states,
  public.notifications,
  public.push_subscriptions
from anon;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on
  public.notification_preferences,
  public.products,
  public.receipts,
  public.warranties,
  public.emis,
  public.emi_payments,
  public.credit_cards,
  public.card_payments,
  public.payment_history,
  public.notification_states,
  public.notifications,
  public.push_subscriptions
to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Ensure private receipts & avatars Storage buckets and owner policies
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'receipts',
  'receipts',
  false,
  26214400,
  array['image/jpeg', 'image/png', 'application/pdf']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

do $$
declare
  st_pol record;
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_select_own'
  ) then
    create policy receipts_select_own on storage.objects
      for select to authenticated
      using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_insert_own'
  ) then
    create policy receipts_insert_own on storage.objects
      for insert to authenticated
      with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_update_own'
  ) then
    create policy receipts_update_own on storage.objects
      for update to authenticated
      using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'receipts_delete_own'
  ) then
    create policy receipts_delete_own on storage.objects
      for delete to authenticated
      using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_select_own'
  ) then
    create policy avatars_select_own on storage.objects
      for select to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_insert_own'
  ) then
    create policy avatars_insert_own on storage.objects
      for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_update_own'
  ) then
    create policy avatars_update_own on storage.objects
      for update to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'avatars_delete_own'
  ) then
    create policy avatars_delete_own on storage.objects
      for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;

  -- Flag any unexpected broad storage.objects policies on receipts/avatars
  for st_pol in
    select policyname, cmd, roles, qual, with_check
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and permissive = 'PERMISSIVE'
      and (
        coalesce(qual, '') ilike '%receipts%'
        or coalesce(qual, '') ilike '%avatars%'
        or coalesce(with_check, '') ilike '%receipts%'
        or coalesce(with_check, '') ilike '%avatars%'
      )
      and (
        'anon' = any(roles)
        or 'public' = any(roles)
        or (
          coalesce(qual, '') not ilike '%storage.foldername(name)%'
          and coalesce(with_check, '') not ilike '%storage.foldername(name)%'
        )
      )
  loop
    raise warning 'REVIEW REQUIRED: Storage policy % (cmd=%, roles=%, qual=%, with_check=%) may expose private files.',
      st_pol.policyname, st_pol.cmd, st_pol.roles, st_pol.qual, st_pol.with_check;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Refresh PostgREST schema cache
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';
