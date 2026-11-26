alter table public.supplier_invoices
  add column storage_path text;

alter table public.supplier_invoice_items
  add column batch_number text,
  add column expiry_date date,
  add column selling_price numeric(12, 2),
  add column generic_name text,
  add column category_suggestion text,
  add constraint supplier_invoice_items_selling_price_nonnegative
    check (selling_price is null or selling_price >= 0);

alter table public.inventory_movements
  drop constraint inventory_movements_source_type_check,
  add constraint inventory_movements_source_type_check
    check (
      source_type in (
        'purchase_order',
        'purchase_order_receipt',
        'supplier_invoice',
        'sale',
        'customer_return',
        'supplier_return',
        'manual_adjustment'
      )
    );

create table public.invoice_scans (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  uploaded_by uuid not null references public.profiles (id) on delete restrict,
  storage_path text not null unique,
  original_filename text not null
    check (length(btrim(original_filename)) between 1 and 200),
  mime_type text not null
    check (mime_type in ('image/jpeg', 'image/png', 'application/pdf')),
  status text not null default 'review'
    check (status in ('review', 'confirmed')),
  extracted_data jsonb not null
    check (jsonb_typeof(extracted_data) = 'object'),
  confirmed_data jsonb,
  supplier_invoice_id uuid,
  confirmed_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz,
  unique (id, pharmacy_id),
  unique (supplier_invoice_id),
  foreign key (supplier_invoice_id, pharmacy_id)
    references public.supplier_invoices (id, pharmacy_id) on delete restrict,
  check (
    (status = 'review'
      and supplier_invoice_id is null
      and confirmed_by is null
      and confirmed_at is null
      and confirmed_data is null)
    or
    (status = 'confirmed'
      and supplier_invoice_id is not null
      and confirmed_by is not null
      and confirmed_at is not null
      and confirmed_data is not null)
  )
);

create index invoice_scans_pharmacy_date_idx
  on public.invoice_scans (pharmacy_id, created_at desc);

alter table public.invoice_scans enable row level security;
revoke all on public.invoice_scans from public, anon, authenticated;
grant select on public.invoice_scans to authenticated;
grant insert (
  id, pharmacy_id, uploaded_by, storage_path, original_filename,
  mime_type, extracted_data
) on public.invoice_scans to authenticated;

create policy invoice_scans_select_admin
on public.invoice_scans for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy invoice_scans_insert_admin
on public.invoice_scans for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and uploaded_by = auth.uid()
);

create trigger invoice_scans_audit
after insert or update or delete on public.invoice_scans
for each row execute function public.audit_pharmacy_row_change();

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'supplier-invoices',
  'supplier-invoices',
  false,
  12582912,
  array['image/jpeg', 'image/png', 'application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create function public.confirm_supplier_invoice(
  p_pharmacy_id uuid,
  p_scan_id uuid,
  p_supplier_id uuid,
  p_location_id uuid,
  p_invoice_number text,
  p_invoice_date date,
  p_currency_code text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_scan public.invoice_scans%rowtype;
  v_invoice_id uuid;
  v_item record;
  v_timezone text;
begin
  if auth.uid() is null or not public.is_pharmacy_admin(p_pharmacy_id) then
    raise exception 'Pharmacy administrator permission is required';
  end if;
  if not exists (
    select 1 from public.pharmacies
    where id = p_pharmacy_id and is_active
  ) then
    raise exception 'Pharmacy is inactive';
  end if;

  select * into v_scan
  from public.invoice_scans
  where id = p_scan_id and pharmacy_id = p_pharmacy_id
  for update;
  if not found then
    raise exception 'Invoice scan not found in this pharmacy';
  end if;
  if v_scan.status = 'confirmed' then
    return v_scan.supplier_invoice_id;
  end if;
  if p_invoice_number is null
    or length(btrim(p_invoice_number)) = 0
    or length(btrim(p_invoice_number)) > 100
    or p_invoice_date is null
    or p_currency_code is null
    or p_currency_code !~ '^[A-Z]{3}$'
  then
    raise exception 'A valid invoice number, date, and currency are required';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Verified invoice lines must be a JSON array';
  end if;
  if jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'An invoice must contain between 1 and 100 verified lines';
  end if;

  select time_zone into v_timezone
  from public.pharmacies
  where id = p_pharmacy_id;
  if not exists (
    select 1 from public.suppliers
    where id = p_supplier_id
      and pharmacy_id = p_pharmacy_id
      and is_active
  ) then
    raise exception 'Active supplier not found in this pharmacy';
  end if;
  if not exists (
    select 1 from public.locations
    where id = p_location_id
      and pharmacy_id = p_pharmacy_id
      and is_active
  ) then
    raise exception 'Active location not found in this pharmacy';
  end if;

  for v_item in
    select *
    from jsonb_to_recordset(p_items) as x(
      medicine_id uuid,
      medicine_name text,
      generic_name text,
      category_suggestion text,
      batch_number text,
      expiry_date date,
      quantity integer,
      trade_price numeric,
      mrp numeric
    )
  loop
    if v_item.medicine_id is null
      or v_item.medicine_name is null
      or length(btrim(v_item.medicine_name)) = 0
      or length(btrim(v_item.medicine_name)) > 180
      or v_item.batch_number is null
      or length(btrim(v_item.batch_number)) = 0
      or length(btrim(v_item.batch_number)) > 100
      or v_item.expiry_date is null
      or v_item.expiry_date < (now() at time zone v_timezone)::date
      or v_item.quantity is null
      or v_item.quantity <= 0
      or v_item.trade_price is null
      or v_item.trade_price < 0
      or v_item.mrp is null
      or v_item.mrp < v_item.trade_price
      or v_item.generic_name is not null
        and length(v_item.generic_name) > 180
      or v_item.category_suggestion is not null
        and length(v_item.category_suggestion) > 100
    then
      raise exception 'Verified lines require a medicine, batch, unexpired date, positive quantity, and valid prices';
    end if;
    if not exists (
      select 1 from public.medicines
      where id = v_item.medicine_id
        and pharmacy_id = p_pharmacy_id
        and is_active
    ) then
      raise exception 'An active medicine was not found in this pharmacy';
    end if;

    perform pg_advisory_xact_lock(
      hashtext(p_pharmacy_id::text),
      hashtext(
        p_location_id::text || ':' ||
        p_supplier_id::text || ':' ||
        v_item.medicine_id::text || ':' ||
        lower(btrim(v_item.batch_number))
      )
    );
    if exists (
      select 1 from public.medicine_batches
      where pharmacy_id = p_pharmacy_id
        and location_id = p_location_id
        and supplier_id = p_supplier_id
        and medicine_id = v_item.medicine_id
        and lower(btrim(batch_number)) = lower(btrim(v_item.batch_number))
    ) then
      raise exception 'Duplicate batch already exists in this pharmacy';
    end if;
  end loop;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as x(
      medicine_id uuid,
      medicine_name text,
      generic_name text,
      category_suggestion text,
      batch_number text,
      expiry_date date,
      quantity integer,
      trade_price numeric,
      mrp numeric
    )
    group by x.medicine_id, lower(btrim(x.batch_number))
    having count(*) > 1
  ) then
    raise exception 'Duplicate medicine batches were found in this invoice';
  end if;

  insert into public.supplier_invoices (
    pharmacy_id,
    supplier_id,
    invoice_number,
    invoice_date,
    status,
    currency_code,
    storage_path,
    created_by
  )
  values (
    p_pharmacy_id,
    p_supplier_id,
    btrim(p_invoice_number),
    p_invoice_date,
    'draft',
    p_currency_code,
    v_scan.storage_path,
    auth.uid()
  )
  returning id into v_invoice_id;

  for v_item in
    select *
    from jsonb_to_recordset(p_items) as x(
      medicine_id uuid,
      medicine_name text,
      generic_name text,
      category_suggestion text,
      batch_number text,
      expiry_date date,
      quantity integer,
      trade_price numeric,
      mrp numeric
    )
  loop
    insert into public.supplier_invoice_items (
      pharmacy_id,
      supplier_invoice_id,
      medicine_id,
      quantity,
      unit_cost,
      batch_number,
      expiry_date,
      selling_price,
      generic_name,
      category_suggestion
    )
    values (
      p_pharmacy_id,
      v_invoice_id,
      v_item.medicine_id,
      v_item.quantity,
      v_item.trade_price,
      btrim(v_item.batch_number),
      v_item.expiry_date,
      v_item.mrp,
      nullif(btrim(v_item.generic_name), ''),
      nullif(btrim(v_item.category_suggestion), '')
    );

    perform set_config('app.inventory_movement_type', 'receipt', true);
    perform set_config('app.inventory_source_type', 'supplier_invoice', true);
    perform set_config('app.inventory_source_id', v_invoice_id::text, true);
    perform set_config('app.inventory_idempotency_key', '', true);
    perform set_config(
      'app.inventory_note',
      'Supplier invoice ' || btrim(p_invoice_number),
      true
    );

    insert into public.medicine_batches (
      pharmacy_id,
      location_id,
      medicine_id,
      supplier_id,
      batch_number,
      expiry_date,
      purchase_price,
      selling_price,
      available_quantity
    )
    values (
      p_pharmacy_id,
      p_location_id,
      v_item.medicine_id,
      p_supplier_id,
      btrim(v_item.batch_number),
      v_item.expiry_date,
      v_item.trade_price,
      v_item.mrp,
      v_item.quantity
    );
  end loop;

  perform set_config('app.inventory_movement_type', '', true);
  perform set_config('app.inventory_source_type', '', true);
  perform set_config('app.inventory_source_id', '', true);
  perform set_config('app.inventory_idempotency_key', '', true);
  perform set_config('app.inventory_note', '', true);

  update public.supplier_invoices
  set status = 'verified'
  where id = v_invoice_id and pharmacy_id = p_pharmacy_id;

  update public.invoice_scans
  set status = 'confirmed',
      confirmed_data = p_items,
      supplier_invoice_id = v_invoice_id,
      confirmed_by = auth.uid(),
      confirmed_at = now()
  where id = p_scan_id and pharmacy_id = p_pharmacy_id;

  return v_invoice_id;
end;
$$;

revoke all on function public.confirm_supplier_invoice(
  uuid, uuid, uuid, uuid, text, date, text, jsonb
) from public, anon, authenticated;
grant execute on function public.confirm_supplier_invoice(
  uuid, uuid, uuid, uuid, text, date, text, jsonb
) to authenticated;
