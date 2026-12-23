-- Bill Box: reconcile application columns and UUID identities.
-- Safe to apply manually; it preserves rows and leaves RLS/storage policies intact.

create extension if not exists pgcrypto;

alter table if exists public.products
  add column if not exists product_name text,
  add column if not exists purchase_price numeric(14, 2),
  add column if not exists seller text,
  add column if not exists name text,
  add column if not exists price numeric(14, 2),
  add column if not exists shop_name text,
  add column if not exists warranty_start_date date,
  add column if not exists receipt_url text,
  add column if not exists receipt_storage_path text,
  add column if not exists receipt_file_name text,
  add column if not exists receipt_mime_type text,
  add column if not exists receipt_size_bytes bigint,
  add column if not exists receipt_local_id text;

update public.products
set
  name = coalesce(nullif(name, ''), nullif(product_name, ''), 'Untitled product'),
  product_name = coalesce(nullif(product_name, ''), nullif(name, ''), 'Untitled product'),
  price = case
    when price is null or (price = 0 and coalesce(purchase_price, 0) > 0)
      then coalesce(purchase_price, price, 0)
    else price
  end,
  purchase_price = coalesce(purchase_price, price, 0),
  shop_name = coalesce(nullif(shop_name, ''), nullif(seller, ''), ''),
  seller = coalesce(nullif(seller, ''), nullif(shop_name, ''), ''),
  warranty_start_date = coalesce(warranty_start_date, purchase_date),
  receipt_url = coalesce(receipt_url, ''),
  receipt_storage_path = coalesce(receipt_storage_path, ''),
  receipt_file_name = coalesce(receipt_file_name, ''),
  receipt_mime_type = coalesce(receipt_mime_type, ''),
  receipt_size_bytes = coalesce(receipt_size_bytes, 0),
  receipt_local_id = coalesce(receipt_local_id, '');

alter table public.products
  alter column name set not null,
  alter column product_name set not null,
  alter column price set not null,
  alter column purchase_price set not null,
  alter column shop_name set not null,
  alter column seller set not null,
  alter column receipt_url set default '',
  alter column receipt_url set not null,
  alter column receipt_storage_path set default '',
  alter column receipt_storage_path set not null,
  alter column receipt_file_name set default '',
  alter column receipt_file_name set not null,
  alter column receipt_mime_type set default '',
  alter column receipt_mime_type set not null,
  alter column receipt_size_bytes set default 0,
  alter column receipt_size_bytes set not null,
  alter column receipt_local_id set default '',
  alter column receipt_local_id set not null;

-- The BEFORE trigger supports legacy clients that only send product_name,
-- purchase_price, or seller, as well as current clients using new field names.
alter table public.products
  alter column name drop default,
  alter column product_name drop default,
  alter column price drop default,
  alter column purchase_price drop default,
  alter column shop_name drop default,
  alter column seller drop default;

create or replace function public.billbox_sync_product_compatibility()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.name := coalesce(nullif(new.name, ''), nullif(new.product_name, ''), 'Untitled product');
    new.product_name := new.name;

    if new.price is null or (new.price = 0 and coalesce(new.purchase_price, 0) > 0) then
      new.price := coalesce(new.purchase_price, new.price, 0);
    end if;
    new.purchase_price := new.price;

    new.shop_name := coalesce(nullif(new.shop_name, ''), nullif(new.seller, ''), '');
    new.seller := new.shop_name;
  else
    if new.name is distinct from old.name then
      new.product_name := new.name;
    elsif new.product_name is distinct from old.product_name then
      new.name := new.product_name;
    end if;

    if new.price is distinct from old.price then
      new.purchase_price := new.price;
    elsif new.purchase_price is distinct from old.purchase_price then
      new.price := new.purchase_price;
    end if;

    if new.shop_name is distinct from old.shop_name then
      new.seller := new.shop_name;
    elsif new.seller is distinct from old.seller then
      new.shop_name := new.seller;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_products_sync_compatibility on public.products;
create trigger trg_products_sync_compatibility
before insert or update on public.products
for each row execute function public.billbox_sync_product_compatibility();

-- Keep both historical spellings available while the application and any
-- older clients converge on total_instalments.
alter table if exists public.emis
  add column if not exists total_instalments integer,
  add column if not exists total_installments integer;

update public.emis
set total_instalments = coalesce(total_instalments, total_installments, 1),
    total_installments = coalesce(total_instalments, total_installments, 1);

alter table public.emis
  alter column total_instalments set not null,
  alter column total_installments set not null;

alter table public.emis
  alter column total_instalments drop default,
  alter column total_installments drop default;

create or replace function public.billbox_sync_emi_installment_spelling()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.total_instalments := coalesce(new.total_instalments, new.total_installments, 1);
    new.total_installments := new.total_instalments;
  elsif new.total_instalments is distinct from old.total_instalments then
    new.total_installments := new.total_instalments;
  elsif new.total_installments is distinct from old.total_installments then
    new.total_instalments := new.total_installments;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_emis_sync_installment_spelling on public.emis;
create trigger trg_emis_sync_installment_spelling
before insert or update on public.emis
for each row execute function public.billbox_sync_emi_installment_spelling();

create or replace function public.billbox_validate_payment_history_source()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
    and new.source_type is not distinct from old.source_type
    and new.source_id is not distinct from old.source_id
    and new.user_id is not distinct from old.user_id then
    return new;
  end if;

  if new.source_type = 'emi' then
    if not exists (
      select 1 from public.emis e
      where e.id = new.source_id and e.user_id = new.user_id
    ) then
      raise exception 'Payment history EMI source must belong to the same user.'
        using errcode = '23503';
    end if;
  elsif new.source_type = 'credit_card' then
    if not exists (
      select 1 from public.credit_cards c
      where c.id = new.source_id and c.user_id = new.user_id
    ) then
      raise exception 'Payment history card source must belong to the same user.'
        using errcode = '23503';
    end if;
  else
    raise exception 'Unsupported payment history source type.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_payment_history_validate_source on public.payment_history;
create trigger trg_payment_history_validate_source
before insert or update of source_type, source_id, user_id on public.payment_history
for each row execute function public.billbox_validate_payment_history_source();

-- Convert legacy text keys and their known references to UUIDs. Already-valid
-- UUIDs are retained; older arbitrary keys receive stable UUIDs so references
-- continue to point to the same records. Notification event IDs remain text.
create or replace function public.billbox_uuid_from_legacy(p_namespace text, p_value text)
returns uuid
language plpgsql
immutable
parallel safe
set search_path = public
as $$
begin
  if p_value is null then
    return null;
  end if;
  if p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return p_value::uuid;
  end if;
  return md5('billbox:' || p_namespace || ':' || p_value)::uuid;
end;
$$;

do $$
declare
  fk record;
  column_map record;
  fk_definitions text[] := array[]::text[];
  fk_definition text;
  column_type text;
  has_unique_index boolean;
begin
  create temporary table billbox_notification_id_map (
    old_id text primary key,
    new_id text not null
  ) on commit drop;

  -- Keep notification read/dismiss state attached to its entity after entity
  -- keys change from legacy text values to UUIDs.
  insert into billbox_notification_id_map (old_id, new_id)
  select distinct
    s.id,
    replace(
      s.id,
      '_' || p.id::text || '_',
      '_' || public.billbox_uuid_from_legacy('products', p.id::text)::text || '_'
    )
  from public.notification_states s
  join public.products p
    on left(s.id, 9) = 'warranty_'
   and position('_' || p.id::text || '_' in s.id) > 0
  where p.id::text <> public.billbox_uuid_from_legacy('products', p.id::text)::text
  on conflict (old_id) do nothing;

  insert into billbox_notification_id_map (old_id, new_id)
  select distinct
    s.id,
    replace(
      s.id,
      '_' || e.id::text || '_',
      '_' || public.billbox_uuid_from_legacy('emis', e.id::text)::text || '_'
    )
  from public.notification_states s
  join public.emis e
    on left(s.id, 4) = 'emi_'
   and position('_' || e.id::text || '_' in s.id) > 0
  where e.id::text <> public.billbox_uuid_from_legacy('emis', e.id::text)::text
  on conflict (old_id) do nothing;

  insert into billbox_notification_id_map (old_id, new_id)
  select distinct
    s.id,
    replace(
      s.id,
      '_' || c.id::text || '_',
      '_' || public.billbox_uuid_from_legacy('credit_cards', c.id::text)::text || '_'
    )
  from public.notification_states s
  join public.credit_cards c
    on left(s.id, 5) = 'card_'
   and position('_' || c.id::text || '_' in s.id) > 0
  where c.id::text <> public.billbox_uuid_from_legacy('credit_cards', c.id::text)::text
  on conflict (old_id) do nothing;

  insert into billbox_notification_id_map (old_id, new_id)
  select
    n.id,
    replace(
      n.id,
      '_' || n.target_id::text || '_',
      '_' || public.billbox_uuid_from_legacy(
        case n.target_section
          when 'warranties' then 'products'
          when 'emis' then 'emis'
          when 'cards' then 'credit_cards'
          else 'notification_target'
        end,
        n.target_id::text
      )::text || '_'
    )
  from public.notifications n
  where n.target_id is not null
    and position('_' || n.target_id::text || '_' in n.id) > 0
    and n.target_id::text <> public.billbox_uuid_from_legacy(
      case n.target_section
        when 'warranties' then 'products'
        when 'emis' then 'emis'
        when 'cards' then 'credit_cards'
        else 'notification_target'
      end,
      n.target_id::text
    )::text
  on conflict (old_id) do update set new_id = excluded.new_id;

  if exists (
    select 1
    from billbox_notification_id_map
    group by new_id
    having count(*) > 1
  ) or exists (
    select 1
    from public.notifications n
    join billbox_notification_id_map m on n.id = m.new_id
    where n.id <> m.old_id
  ) or exists (
    select 1
    from public.notification_states s
    join billbox_notification_id_map m on s.id = m.new_id
    where s.id <> m.old_id
  ) then
    raise exception 'Notification ID collision detected while preserving read/dismiss state; no notification IDs were changed.';
  end if;

  update public.notifications n
  set id = m.new_id
  from billbox_notification_id_map m
  where n.id = m.old_id
    and n.id <> m.new_id;

  update public.notification_states s
  set id = m.new_id
  from billbox_notification_id_map m
  where s.id = m.old_id
    and s.id <> m.new_id;

  -- Save and temporarily remove the FK constraints that depend on the keys
  -- being converted. Their original definitions are restored below.
  for fk in
    select
      c.conrelid::regclass as relation_name,
      c.conname as constraint_name,
      pg_get_constraintdef(c.oid) as constraint_definition,
      c.convalidated as is_validated
    from pg_constraint c
    where c.contype = 'f'
      and c.connamespace = 'public'::regnamespace
      and (
        c.conrelid in (
          to_regclass('public.products'),
          to_regclass('public.receipts'),
          to_regclass('public.warranties'),
          to_regclass('public.emis'),
          to_regclass('public.emi_payments'),
          to_regclass('public.credit_cards'),
          to_regclass('public.card_payments'),
          to_regclass('public.payment_history')
        )
        or c.confrelid in (
          to_regclass('public.products'),
          to_regclass('public.receipts'),
          to_regclass('public.warranties'),
          to_regclass('public.emis'),
          to_regclass('public.emi_payments'),
          to_regclass('public.credit_cards'),
          to_regclass('public.card_payments'),
          to_regclass('public.payment_history')
        )
      )
  loop
    fk_definitions := array_append(
      fk_definitions,
      format(
        'alter table %s add constraint %I %s%s',
        fk.relation_name,
        fk.constraint_name,
        fk.constraint_definition,
        case when fk.is_validated then '' else ' not valid' end
      )
    );
    execute format(
      'alter table %s drop constraint %I',
      fk.relation_name,
      fk.constraint_name
    );
  end loop;

  for column_map in
    select *
    from (values
      ('products', 'id', 'products'),
      ('receipts', 'id', 'receipts'),
      ('receipts', 'product_id', 'products'),
      ('warranties', 'id', 'warranties'),
      ('warranties', 'product_id', 'products'),
      ('emis', 'id', 'emis'),
      ('emi_payments', 'id', 'emi_payments'),
      ('emi_payments', 'emi_id', 'emis'),
      ('credit_cards', 'id', 'credit_cards'),
      ('card_payments', 'id', 'card_payments'),
      ('card_payments', 'card_id', 'credit_cards')
    ) as columns_to_convert(table_name, column_name, id_namespace)
  loop
    select c.data_type
      into column_type
    from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = column_map.table_name
      and c.column_name = column_map.column_name;

    if column_type is not null and column_type <> 'uuid' then
      execute format(
        'alter table public.%I alter column %I drop default',
        column_map.table_name,
        column_map.column_name
      );
      execute format(
        'alter table public.%I alter column %I type uuid using public.billbox_uuid_from_legacy(%L, %I::text)',
        column_map.table_name,
        column_map.column_name,
        column_map.id_namespace,
        column_map.column_name
      );
    end if;
    column_type := null;
  end loop;

  select c.data_type
    into column_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'payment_history'
    and c.column_name = 'id';
  if column_type is not null and column_type <> 'uuid' then
    execute 'alter table public.payment_history alter column id drop default';
    execute $q$
      alter table public.payment_history alter column id type uuid using
        case
          when source_type = 'emi' then public.billbox_uuid_from_legacy('emi_payments', id::text)
          when source_type = 'credit_card' then public.billbox_uuid_from_legacy('card_payments', id::text)
          else public.billbox_uuid_from_legacy('payment_history', id::text)
        end
    $q$;
  end if;

  select c.data_type
    into column_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'payment_history'
    and c.column_name = 'source_id';
  if column_type is not null and column_type <> 'uuid' then
    execute 'alter table public.payment_history alter column source_id drop default';
    execute $q$
      alter table public.payment_history alter column source_id type uuid using
        case
          when source_type = 'emi' then public.billbox_uuid_from_legacy('emis', source_id::text)
          when source_type = 'credit_card' then public.billbox_uuid_from_legacy('credit_cards', source_id::text)
          else public.billbox_uuid_from_legacy('payment_history_source', source_id::text)
        end
    $q$;
  end if;

  select c.data_type
    into column_type
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = 'notifications'
    and c.column_name = 'target_id';
  if column_type is not null and column_type <> 'uuid' then
    execute 'alter table public.notifications alter column target_id drop default';
    execute $q$
      alter table public.notifications alter column target_id type uuid using
        case
          when target_section = 'warranties' then public.billbox_uuid_from_legacy('products', target_id::text)
          when target_section = 'emis' then public.billbox_uuid_from_legacy('emis', target_id::text)
          when target_section = 'cards' then public.billbox_uuid_from_legacy('credit_cards', target_id::text)
          else public.billbox_uuid_from_legacy('notification_target', target_id::text)
        end
    $q$;
  end if;

  for column_map in
    select *
    from (values
      ('products'),
      ('receipts'),
      ('warranties'),
      ('emis'),
      ('emi_payments'),
      ('credit_cards'),
      ('card_payments'),
      ('payment_history')
    ) as id_tables(table_name)
  loop
    if exists (
      select 1
      from information_schema.columns c
      where c.table_schema = 'public'
        and c.table_name = column_map.table_name
        and c.column_name = 'id'
        and c.data_type = 'uuid'
    ) then
      execute format(
        'alter table public.%I alter column id set default gen_random_uuid()',
        column_map.table_name
      );
    end if;
  end loop;

  select exists (
    select 1
    from pg_index i
    where i.indrelid = 'public.warranties'::regclass
      and i.indisunique
      and i.indpred is null
      and i.indnkeyatts = 1
      and i.indkey[0] = (
        select a.attnum
        from pg_attribute a
        where a.attrelid = 'public.warranties'::regclass
          and a.attname = 'product_id'
          and not a.attisdropped
      )
  ) into has_unique_index;
  if not has_unique_index then
    if exists (
      select product_id
      from public.warranties
      group by product_id
      having count(*) > 1
    ) then
      raise exception 'Duplicate warranty rows exist for a product; resolve them before applying the compatibility migration.';
    end if;
    execute 'create unique index billbox_warranties_product_uq on public.warranties (product_id)';
  end if;

  select exists (
    select 1
    from pg_index i
    where i.indrelid = 'public.emi_payments'::regclass
      and i.indisunique
      and i.indpred is null
      and i.indnkeyatts = 2
      and i.indkey[0] = (
        select a.attnum from pg_attribute a
        where a.attrelid = 'public.emi_payments'::regclass
          and a.attname = 'emi_id' and not a.attisdropped
      )
      and i.indkey[1] = (
        select a.attnum from pg_attribute a
        where a.attrelid = 'public.emi_payments'::regclass
          and a.attname = 'instalment_number' and not a.attisdropped
      )
  ) into has_unique_index;
  if not has_unique_index then
    if exists (
      select emi_id, instalment_number
      from public.emi_payments
      group by emi_id, instalment_number
      having count(*) > 1
    ) then
      raise exception 'Duplicate EMI payment rows exist; resolve them before applying the compatibility migration.';
    end if;
    execute 'create unique index billbox_emi_payment_dedup_uq on public.emi_payments (emi_id, instalment_number)';
  end if;

  select exists (
    select 1
    from pg_index i
    where i.indrelid = 'public.card_payments'::regclass
      and i.indisunique
      and i.indpred is null
      and i.indnkeyatts = 2
      and i.indkey[0] = (
        select a.attnum from pg_attribute a
        where a.attrelid = 'public.card_payments'::regclass
          and a.attname = 'card_id' and not a.attisdropped
      )
      and i.indkey[1] = (
        select a.attnum from pg_attribute a
        where a.attrelid = 'public.card_payments'::regclass
          and a.attname = 'cycle_key' and not a.attisdropped
      )
  ) into has_unique_index;
  if not has_unique_index then
    if exists (
      select card_id, cycle_key
      from public.card_payments
      group by card_id, cycle_key
      having count(*) > 1
    ) then
      raise exception 'Duplicate card payment rows exist; resolve them before applying the compatibility migration.';
    end if;
    execute 'create unique index billbox_card_payment_dedup_uq on public.card_payments (card_id, cycle_key)';
  end if;

  foreach fk_definition in array fk_definitions
  loop
    execute fk_definition;
  end loop;
end;
$$;

drop function if exists public.billbox_uuid_from_legacy(text, text);

notify pgrst, 'reload schema';
