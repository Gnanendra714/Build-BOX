-- Bill Box — Idempotent Row Level Security, Grants & Private Storage Policies
-- Enforces strict per-user isolation on every table and storage bucket.

-- ---------------------------------------------------------------------------
-- 1. Enable RLS on all application tables
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.products enable row level security;
alter table public.receipts enable row level security;
alter table public.warranties enable row level security;
alter table public.emis enable row level security;
alter table public.emi_payments enable row level security;
alter table public.credit_cards enable row level security;
alter table public.card_payments enable row level security;
alter table public.payment_history enable row level security;
alter table public.notification_states enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;

-- ---------------------------------------------------------------------------
-- 2. Profiles policies (auth.uid() = id)
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_select_own'
  ) then
    create policy profiles_select_own on public.profiles
      for select to authenticated using (auth.uid() = id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_insert_own'
  ) then
    create policy profiles_insert_own on public.profiles
      for insert to authenticated with check (auth.uid() = id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles' and policyname = 'profiles_update_own'
  ) then
    create policy profiles_update_own on public.profiles
      for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Owner-scoped policies on all user_id tables
-- ---------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'notification_preferences',
    'products',
    'receipts',
    'warranties',
    'emis',
    'emi_payments',
    'credit_cards',
    'card_payments',
    'payment_history',
    'notification_states',
    'notifications',
    'push_subscriptions'
  ] loop
    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = tbl and policyname = tbl || '_select_own'
    ) then
      execute format(
        'create policy %I on public.%I for select to authenticated using (auth.uid() = user_id)',
        tbl || '_select_own',
        tbl
      );
    end if;

    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = tbl and policyname = tbl || '_insert_own'
    ) then
      execute format(
        'create policy %I on public.%I for insert to authenticated with check (auth.uid() = user_id)',
        tbl || '_insert_own',
        tbl
      );
    end if;

    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = tbl and policyname = tbl || '_update_own'
    ) then
      execute format(
        'create policy %I on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
        tbl || '_update_own',
        tbl
      );
    end if;

    if not exists (
      select 1 from pg_policies where schemaname = 'public' and tablename = tbl and policyname = tbl || '_delete_own'
    ) then
      execute format(
        'create policy %I on public.%I for delete to authenticated using (auth.uid() = user_id)',
        tbl || '_delete_own',
        tbl
      );
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 4. Least-privilege grants (anon has NO access to user data)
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
-- 5. Private Storage Buckets: receipts (25 MB) & avatars (5 MB)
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

-- Owner-scoped storage policies: objects MUST live inside {auth.uid()}/...
do $$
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
end $$;

-- ---------------------------------------------------------------------------
-- 6. Scheduled Reminder Template (uncomment manually in Supabase SQL Editor
--    after deploying dispatch-reminders and setting CRON_SECRET)
-- ---------------------------------------------------------------------------
-- create extension if not exists pg_cron;
-- create extension if not exists pg_net;
--
-- select cron.schedule(
--   'billbox-dispatch-reminders-daily',
--   '30 2 * * *', -- 08:00 AM IST (02:30 UTC)
--   $$
--   select net.http_post(
--     url := 'https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/dispatch-reminders',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', '<YOUR_CRON_SECRET>'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
