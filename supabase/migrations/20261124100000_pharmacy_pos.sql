begin;

alter table public.sales
  add column invoice_number text,
  add column discount_rate numeric(5, 2) not null default 0
    check (discount_rate between 0 and 100),
  add column discount_amount numeric(14, 2) not null default 0
    check (discount_amount >= 0);

update public.sales
set invoice_number = 'LEGACY-' || replace(id::text, '-', '')
where invoice_number is null;

alter table public.sales
  alter column invoice_number set not null,
  add constraint sales_pharmacy_invoice_number_unique
    unique (pharmacy_id, invoice_number);

alter table public.sale_items
  drop column line_tax,
  drop column line_total,
  add column line_discount_amount numeric(14, 2) not null default 0
    check (line_discount_amount >= 0 and line_discount_amount <= line_subtotal),
  add column line_tax numeric(14, 2) generated always as
    (round(
      (round(quantity::numeric * unit_price, 2) - line_discount_amount)
        * tax_rate / 100,
      2
    )) stored,
  add column line_total numeric(14, 2) generated always as
    (
      round(quantity::numeric * unit_price, 2) - line_discount_amount
      + round(
          (round(quantity::numeric * unit_price, 2) - line_discount_amount)
            * tax_rate / 100,
          2
        )
    ) stored;

create sequence public.sale_invoice_number_seq;

drop function public.post_sale(
  uuid, uuid, uuid, public.payment_method, uuid, jsonb
);

create function public.post_sale(
  p_pharmacy_id uuid,
  p_location_id uuid,
  p_customer_id uuid,
  p_payment_method public.payment_method,
  p_idempotency_key uuid,
  p_items jsonb,
  p_discount_rate numeric
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_actor_id uuid := auth.uid();
  v_sale_id uuid;
  v_currency_code text;
  v_time_zone text;
  v_invoice_number text;
  v_invoice_sequence text;
  v_item record;
  v_batch public.medicine_batches%rowtype;
  v_tax_rate numeric(5, 2);
  v_remaining integer;
  v_take integer;
  v_subtotal numeric(14, 2);
  v_discount_amount numeric(14, 2);
  v_tax_amount numeric(14, 2);
  v_existing_cashier uuid;
begin
  if v_actor_id is null or not public.is_pharmacy_member(p_pharmacy_id) then
    raise exception 'Active pharmacy membership is required';
  end if;
  if p_idempotency_key is null then
    raise exception 'An idempotency key is required';
  end if;
  if p_discount_rate is null
    or p_discount_rate < 0
    or p_discount_rate > 100
    or p_discount_rate <> round(p_discount_rate, 2)
  then
    raise exception 'Discount rate must be between 0 and 100 with at most two decimal places';
  end if;

  select id, cashier_id into v_sale_id, v_existing_cashier
  from public.sales
  where pharmacy_id = p_pharmacy_id
    and idempotency_key = p_idempotency_key;
  if found then
    if v_existing_cashier is distinct from v_actor_id then
      raise exception 'Idempotency key already belongs to another user';
    end if;
    return v_sale_id;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) = 0
    or jsonb_array_length(p_items) > 100
  then
    raise exception 'A sale must contain between 1 and 100 lines';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as x(medicine_id uuid, quantity integer)
    where x.medicine_id is null or x.quantity is null or x.quantity <= 0
  ) then
    raise exception 'Each sale line requires a medicine and positive quantity';
  end if;

  select currency_code, time_zone into v_currency_code, v_time_zone
  from public.pharmacies
  where id = p_pharmacy_id and is_active;
  if not found then
    raise exception 'Active pharmacy not found';
  end if;
  if not exists (
    select 1 from public.locations
    where id = p_location_id and pharmacy_id = p_pharmacy_id and is_active
  ) then
    raise exception 'Active location not found in this pharmacy';
  end if;
  if p_customer_id is not null and not exists (
    select 1 from public.customers
    where id = p_customer_id
      and pharmacy_id = p_pharmacy_id
      and is_active
  ) then
    raise exception 'Active customer not found in this pharmacy';
  end if;

  v_invoice_sequence := nextval('public.sale_invoice_number_seq')::text;
  v_invoice_number := 'MF-' ||
    to_char((now() at time zone v_time_zone)::date, 'YYYYMMDD') || '-' ||
    case
      when length(v_invoice_sequence) < 8 then lpad(v_invoice_sequence, 8, '0')
      else v_invoice_sequence
    end;

  insert into public.sales (
    pharmacy_id,
    location_id,
    customer_id,
    cashier_id,
    idempotency_key,
    payment_method,
    currency_code,
    invoice_number,
    discount_rate
  )
  values (
    p_pharmacy_id,
    p_location_id,
    p_customer_id,
    v_actor_id,
    p_idempotency_key,
    p_payment_method,
    v_currency_code,
    v_invoice_number,
    p_discount_rate
  )
  on conflict (pharmacy_id, idempotency_key) do nothing
  returning id into v_sale_id;

  if v_sale_id is null then
    select id, cashier_id into v_sale_id, v_existing_cashier
    from public.sales
    where pharmacy_id = p_pharmacy_id
      and idempotency_key = p_idempotency_key;
    if v_existing_cashier is distinct from v_actor_id then
      raise exception 'Idempotency key already belongs to another user';
    end if;
    return v_sale_id;
  end if;

  for v_item in
    select x.medicine_id, sum(x.quantity)::integer as quantity
    from jsonb_to_recordset(p_items) as x(medicine_id uuid, quantity integer)
    group by x.medicine_id
    order by x.medicine_id
  loop
    select tax_rate into v_tax_rate
    from public.medicines
    where id = v_item.medicine_id
      and pharmacy_id = p_pharmacy_id
      and is_active;
    if not found then
      raise exception 'Active medicine % not found in this pharmacy', v_item.medicine_id;
    end if;

    v_remaining := v_item.quantity;
    while v_remaining > 0 loop
      select * into v_batch
      from public.medicine_batches b
      where b.pharmacy_id = p_pharmacy_id
        and b.location_id = p_location_id
        and b.medicine_id = v_item.medicine_id
        and b.expiry_date >= (now() at time zone v_time_zone)::date
        and b.available_quantity > 0
      order by b.expiry_date, b.received_at, b.id
      limit 1
      for update;

      if not found then
        exit;
      end if;

      v_take := least(v_remaining, v_batch.available_quantity);
      perform set_config('app.inventory_movement_type', 'sale', true);
      perform set_config('app.inventory_source_type', 'sale', true);
      perform set_config('app.inventory_source_id', v_sale_id::text, true);
      perform set_config('app.inventory_idempotency_key', '', true);
      perform set_config('app.inventory_note', 'Point-of-sale transaction', true);

      update public.medicine_batches
      set available_quantity = available_quantity - v_take,
          updated_at = now()
      where id = v_batch.id
        and pharmacy_id = p_pharmacy_id
        and available_quantity >= v_take;
      if not found then
        raise exception 'Stock changed while posting the sale; retry the transaction';
      end if;

      insert into public.sale_items (
        pharmacy_id,
        location_id,
        sale_id,
        medicine_id,
        batch_id,
        quantity,
        unit_price,
        tax_rate
      )
      values (
        p_pharmacy_id,
        p_location_id,
        v_sale_id,
        v_item.medicine_id,
        v_batch.id,
        v_take,
        v_batch.selling_price,
        v_tax_rate
      );
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'Insufficient unexpired stock for medicine %', v_item.medicine_id;
    end if;
  end loop;

  update public.sale_items
  set line_discount_amount = round(line_subtotal * p_discount_rate / 100, 2)
  where sale_id = v_sale_id and pharmacy_id = p_pharmacy_id;

  select
    coalesce(sum(line_subtotal - line_discount_amount), 0),
    coalesce(sum(line_discount_amount), 0),
    coalesce(sum(line_tax), 0)
  into v_subtotal, v_discount_amount, v_tax_amount
  from public.sale_items
  where sale_id = v_sale_id and pharmacy_id = p_pharmacy_id;

  update public.sales
  set subtotal = v_subtotal,
      discount_amount = v_discount_amount,
      tax_amount = v_tax_amount,
      total_amount = v_subtotal + v_tax_amount
  where id = v_sale_id and pharmacy_id = p_pharmacy_id;

  perform set_config('app.inventory_movement_type', '', true);
  perform set_config('app.inventory_source_type', '', true);
  perform set_config('app.inventory_source_id', '', true);
  perform set_config('app.inventory_idempotency_key', '', true);
  perform set_config('app.inventory_note', '', true);
  return v_sale_id;
end;
$$;

revoke all on function public.post_sale(
  uuid, uuid, uuid, public.payment_method, uuid, jsonb, numeric
) from public, anon, authenticated;
grant execute on function public.post_sale(
  uuid, uuid, uuid, public.payment_method, uuid, jsonb, numeric
) to authenticated;

create view public.sale_receipt_items
with (security_barrier = true)
as
select
  item.sale_id,
  item.pharmacy_id,
  item.id as sale_item_id,
  medicine.name as medicine_name,
  batch.batch_number,
  item.quantity,
  item.unit_price,
  item.line_discount_amount,
  item.line_tax,
  item.line_total
from public.sale_items item
join public.sales sale
  on sale.id = item.sale_id
 and sale.pharmacy_id = item.pharmacy_id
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
    or sale.cashier_id = auth.uid()
  );

revoke all on public.sale_receipt_items from public, anon, authenticated;
grant select on public.sale_receipt_items to authenticated;

commit;
