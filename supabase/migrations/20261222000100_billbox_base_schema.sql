-- Bill Box — Idempotent Base Schema Migration
-- Safe to run on an empty database OR a database that already contains some tables.
-- Never drops tables, columns, or existing user data.
-- Regional defaults: INR (₹), en-IN, Asia/Kolkata, DD MMM YYYY.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper trigger for updated_at timestamps
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. User profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default '',
  photo_url text not null default '',
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD')),
  locale text not null default 'en-IN',
  timezone text not null default 'Asia/Kolkata',
  date_format text not null default 'DD MMM YYYY' check (date_format in ('DD MMM YYYY', 'YYYY-MM-DD', 'MM/DD/YYYY')),
  warranty_reminders_enabled boolean not null default true,
  emi_reminders_enabled boolean not null default true,
  card_reminders_enabled boolean not null default true,
  email_reminders_enabled boolean not null default false,
  push_reminders_enabled boolean not null default false,
  reminder_intervals integer[] not null default array[30, 7, 3, 1, 0],
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 2. Notification preferences (normalized preference record per user)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  warranty_reminders_enabled boolean not null default true,
  emi_reminders_enabled boolean not null default true,
  card_reminders_enabled boolean not null default true,
  email_reminders_enabled boolean not null default false,
  push_reminders_enabled boolean not null default false,
  reminder_intervals integer[] not null default array[30, 7, 3, 1, 0],
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 3. Products (Digital Receipt Vault & Warranty source of truth)
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  category text not null check (category in ('Electronics', 'Appliances', 'Furniture', 'Vehicles', 'Gadgets', 'Home & Kitchen', 'Tools', 'Other')),
  brand text not null default '' check (char_length(brand) <= 80),
  model text not null default '' check (char_length(model) <= 100),
  purchase_date date not null,
  price numeric(14, 2) not null default 0 check (price >= 0),
  shop_name text not null default '' check (char_length(shop_name) <= 120),
  warranty_duration integer not null default 0 check (warranty_duration >= 0 and warranty_duration <= 600),
  warranty_unit text not null default 'months' check (warranty_unit in ('months', 'years')),
  warranty_months integer not null default 0 check (warranty_months >= 0 and warranty_months <= 600),
  warranty_start_date date,
  warranty_expiry_date date not null,
  description text not null default '' check (char_length(description) <= 1000),
  notes text not null default '' check (char_length(notes) <= 2000),
  receipt_url text not null default '',
  receipt_storage_path text not null default '',
  receipt_file_name text not null default '',
  receipt_mime_type text not null default '',
  receipt_size_bytes bigint not null default 0 check (receipt_size_bytes >= 0 and receipt_size_bytes <= 26214400),
  receipt_local_id text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_products_user_created on public.products (user_id, created_at desc);
create index if not exists idx_products_user_warranty on public.products (user_id, warranty_expiry_date);
create index if not exists idx_products_user_category on public.products (user_id, category);

-- ---------------------------------------------------------------------------
-- 4. Receipts metadata (private Storage object references; supports multiple)
-- ---------------------------------------------------------------------------
create table if not exists public.receipts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  storage_path text not null,
  file_name text not null default '',
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'application/pdf')),
  size_bytes bigint not null default 0 check (size_bytes >= 0 and size_bytes <= 26214400),
  is_primary boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_receipts_user_product on public.receipts (user_id, product_id);

-- ---------------------------------------------------------------------------
-- 5. Warranties (1:1 per product — unique constraint prevents duplicates)
-- ---------------------------------------------------------------------------
create table if not exists public.warranties (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id text not null unique references public.products(id) on delete cascade,
  start_date date not null,
  duration integer not null default 0 check (duration >= 0 and duration <= 600),
  unit text not null default 'months' check (unit in ('months', 'years')),
  months integer not null default 0 check (months >= 0 and months <= 600),
  expiry_date date not null,
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_warranties_user_expiry on public.warranties (user_id, expiry_date);

-- ---------------------------------------------------------------------------
-- 6. EMI plans
-- ---------------------------------------------------------------------------
create table if not exists public.emis (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  loan_name text not null check (char_length(loan_name) between 1 and 120),
  lender_name text not null default '' check (char_length(lender_name) <= 120),
  total_loan_amount numeric(14, 2) not null default 0 check (total_loan_amount >= 0),
  monthly_amount numeric(14, 2) not null check (monthly_amount > 0),
  has_interest_rate boolean not null default false,
  interest_rate numeric(6, 3) not null default 0 check (interest_rate >= 0 and interest_rate <= 100),
  start_date date not null,
  first_due_date date not null,
  due_day integer not null check (due_day between 1 and 31),
  end_date date not null,
  total_instalments integer not null check (total_instalments between 1 and 600),
  paid_instalments integer not null default 0 check (paid_instalments >= 0 and paid_instalments <= 600),
  last_paid_cycle text not null default '' check (last_paid_cycle = '' or last_paid_cycle ~ '^[0-9]{4}-[0-9]{2}$'),
  status text not null default 'active' check (status in ('active', 'completed')),
  notes text not null default '' check (char_length(notes) <= 2000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_emis_user_status on public.emis (user_id, status);

-- ---------------------------------------------------------------------------
-- 7. EMI Payments (deduplicated per instalment)
-- ---------------------------------------------------------------------------
create table if not exists public.emi_payments (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  emi_id text not null references public.emis(id) on delete cascade,
  instalment_number integer not null check (instalment_number >= 1 and instalment_number <= 600),
  cycle_key text not null check (cycle_key ~ '^[0-9]{4}-[0-9]{2}$'),
  amount numeric(14, 2) not null check (amount >= 0),
  paid_date date not null,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint uq_emi_instalment unique (emi_id, instalment_number)
);

create index if not exists idx_emi_payments_user_emi on public.emi_payments (user_id, emi_id);

-- ---------------------------------------------------------------------------
-- 8. Credit Cards (strictly last 4 digits only — never full card numbers/CVV)
-- ---------------------------------------------------------------------------
create table if not exists public.credit_cards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  bank_name text not null check (char_length(bank_name) between 1 and 100),
  card_network text not null default 'Other' check (card_network in ('Visa', 'Mastercard', 'RuPay', 'American Express', 'Diners Club', 'Other')),
  nickname text not null default '' check (char_length(nickname) <= 80),
  last_four text not null check (last_four ~ '^[0-9]{4}$'),
  statement_day integer not null default 1 check (statement_day between 1 and 31),
  billing_cycle_day integer not null check (billing_cycle_day between 1 and 31),
  due_day integer not null check (due_day between 1 and 31),
  outstanding_amount numeric(14, 2) not null default 0 check (outstanding_amount >= 0),
  minimum_due_amount numeric(14, 2) not null default 0 check (minimum_due_amount >= 0),
  last_paid_cycle text not null default '' check (last_paid_cycle = '' or last_paid_cycle ~ '^[0-9]{4}-[0-9]{2}$'),
  notes text not null default '' check (char_length(notes) <= 500),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_credit_cards_user_created on public.credit_cards (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 9. Card Payments (deduplicated per billing cycle)
-- ---------------------------------------------------------------------------
create table if not exists public.card_payments (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null references public.credit_cards(id) on delete cascade,
  cycle_key text not null check (cycle_key ~ '^[0-9]{4}-[0-9]{2}$'),
  amount numeric(14, 2) not null check (amount >= 0),
  paid_date date not null,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint uq_card_cycle unique (card_id, cycle_key)
);

create index if not exists idx_card_payments_user_card on public.card_payments (user_id, card_id);

-- ---------------------------------------------------------------------------
-- 10. Unified Payment History Ledger
-- ---------------------------------------------------------------------------
create table if not exists public.payment_history (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('emi', 'credit_card')),
  source_id text not null,
  title text not null check (char_length(title) between 1 and 140),
  institution text not null default '' check (char_length(institution) <= 120),
  amount numeric(14, 2) not null check (amount >= 0),
  cycle_key text not null check (cycle_key ~ '^[0-9]{4}-[0-9]{2}$'),
  instalment_number integer not null default 0 check (instalment_number >= 0 and instalment_number <= 600),
  paid_date date not null,
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_payment_history_user_date on public.payment_history (user_id, paid_date desc);

-- ---------------------------------------------------------------------------
-- 11. Notification States (per-user read / dismissed overlay)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_states (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  read boolean not null default false,
  deleted boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notification_states_user on public.notification_states (user_id);

-- ---------------------------------------------------------------------------
-- 12. Server-Dispatched Notification History & Delivery Logs
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('warranty', 'emi', 'credit_card')),
  reminder_type text not null,
  title text not null,
  message text not null,
  related_name text not null default '',
  target_section text not null check (target_section in ('warranties', 'emis', 'cards')),
  target_id text not null,
  due_date date not null,
  delivery_status text not null default 'pending' check (delivery_status in ('pending', 'sent', 'partial', 'skipped', 'failed')),
  email_status text not null default 'skipped' check (email_status in ('sent', 'skipped', 'failed')),
  push_status text not null default 'skipped' check (push_status in ('sent', 'skipped', 'failed')),
  email_attempts integer not null default 0 check (email_attempts >= 0),
  push_attempts integer not null default 0 check (push_attempts >= 0),
  last_error text not null default '',
  read boolean not null default false,
  deleted boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_user_created on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 13. Web Push Subscriptions
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_push_subscriptions_user on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- Auto-update updated_at triggers (idempotent)
-- ---------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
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
  ] loop
    if not exists (
      select 1 from pg_trigger where tgname = format('trg_%s_updated_at', tbl)
    ) then
      execute format(
        'create trigger %I before update on public.%I for each row execute function public.set_updated_at()',
        format('trg_%s_updated_at', tbl),
        tbl
      );
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Provision profile & notification_preferences automatically on signup
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (
    id,
    email,
    display_name,
    photo_url,
    currency,
    locale,
    timezone,
    date_format
  )
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(coalesce(new.email, 'user'), '@', 1)),
    coalesce(new.raw_user_meta_data->>'avatar_url', ''),
    'INR',
    'en-IN',
    'Asia/Kolkata',
    'DD MMM YYYY'
  )
  on conflict (id) do nothing;

  insert into public.notification_preferences (user_id, timezone)
  values (new.id, 'Asia/Kolkata')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger where tgname = 'on_auth_user_created_billbox'
  ) then
    create trigger on_auth_user_created_billbox
      after insert on auth.users
      for each row execute function public.handle_new_user();
  end if;
end $$;
