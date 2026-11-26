alter table public.suppliers
  add column company text;

grant insert (company)
  on public.suppliers to authenticated;
grant update (company)
  on public.suppliers to authenticated;

create sequence public.purchase_order_number_seq;
revoke all on sequence public.purchase_order_number_seq
  from public, anon, authenticated;

create function public.create_purchase_order(
  p_pharmacy_id uuid,
  p_location_id uuid,
  p_supplier_id uuid,
  p_expected_delivery_date date,
  p_notes text,
  p_items jsonb,
  p_submit boolean
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_order_id uuid;
  v_order_number text;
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
  if p_submit is null then
    raise exception 'A purchase order submission choice is required';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Purchase order lines must be a JSON array';
  end if;
  if jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'A purchase order must contain between 1 and 100 lines';
  end if;

  select time_zone into v_timezone
  from public.pharmacies
  where id = p_pharmacy_id;
  if p_expected_delivery_date is null
    or p_expected_delivery_date < (now() at time zone v_timezone)::date
  then
    raise exception 'Expected delivery date must be today or later';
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

  for v_item in
    select *
    from jsonb_to_recordset(p_items) as x(
      medicine_id uuid,
      ordered_quantity integer,
      unit_cost numeric
    )
  loop
    if v_item.medicine_id is null
      or v_item.ordered_quantity is null
      or v_item.ordered_quantity <= 0
      or v_item.unit_cost is null
      or v_item.unit_cost < 0
    then
      raise exception 'Each purchase order line requires a medicine, positive quantity, and valid unit cost';
    end if;
    if not exists (
      select 1 from public.medicines
      where id = v_item.medicine_id
        and pharmacy_id = p_pharmacy_id
        and is_active
    ) then
      raise exception 'An active medicine was not found in this pharmacy';
    end if;
  end loop;

  if exists (
    select x.medicine_id
    from jsonb_to_recordset(p_items) as x(
      medicine_id uuid,
      ordered_quantity integer,
      unit_cost numeric
    )
    group by x.medicine_id
    having count(*) > 1
  ) then
    raise exception 'A medicine may appear only once per purchase order';
  end if;

  v_order_number := 'PO-' || nextval('public.purchase_order_number_seq')::text;
  insert into public.purchase_orders (
    pharmacy_id,
    location_id,
    supplier_id,
    order_number,
    status,
    expected_delivery_date,
    notes,
    created_by
  )
  values (
    p_pharmacy_id,
    p_location_id,
    p_supplier_id,
    v_order_number,
    'draft',
    p_expected_delivery_date,
    nullif(left(btrim(coalesce(p_notes, '')), 2000), ''),
    auth.uid()
  )
  returning id into v_order_id;

  insert into public.purchase_order_items (
    pharmacy_id,
    purchase_order_id,
    medicine_id,
    ordered_quantity,
    unit_cost
  )
  select
    p_pharmacy_id,
    v_order_id,
    x.medicine_id,
    x.ordered_quantity,
    x.unit_cost
  from jsonb_to_recordset(p_items) as x(
    medicine_id uuid,
    ordered_quantity integer,
    unit_cost numeric
  );

  if p_submit then
    update public.purchase_orders
    set status = 'submitted'
    where id = v_order_id and pharmacy_id = p_pharmacy_id;
  end if;

  return v_order_id;
end;
$$;

revoke all on function public.create_purchase_order(
  uuid, uuid, uuid, date, text, jsonb, boolean
) from public, anon, authenticated;
grant execute on function public.create_purchase_order(
  uuid, uuid, uuid, date, text, jsonb, boolean
) to authenticated;
