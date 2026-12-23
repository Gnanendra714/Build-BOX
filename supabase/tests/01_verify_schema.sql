-- Bill Box — Read-Only Schema, Indexes, Foreign Keys & Triggers Verification
-- Run this in Supabase SQL Editor. Safe to run repeatedly: performs NO writes or mutations.

-- 1. All 13 application tables exist
select table_name
from information_schema.tables
where table_schema = 'public'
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
order by table_name;

-- 2. Critical columns & defaults (including notification_preferences and push_subscriptions)
select table_name, column_name, data_type, column_default, is_nullable
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name = 'profiles' and column_name in ('currency', 'locale', 'timezone', 'date_format'))
    or (table_name = 'notification_preferences' and column_name in (
      'warranty_reminders_enabled',
      'emi_reminders_enabled',
      'card_reminders_enabled',
      'email_reminders_enabled',
      'push_reminders_enabled',
      'reminder_intervals',
      'timezone'
    ))
    or (table_name = 'products' and column_name in (
      'product_name', 'purchase_price', 'seller', 'name', 'price', 'shop_name',
      'model', 'warranty_start_date', 'warranty_expiry_date', 'receipt_storage_path',
      'receipt_file_name', 'receipt_mime_type', 'receipt_size_bytes', 'receipt_local_id'
    ))
    or (table_name = 'emis' and column_name in ('total_instalments', 'total_installments'))
    or (table_name = 'receipts' and column_name in ('id', 'product_id', 'storage_path', 'mime_type', 'size_bytes'))
    or (table_name = 'credit_cards' and column_name in ('card_network', 'statement_day', 'last_four', 'due_day'))
    or (table_name = 'notifications' and column_name in ('email_attempts', 'push_attempts', 'last_error', 'delivery_status', 'email_status', 'push_status'))
    or (table_name = 'push_subscriptions' and column_name in ('user_id', 'endpoint', 'p256dh', 'auth'))
  )
order by table_name, column_name;

-- 3. UUID primary/foreign-key columns used by application CRUD.
-- Expect UUIDs for product/warranty/EMI/card/payment keys; notification event
-- IDs and notification_states IDs intentionally remain text.
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and (
    (table_name in ('products', 'warranties', 'emis', 'credit_cards', 'emi_payments', 'card_payments', 'payment_history', 'receipts')
      and column_name in ('id', 'product_id', 'emi_id', 'card_id', 'source_id'))
    or (table_name = 'notifications' and column_name = 'target_id')
  )
order by table_name, column_name;

-- 4. Deduplication & uniqueness constraints
select conname, conrelid::regclass as table_name, contype
from pg_constraint
where conname in ('uq_emi_instalment', 'uq_card_cycle')
   or (conrelid = 'public.warranties'::regclass and contype = 'u')
   or (conrelid = 'public.push_subscriptions'::regclass and contype = 'u')
order by table_name, conname;

-- 5. Foreign keys on user tables
select
  tc.table_name,
  kcu.column_name,
  ccu.table_schema as ref_schema,
  ccu.table_name as ref_table,
  ccu.column_name as ref_column
from information_schema.table_constraints tc
join information_schema.key_column_usage kcu
  on tc.constraint_name = kcu.constraint_name and tc.table_schema = kcu.table_schema
join information_schema.constraint_column_usage ccu
  on ccu.constraint_name = tc.constraint_name
where tc.table_schema = 'public'
  and tc.constraint_type = 'FOREIGN KEY'
order by tc.table_name, kcu.column_name;

-- 6. Indexes across all 13 tables
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in (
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
order by tablename, indexname;

-- 7. updated_at and auth signup triggers
select
  c.relname as table_name,
  t.tgname as trigger_name,
  p.proname as function_name
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
join pg_proc p on p.oid = t.tgfoid
where not t.tgisinternal
  and (
    (n.nspname = 'public' and t.tgname like 'trg_%_updated_at')
    or (n.nspname = 'auth' and c.relname = 'users' and t.tgname = 'on_auth_user_created_billbox')
  )
order by n.nspname, c.relname, t.tgname;
