-- Bill Box — Read-Only RLS, Policy Audit & Privilege Verification
-- Confirms every table has RLS enabled, lists exact policies (including any legacy billbox_owner_access),
-- and verifies anon has zero grants while authenticated has least-privilege grants.

-- 1. RLS enabled & policy count per table (expect 13 rows, all rls_enabled = true)
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  count(p.policyname) as policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname
where n.nspname = 'public'
  and c.relkind = 'r'
  and c.relname in (
    'profiles',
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
  )
group by c.relname, c.relrowsecurity
order by c.relname;

-- 2. Full policy definitions for public.profiles (inspect billbox_owner_access if present)
select tablename, policyname, permissive, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename = 'profiles'
order by policyname;

-- 3. Flag any permissive policy across all 13 tables that might expose data broadly
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and permissive = 'PERMISSIVE'
  and (
    'anon' = any(roles)
    or 'public' = any(roles)
    or lower(regexp_replace(coalesce(qual, ''), '\s+', '', 'g')) in ('true', '(true)')
    or lower(regexp_replace(coalesce(with_check, ''), '\s+', '', 'g')) in ('true', '(true)')
  )
order by tablename, policyname;

-- 4. Anon grants (expect 0 rows)
select grantee, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee = 'anon'
order by table_name, privilege_type;

-- 5. Authenticated grants summary (expect DELETE absent on profiles)
select grantee, table_name, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee = 'authenticated'
  and table_name in (
    'profiles',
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
  )
group by grantee, table_name
order by table_name;
