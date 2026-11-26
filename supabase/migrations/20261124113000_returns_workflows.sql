begin;

alter table public.customer_returns
  add column return_number text;

update public.customer_returns
set return_number = 'LEGACY-' || replace(id::text, '-', '')
where return_number is null;

alter table public.customer_returns
  alter column return_number set not null,
  add constraint customer_returns_pharmacy_number_unique
    unique (pharmacy_id, return_number);

alter table public.customer_return_items
  drop column line_total;

alter table public.customer_return_items
  add column line_discount_amount numeric(14, 2) not null default 0
    check (
      line_discount_amount >= 0
      and line_discount_amount <= round(quantity::numeric * unit_price, 2)
    ),
  add column line_tax_amount numeric(14, 2) not null default 0
    check (line_tax_amount >= 0);

update public.customer_return_items
set line_tax_amount = round(quantity::numeric * unit_price * tax_rate / 100, 2);

alter table public.customer_return_items
  add column line_total numeric(14, 2) generated always as
    (round(quantity::numeric * unit_price, 2)
      - line_discount_amount + line_tax_amount) stored;

alter table public.supplier_returns
  add column return_number text;

update public.supplier_returns
set return_number = 'LEGACY-' || replace(id::text, '-', '')
where return_number is null;

alter table public.supplier_returns
  alter column return_number set not null,
  add constraint supplier_returns_pharmacy_number_unique
    unique (pharmacy_id, return_number);

create sequence public.customer_return_number_seq;
create sequence public.supplier_return_number_seq;

create or replace function public.process_customer_return(
  p_pharmacy_id uuid,
  p_sale_id uuid,
  p_refund_method public.payment_method,
  p_idempotency_key uuid,
  p_items jsonb,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor_id uuid := auth.uid();
  v_return_id uuid;
  v_existing_processor uuid;
  v_sale public.sales%rowtype;
  v_input record;
  v_sale_item record;
  v_previously_returned integer;
  v_previously_refunded numeric(14, 2);
  v_refund_total numeric(14, 2);
  v_discount_before numeric(14, 2);
  v_discount_after numeric(14, 2);
  v_tax_before numeric(14, 2);
  v_tax_after numeric(14, 2);
  v_item_refund numeric(14, 2);
  v_time_zone text;
  v_return_sequence text;
  v_return_number text;
begin
  if v_actor_id is null or not public.is_pharmacy_member(p_pharmacy_id) then
    raise exception 'Active pharmacy membership is required';
  end if;
  select time_zone into v_time_zone
  from public.pharmacies
  where id = p_pharmacy_id and is_active;
  if not found then
    raise exception 'Pharmacy is inactive';
  end if;
  if p_idempotency_key is null then
    raise exception 'An idempotency key is required';
  end if;
  select id, processed_by into v_return_id, v_existing_processor
  from public.customer_returns
  where pharmacy_id = p_pharmacy_id
    and idempotency_key = p_idempotency_key;
  if found then
    if v_existing_processor is distinct from v_actor_id then
      raise exception 'Idempotency key already belongs to another user';
    end if;
    return v_return_id;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) = 0
    or jsonb_array_length(p_items) > 100
  then
    raise exception 'A customer return must contain between 1 and 100 lines';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as x(sale_item_id uuid, quantity integer, restock boolean)
    where x.sale_item_id is null
      or x.quantity is null or x.quantity <= 0
      or x.restock is null
  ) then
    raise exception 'Each return line requires a sale item, positive quantity, and restock choice';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id
    and pharmacy_id = p_pharmacy_id
  for update;
  if not found or v_sale.status <> 'completed' then
    raise exception 'Completed sale not found in this pharmacy';
  end if;
  if not public.is_pharmacy_admin(p_pharmacy_id)
    and v_sale.cashier_id <> v_actor_id
  then
    raise exception 'Cashiers can only process returns for their own sales';
  end if;

  v_return_sequence := nextval('public.customer_return_number_seq')::text;
  v_return_number := 'CR-' ||
    to_char((now() at time zone v_time_zone)::date, 'YYYYMMDD') || '-' ||
    case
      when length(v_return_sequence) < 8 then lpad(v_return_sequence, 8, '0')
      else v_return_sequence
    end;

  insert into public.customer_returns (
    pharmacy_id,
    location_id,
    sale_id,
    processed_by,
    idempotency_key,
    refund_method,
    currency_code,
    reason,
    return_number
  )
  values (
    p_pharmacy_id,
    v_sale.location_id,
    v_sale.id,
    v_actor_id,
    p_idempotency_key,
    p_refund_method,
    v_sale.currency_code,
    nullif(btrim(p_reason), ''),
    v_return_number
  )
  returning id into v_return_id;

  for v_input in
    select *
    from jsonb_to_recordset(p_items) as x(
      sale_item_id uuid,
      quantity integer,
      restock boolean
    )
  loop
    select
      si.id,
      si.medicine_id,
      si.batch_id,
      si.quantity as sold_quantity,
      si.unit_price,
      si.tax_rate,
      si.line_discount_amount,
      si.line_tax,
      b.expiry_date
    into v_sale_item
    from public.sale_items si
    join public.medicine_batches b
      on b.id = si.batch_id
      and b.pharmacy_id = si.pharmacy_id
      and b.location_id = si.location_id
      and b.medicine_id = si.medicine_id
    where si.id = v_input.sale_item_id
      and si.sale_id = p_sale_id
      and si.pharmacy_id = p_pharmacy_id
    for update of si, b;
    if not found then
      raise exception 'Sale item does not belong to this sale';
    end if;
    if v_input.restock
      and v_sale_item.expiry_date < (now() at time zone v_time_zone)::date
    then
      raise exception 'Expired items cannot be returned to available stock';
    end if;

    select
      coalesce(sum(cri.quantity), 0)::integer,
      coalesce(sum(cri.line_total), 0)
    into v_previously_returned, v_previously_refunded
    from public.customer_return_items cri
    join public.customer_returns cr
      on cr.id = cri.customer_return_id
      and cr.pharmacy_id = cri.pharmacy_id
    where cri.sale_item_id = v_sale_item.id
      and cri.pharmacy_id = p_pharmacy_id
      and cr.status = 'completed';

    if v_input.quantity > v_sale_item.sold_quantity - v_previously_returned then
      raise exception 'Return quantity exceeds the unreturned quantity';
    end if;

    v_discount_before := round(
      v_sale_item.line_discount_amount * v_previously_returned
        / v_sale_item.sold_quantity,
      2
    );
    v_discount_after := round(
      v_sale_item.line_discount_amount
        * (v_previously_returned + v_input.quantity)
        / v_sale_item.sold_quantity,
      2
    );
    v_tax_before := round(
      v_sale_item.line_tax * v_previously_returned
        / v_sale_item.sold_quantity,
      2
    );
    v_tax_after := round(
      v_sale_item.line_tax
        * (v_previously_returned + v_input.quantity)
        / v_sale_item.sold_quantity,
      2
    );
    v_item_refund :=
      round(v_input.quantity::numeric * v_sale_item.unit_price, 2)
      - (v_discount_after - v_discount_before)
      + (v_tax_after - v_tax_before);
    if v_previously_refunded + v_item_refund > v_sale_item.line_total then
      raise exception 'Return refund exceeds the amount paid for this sale item';
    end if;

    insert into public.customer_return_items (
      pharmacy_id,
      location_id,
      customer_return_id,
      sale_item_id,
      medicine_id,
      batch_id,
      quantity,
      unit_price,
      tax_rate,
      restocked,
      line_discount_amount,
      line_tax_amount
    )
    values (
      p_pharmacy_id,
      v_sale.location_id,
      v_return_id,
      v_sale_item.id,
      v_sale_item.medicine_id,
      v_sale_item.batch_id,
      v_input.quantity,
      v_sale_item.unit_price,
      v_sale_item.tax_rate,
      v_input.restock,
      v_discount_after - v_discount_before,
      v_tax_after - v_tax_before
    );

    if v_input.restock then
      perform set_config('app.inventory_movement_type', 'customer_return', true);
      perform set_config('app.inventory_source_type', 'customer_return', true);
      perform set_config('app.inventory_source_id', v_return_id::text, true);
      perform set_config('app.inventory_idempotency_key', '', true);
      perform set_config('app.inventory_note', 'Restocked customer return', true);
      update public.medicine_batches
      set available_quantity = available_quantity + v_input.quantity,
          updated_at = now()
      where id = v_sale_item.batch_id
        and pharmacy_id = p_pharmacy_id
        and location_id = v_sale.location_id;
    end if;
  end loop;

  select coalesce(sum(line_total), 0) into v_refund_total
  from public.customer_return_items
  where customer_return_id = v_return_id and pharmacy_id = p_pharmacy_id;

  update public.customer_returns
  set refund_total = v_refund_total
  where id = v_return_id and pharmacy_id = p_pharmacy_id;

  perform set_config('app.inventory_movement_type', '', true);
  perform set_config('app.inventory_source_type', '', true);
  perform set_config('app.inventory_source_id', '', true);
  perform set_config('app.inventory_idempotency_key', '', true);
  perform set_config('app.inventory_note', '', true);
  return v_return_id;
end;
$$;

create or replace function public.process_supplier_return(
  p_pharmacy_id uuid,
  p_location_id uuid,
  p_supplier_id uuid,
  p_idempotency_key uuid,
  p_items jsonb,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor_id uuid := auth.uid();
  v_return_id uuid;
  v_existing_processor uuid;
  v_currency_code text;
  v_time_zone text;
  v_today date;
  v_input record;
  v_batch public.medicine_batches%rowtype;
  v_return_total numeric(14, 2);
  v_return_sequence text;
  v_return_number text;
begin
  if v_actor_id is null or not public.is_pharmacy_admin(p_pharmacy_id) then
    raise exception 'Pharmacy administrator permission is required';
  end if;
  select currency_code, time_zone into v_currency_code, v_time_zone
  from public.pharmacies
  where id = p_pharmacy_id and is_active;
  if not found then
    raise exception 'Pharmacy is inactive';
  end if;
  v_today := (now() at time zone v_time_zone)::date;
  if p_idempotency_key is null then
    raise exception 'An idempotency key is required';
  end if;
  select id, processed_by into v_return_id, v_existing_processor
  from public.supplier_returns
  where pharmacy_id = p_pharmacy_id
    and idempotency_key = p_idempotency_key;
  if found then
    if v_existing_processor is distinct from v_actor_id then
      raise exception 'Idempotency key already belongs to another user';
    end if;
    return v_return_id;
  end if;
  if p_reason not in ('expired', 'near_expiry', 'damaged') then
    raise exception 'Select an expired, near-expiry, or damaged return reason';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) = 0
    or jsonb_array_length(p_items) > 100
  then
    raise exception 'A supplier return must contain between 1 and 100 lines';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as x(batch_id uuid, quantity integer)
    where x.batch_id is null or x.quantity is null or x.quantity <= 0
  ) then
    raise exception 'Each supplier return line requires a batch and positive quantity';
  end if;

  if not exists (
    select 1 from public.locations
    where id = p_location_id
      and pharmacy_id = p_pharmacy_id
      and is_active
  ) then
    raise exception 'Active location not found in this pharmacy';
  end if;
  if not exists (
    select 1 from public.suppliers
    where id = p_supplier_id
      and pharmacy_id = p_pharmacy_id
      and is_active
  ) then
    raise exception 'Active supplier not found in this pharmacy';
  end if;

  v_return_sequence := nextval('public.supplier_return_number_seq')::text;
  v_return_number := 'DR-' ||
    to_char(v_today, 'YYYYMMDD') || '-' ||
    case
      when length(v_return_sequence) < 8 then lpad(v_return_sequence, 8, '0')
      else v_return_sequence
    end;

  insert into public.supplier_returns (
    pharmacy_id,
    location_id,
    supplier_id,
    processed_by,
    idempotency_key,
    currency_code,
    reason,
    return_number
  )
  values (
    p_pharmacy_id,
    p_location_id,
    p_supplier_id,
    v_actor_id,
    p_idempotency_key,
    v_currency_code,
    p_reason,
    v_return_number
  )
  returning id into v_return_id;

  for v_input in
    select * from jsonb_to_recordset(p_items) as x(batch_id uuid, quantity integer)
  loop
    select * into v_batch
    from public.medicine_batches
    where id = v_input.batch_id
      and pharmacy_id = p_pharmacy_id
      and location_id = p_location_id
    for update;
    if not found then
      raise exception 'Supplier return batch not found at this location';
    end if;
    if v_batch.supplier_id <> p_supplier_id then
      raise exception 'Batch supplier does not match the return supplier';
    end if;
    if p_reason = 'expired' and v_batch.expiry_date >= v_today then
      raise exception 'Expired returns require an expired batch';
    end if;
    if p_reason = 'near_expiry'
      and (
        v_batch.expiry_date < v_today
        or v_batch.expiry_date > v_today + 30
      )
    then
      raise exception 'Near-expiry returns require a batch expiring within 30 days';
    end if;
    if v_input.quantity > v_batch.available_quantity then
      raise exception 'Supplier return quantity exceeds available batch stock';
    end if;

    insert into public.supplier_return_items (
      pharmacy_id,
      location_id,
      supplier_return_id,
      medicine_id,
      batch_id,
      quantity,
      unit_cost
    )
    values (
      p_pharmacy_id,
      p_location_id,
      v_return_id,
      v_batch.medicine_id,
      v_batch.id,
      v_input.quantity,
      v_batch.purchase_price
    );

    perform set_config('app.inventory_movement_type', 'supplier_return', true);
    perform set_config('app.inventory_source_type', 'supplier_return', true);
    perform set_config('app.inventory_source_id', v_return_id::text, true);
    perform set_config('app.inventory_idempotency_key', '', true);
    perform set_config('app.inventory_note', left(p_reason, 500), true);
    update public.medicine_batches
    set available_quantity = available_quantity - v_input.quantity,
        updated_at = now()
    where id = v_batch.id
      and pharmacy_id = p_pharmacy_id
      and available_quantity >= v_input.quantity;
    if not found then
      raise exception 'Stock changed while processing the return; retry the transaction';
    end if;
  end loop;

  select coalesce(sum(line_total), 0) into v_return_total
  from public.supplier_return_items
  where supplier_return_id = v_return_id and pharmacy_id = p_pharmacy_id;

  update public.supplier_returns
  set return_total = v_return_total
  where id = v_return_id and pharmacy_id = p_pharmacy_id;

  perform set_config('app.inventory_movement_type', '', true);
  perform set_config('app.inventory_source_type', '', true);
  perform set_config('app.inventory_source_id', '', true);
  perform set_config('app.inventory_idempotency_key', '', true);
  perform set_config('app.inventory_note', '', true);
  return v_return_id;
end;
$$;

create view public.customer_return_lookup
with (security_barrier = true)
as
select
  sale.id as sale_id,
  sale.pharmacy_id,
  sale.invoice_number,
  sale.created_at as sale_created_at,
  sale.payment_method as sale_payment_method,
  sale.currency_code as sale_currency_code,
  item.id as sale_item_id,
  item.medicine_id,
  item.batch_id,
  medicine.name as medicine_name,
  medicine.unit,
  batch.batch_number,
  batch.expiry_date,
  item.quantity as sold_quantity,
  coalesce(returned.quantity_returned, 0) as quantity_returned,
  greatest(item.quantity - coalesce(returned.quantity_returned, 0), 0)
    as returnable_quantity,
  item.unit_price,
  item.tax_rate,
  item.line_discount_amount,
  item.line_tax,
  item.line_total
from public.sales sale
join public.sale_items item
  on item.sale_id = sale.id
 and item.pharmacy_id = sale.pharmacy_id
join public.medicines medicine
  on medicine.id = item.medicine_id
 and medicine.pharmacy_id = item.pharmacy_id
join public.medicine_batches batch
  on batch.id = item.batch_id
 and batch.pharmacy_id = item.pharmacy_id
 and batch.location_id = item.location_id
 and batch.medicine_id = item.medicine_id
left join lateral (
  select sum(return_item.quantity)::integer as quantity_returned
  from public.customer_return_items return_item
  join public.customer_returns customer_return
    on customer_return.id = return_item.customer_return_id
   and customer_return.pharmacy_id = return_item.pharmacy_id
  where return_item.sale_item_id = item.id
    and return_item.pharmacy_id = item.pharmacy_id
    and customer_return.status = 'completed'
) returned on true
where sale.status = 'completed'
  and public.is_pharmacy_member(sale.pharmacy_id)
  and (
    public.is_pharmacy_admin(sale.pharmacy_id)
    or sale.cashier_id = auth.uid()
  );

revoke all on public.customer_return_lookup from public, anon, authenticated;
grant select on public.customer_return_lookup to authenticated;

create view public.customer_return_receipt_items
with (security_barrier = true)
as
select
  item.customer_return_id,
  item.pharmacy_id,
  medicine.name as medicine_name,
  batch.batch_number,
  item.quantity,
  item.unit_price,
  item.line_discount_amount,
  item.line_tax_amount,
  item.line_total,
  item.restocked
from public.customer_return_items item
join public.customer_returns customer_return
  on customer_return.id = item.customer_return_id
 and customer_return.pharmacy_id = item.pharmacy_id
join public.medicines medicine
  on medicine.id = item.medicine_id
 and medicine.pharmacy_id = item.pharmacy_id
join public.medicine_batches batch
  on batch.id = item.batch_id
 and batch.pharmacy_id = item.pharmacy_id
 and batch.location_id = item.location_id
 and batch.medicine_id = item.medicine_id
where public.is_pharmacy_member(item.pharmacy_id)
  and (
    public.is_pharmacy_admin(item.pharmacy_id)
    or customer_return.processed_by = auth.uid()
  );

revoke all on public.customer_return_receipt_items
  from public, anon, authenticated;
grant select on public.customer_return_receipt_items to authenticated;

create view public.supplier_return_receipt_items
with (security_barrier = true)
as
select
  item.supplier_return_id,
  item.pharmacy_id,
  medicine.name as medicine_name,
  batch.batch_number,
  item.quantity,
  item.unit_cost,
  item.line_total
from public.supplier_return_items item
join public.supplier_returns supplier_return
  on supplier_return.id = item.supplier_return_id
 and supplier_return.pharmacy_id = item.pharmacy_id
join public.medicines medicine
  on medicine.id = item.medicine_id
 and medicine.pharmacy_id = item.pharmacy_id
join public.medicine_batches batch
  on batch.id = item.batch_id
 and batch.pharmacy_id = item.pharmacy_id
 and batch.location_id = item.location_id
 and batch.medicine_id = item.medicine_id
where public.is_pharmacy_admin(item.pharmacy_id);

revoke all on public.supplier_return_receipt_items
  from public, anon, authenticated;
grant select on public.supplier_return_receipt_items to authenticated;

commit;
