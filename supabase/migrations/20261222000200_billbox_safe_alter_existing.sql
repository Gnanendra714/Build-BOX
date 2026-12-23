-- Bill Box — Safe Additive Migration for Pre-Existing Supabase Projects
-- Adds newly introduced columns, defaults, and constraints ONLY if missing.
-- Never drops tables or deletes/overwrites existing user records.

alter table if exists public.profiles
  add column if not exists locale text not null default 'en-IN',
  add column if not exists date_format text not null default 'DD MMM YYYY';

alter table if exists public.profiles
  alter column currency set default 'INR',
  alter column timezone set default 'Asia/Kolkata';

alter table if exists public.products
  add column if not exists model text not null default '',
  add column if not exists warranty_start_date date;

update public.products
  set warranty_start_date = purchase_date
  where warranty_start_date is null;

alter table if exists public.credit_cards
  add column if not exists card_network text not null default 'Other',
  add column if not exists statement_day integer not null default 1;

update public.credit_cards
  set statement_day = billing_cycle_day
  where statement_day is null or statement_day < 1 or statement_day > 31;

alter table if exists public.notifications
  add column if not exists email_attempts integer not null default 0,
  add column if not exists push_attempts integer not null default 0,
  add column if not exists last_error text not null default '';

-- Backfill warranties table safely from products without duplicating existing rows
insert into public.warranties (
  id, user_id, product_id, start_date, duration, unit, months, expiry_date, notes
)
select
  'war_' || p.id,
  p.user_id,
  p.id,
  coalesce(p.warranty_start_date, p.purchase_date),
  p.warranty_duration,
  p.warranty_unit,
  p.warranty_months,
  p.warranty_expiry_date,
  ''
from public.products p
where not exists (
  select 1 from public.warranties w where w.product_id = p.id
)
on conflict (product_id) do nothing;

-- Ensure notification_preferences has all expected columns on pre-existing schemas
alter table if exists public.notification_preferences
  add column if not exists warranty_reminders_enabled boolean not null default true,
  add column if not exists emi_reminders_enabled boolean not null default true,
  add column if not exists card_reminders_enabled boolean not null default true,
  add column if not exists email_reminders_enabled boolean not null default false,
  add column if not exists push_reminders_enabled boolean not null default false,
  add column if not exists reminder_intervals integer[] not null default array[30, 7, 3, 1, 0],
  add column if not exists timezone text not null default 'Asia/Kolkata';

-- Ensure every profile has a normalized notification_preferences row with safe defaults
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

-- Reload PostgREST schema cache so newly added columns are immediately visible
notify pgrst, 'reload schema';
