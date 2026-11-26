alter table public.invoice_scans
  add column reconciled_at timestamptz,
  add column reconciliation_data jsonb
    check (
      reconciliation_data is null
      or jsonb_typeof(reconciliation_data) = 'object'
    );

alter table public.purchase_order_receipts
  add column supplier_invoice_id uuid,
  add constraint purchase_order_receipts_supplier_invoice_fk
    foreign key (supplier_invoice_id, pharmacy_id)
    references public.supplier_invoices (id, pharmacy_id)
    on delete restrict;

create unique index purchase_order_receipts_invoice_order_uidx
  on public.purchase_order_receipts (supplier_invoice_id, purchase_order_id)
  where supplier_invoice_id is not null;

revoke all on function public.confirm_supplier_invoice(
  uuid, uuid, uuid, uuid, text, date, text, jsonb
) from public, anon, authenticated;

create function public.confirm_reconciled_supplier_invoice(
  p_pharmacy_id uuid,
  p_scan_id uuid,
  p_supplier_id uuid,
  p_location_id uuid,
  p_invoice_number text,
  p_invoice_date date,
  p_currency_code text,
  p_items jsonb,
  p_reconciliation jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_scan public.invoice_scans%rowtype;
  v_invoice_id uuid;
  v_invoice_item record;
  v_reconciliation_item jsonb;
  v_allocation jsonb;
  v_order_item record;
  v_order_id uuid;
  v_receipt_id uuid;
  v_batch_id uuid;
  v_index integer;
  v_allocated_quantity bigint;
  v_candidate_remaining bigint;
  v_unmatched_quantity integer;
  v_excess_quantity integer;
  v_approve_unmatched boolean;
  v_approve_excess boolean;
  v_touched_orders uuid[] := array[]::uuid[];
  v_all_received boolean;
  v_allocation_total record;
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
    if v_scan.reconciled_at is null then
      raise exception 'Invoice was already confirmed without reconciliation';
    end if;
    return v_scan.supplier_invoice_id;
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_typeof(p_reconciliation) is distinct from 'object'
  then
    raise exception 'Invoice reconciliation data is invalid';
  end if;
  if jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 100 then
    raise exception 'Invoice reconciliation data is invalid';
  end if;
  if jsonb_typeof(p_reconciliation->'items') is distinct from 'array' then
    raise exception 'Invoice reconciliation data is invalid';
  end if;
  if jsonb_array_length(p_reconciliation->'items') <> jsonb_array_length(p_items)
    or octet_length(p_reconciliation::text) > 1048576
  then
    raise exception 'Invoice reconciliation data is invalid';
  end if;
  if (p_reconciliation->>'supplier_id')::uuid is distinct from p_supplier_id
    or (p_reconciliation->>'location_id')::uuid is distinct from p_location_id
    or jsonb_typeof(p_reconciliation->'approve_unmatched') is distinct from 'boolean'
    or jsonb_typeof(p_reconciliation->'approve_excess') is distinct from 'boolean'
  then
    raise exception 'Reconciliation is stale; reconcile the invoice again';
  end if;
  v_approve_unmatched := (p_reconciliation->>'approve_unmatched')::boolean;
  v_approve_excess := (p_reconciliation->>'approve_excess')::boolean;

  for v_index in 0..jsonb_array_length(p_reconciliation->'items') - 1
  loop
    v_reconciliation_item := p_reconciliation->'items'->v_index;
    if jsonb_typeof(v_reconciliation_item->'allocations') is distinct from 'array'
      or jsonb_typeof(v_reconciliation_item->'unmatched_quantity') is distinct from 'number'
      or jsonb_typeof(v_reconciliation_item->'excess_quantity') is distinct from 'number'
      or (v_reconciliation_item->>'unmatched_quantity') !~ '^[0-9]+$'
      or (v_reconciliation_item->>'excess_quantity') !~ '^[0-9]+$'
    then
      raise exception 'Invoice reconciliation quantities are invalid';
    end if;

    for v_allocation in
      select value
      from jsonb_array_elements(v_reconciliation_item->'allocations')
    loop
      if jsonb_typeof(v_allocation->'purchase_order_item_id') is distinct from 'string'
        or (v_allocation->>'purchase_order_item_id')
          !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        or jsonb_typeof(v_allocation->'quantity') is distinct from 'number'
        or (v_allocation->>'quantity') !~ '^[1-9][0-9]*$'
      then
        raise exception 'Invoice purchase order allocations are invalid';
      end if;
    end loop;
  end loop;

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

  for v_order_id in
    select distinct po.id
    from jsonb_array_elements(p_reconciliation->'items') as rec(value)
    cross join lateral jsonb_array_elements(rec.value->'allocations') as allocation(value)
    join public.purchase_order_items poi
      on poi.id = (allocation.value->>'purchase_order_item_id')::uuid
    join public.purchase_orders po
      on po.id = poi.purchase_order_id
      and po.pharmacy_id = poi.pharmacy_id
    where po.pharmacy_id = p_pharmacy_id
    order by po.id
  loop
    perform 1
    from public.purchase_orders
    where id = v_order_id and pharmacy_id = p_pharmacy_id
    for update;
  end loop;

  perform poi.id
  from public.purchase_order_items poi
  where poi.id in (
    select (allocation.value->>'purchase_order_item_id')::uuid
    from jsonb_array_elements(p_reconciliation->'items') as rec(value)
    cross join lateral jsonb_array_elements(rec.value->'allocations') as allocation(value)
  )
    and poi.pharmacy_id = p_pharmacy_id
  order by poi.id
  for update;

  for v_allocation_total in
    select
      (allocation.value->>'purchase_order_item_id')::uuid as item_id,
      sum((allocation.value->>'quantity')::bigint) as quantity
    from jsonb_array_elements(p_reconciliation->'items') as rec(value)
    cross join lateral jsonb_array_elements(rec.value->'allocations') as allocation(value)
    group by (allocation.value->>'purchase_order_item_id')::uuid
    order by (allocation.value->>'purchase_order_item_id')::uuid
  loop
    select poi.ordered_quantity, poi.received_quantity
      into v_order_item
    from public.purchase_order_items poi
    where poi.id = v_allocation_total.item_id
      and poi.pharmacy_id = p_pharmacy_id;
    if not found
      or v_allocation_total.quantity >
        v_order_item.ordered_quantity - v_order_item.received_quantity
    then
      raise exception 'Reconciliation is stale; purchase order quantities changed';
    end if;
  end loop;

  for v_index in 1..jsonb_array_length(p_items)
  loop
    select * into v_invoice_item
    from jsonb_to_record(p_items->(v_index - 1)) as item(
      medicine_id uuid,
      medicine_name text,
      generic_name text,
      category_suggestion text,
      batch_number text,
      expiry_date date,
      quantity integer,
      trade_price numeric,
      mrp numeric
    );
    v_reconciliation_item := p_reconciliation->'items'->(v_index - 1);
    v_unmatched_quantity := (v_reconciliation_item->>'unmatched_quantity')::integer;
    v_excess_quantity := (v_reconciliation_item->>'excess_quantity')::integer;
    select coalesce(sum(
      poi.ordered_quantity - poi.received_quantity - coalesce((
        select sum((previous_allocation.value->>'quantity')::bigint)
        from jsonb_array_elements(p_reconciliation->'items')
          with ordinality as previous_item(value, ordinality)
        cross join lateral jsonb_array_elements(previous_item.value->'allocations')
          as previous_allocation(value)
        where previous_item.ordinality < v_index
          and (previous_allocation.value->>'purchase_order_item_id')::uuid = poi.id
      ), 0)
    ), 0)
      into v_candidate_remaining
    from public.purchase_order_items poi
    join public.purchase_orders po
      on po.id = poi.purchase_order_id
      and po.pharmacy_id = poi.pharmacy_id
    where poi.pharmacy_id = p_pharmacy_id
      and poi.medicine_id = v_invoice_item.medicine_id
      and po.supplier_id = p_supplier_id
      and po.location_id = p_location_id
      and po.status in ('submitted', 'partially_received')
      and poi.received_quantity < poi.ordered_quantity;

    select coalesce(sum((allocation.value->>'quantity')::bigint), 0)
      into v_allocated_quantity
    from jsonb_array_elements(v_reconciliation_item->'allocations') as allocation(value);

    if v_invoice_item.quantity is null
      or v_invoice_item.quantity <= 0
      or v_allocated_quantity > v_invoice_item.quantity
      or v_excess_quantity::bigint <>
        greatest(v_invoice_item.quantity::bigint - v_candidate_remaining, 0)
      or v_unmatched_quantity::bigint <>
        v_invoice_item.quantity::bigint - v_allocated_quantity - v_excess_quantity
    then
      raise exception 'Reconciliation is stale; reconcile the invoice again';
    end if;
    if v_unmatched_quantity > 0 and not v_approve_unmatched then
      raise exception 'unmatched invoice quantity requires administrator approval';
    end if;
    if v_excess_quantity > 0 and not v_approve_excess then
      raise exception 'excess quantity requires administrator approval';
    end if;

    for v_allocation in
      select value
      from jsonb_array_elements(v_reconciliation_item->'allocations')
    loop
      select poi.id,
        poi.purchase_order_id,
        poi.medicine_id,
        poi.ordered_quantity,
        poi.received_quantity,
        po.status,
        po.supplier_id,
        po.location_id
        into v_order_item
      from public.purchase_order_items poi
      join public.purchase_orders po
        on po.id = poi.purchase_order_id
        and po.pharmacy_id = poi.pharmacy_id
      where poi.id = (v_allocation->>'purchase_order_item_id')::uuid
        and poi.pharmacy_id = p_pharmacy_id
      for update of poi;

      if not found
        or v_order_item.supplier_id <> p_supplier_id
        or v_order_item.location_id <> p_location_id
        or v_order_item.status not in ('submitted', 'partially_received')
        or v_order_item.medicine_id <> v_invoice_item.medicine_id
        or (v_allocation->>'quantity')::integer >
          v_order_item.ordered_quantity - v_order_item.received_quantity
      then
        raise exception 'Reconciliation is stale; purchase order line is no longer available';
      end if;
    end loop;
  end loop;

  v_invoice_id := public.confirm_supplier_invoice(
    p_pharmacy_id,
    p_scan_id,
    p_supplier_id,
    p_location_id,
    p_invoice_number,
    p_invoice_date,
    p_currency_code,
    p_items
  );

  for v_index in 1..jsonb_array_length(p_items)
  loop
    select * into v_invoice_item
    from jsonb_to_record(p_items->(v_index - 1)) as item(
      medicine_id uuid,
      medicine_name text,
      generic_name text,
      category_suggestion text,
      batch_number text,
      expiry_date date,
      quantity integer,
      trade_price numeric,
      mrp numeric
    );
    v_reconciliation_item := p_reconciliation->'items'->(v_index - 1);

    for v_allocation in
      select value
      from jsonb_array_elements(v_reconciliation_item->'allocations')
    loop
      select poi.id,
        poi.purchase_order_id,
        poi.medicine_id,
        poi.ordered_quantity,
        poi.received_quantity
        into v_order_item
      from public.purchase_order_items poi
      where poi.id = (v_allocation->>'purchase_order_item_id')::uuid
        and poi.pharmacy_id = p_pharmacy_id
      for update;

      v_order_id := v_order_item.purchase_order_id;
      if not (v_order_id = any(v_touched_orders)) then
        v_touched_orders := array_append(v_touched_orders, v_order_id);
      end if;

      select id into v_receipt_id
      from public.purchase_order_receipts
      where pharmacy_id = p_pharmacy_id
        and purchase_order_id = v_order_id
        and supplier_invoice_id = v_invoice_id;
      if not found then
        insert into public.purchase_order_receipts (
          pharmacy_id,
          purchase_order_id,
          supplier_invoice_id,
          received_by,
          idempotency_key
        )
        values (
          p_pharmacy_id,
          v_order_id,
          v_invoice_id,
          auth.uid(),
          gen_random_uuid()
        )
        returning id into v_receipt_id;
      end if;

      select id into v_batch_id
      from public.medicine_batches
      where pharmacy_id = p_pharmacy_id
        and location_id = p_location_id
        and medicine_id = v_invoice_item.medicine_id
        and supplier_id = p_supplier_id
        and lower(btrim(batch_number)) = lower(btrim(v_invoice_item.batch_number))
        and expiry_date = v_invoice_item.expiry_date
        and purchase_price = v_invoice_item.trade_price
        and selling_price = v_invoice_item.mrp;
      if not found then
        raise exception 'Reconciled invoice batch was not created';
      end if;

      insert into public.purchase_order_receipt_items (
        pharmacy_id,
        purchase_order_id,
        receipt_id,
        purchase_order_item_id,
        location_id,
        medicine_id,
        batch_id,
        quantity,
        unit_cost
      )
      values (
        p_pharmacy_id,
        v_order_id,
        v_receipt_id,
        v_order_item.id,
        p_location_id,
        v_order_item.medicine_id,
        v_batch_id,
        (v_allocation->>'quantity')::integer,
        v_invoice_item.trade_price
      );

      perform set_config('app.po_receiving', 'on', true);
      update public.purchase_order_items
      set received_quantity = received_quantity +
        (v_allocation->>'quantity')::integer
      where id = v_order_item.id
        and pharmacy_id = p_pharmacy_id;
    end loop;
  end loop;

  foreach v_order_id in array v_touched_orders
  loop
    select not exists (
      select 1
      from public.purchase_order_items
      where pharmacy_id = p_pharmacy_id
        and purchase_order_id = v_order_id
        and received_quantity < ordered_quantity
    ) into v_all_received;

    perform set_config('app.po_receiving', 'on', true);
    update public.purchase_orders
    set status = case
      when v_all_received then 'received'::public.purchase_order_status
      else 'partially_received'::public.purchase_order_status
    end
    where id = v_order_id
      and pharmacy_id = p_pharmacy_id
      and status in ('submitted', 'partially_received');
  end loop;
  perform set_config('app.po_receiving', '', true);

  update public.invoice_scans
  set reconciled_at = now(),
      reconciliation_data = p_reconciliation
  where id = p_scan_id and pharmacy_id = p_pharmacy_id;

  return v_invoice_id;
end;
$$;

revoke all on function public.confirm_reconciled_supplier_invoice(
  uuid, uuid, uuid, uuid, text, date, text, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.confirm_reconciled_supplier_invoice(
  uuid, uuid, uuid, uuid, text, date, text, jsonb, jsonb
) to authenticated;
