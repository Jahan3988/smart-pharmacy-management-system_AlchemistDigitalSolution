create or replace function public.add_stock(
  p_pharmacy_id uuid,
  p_location_id uuid,
  p_medicine_id uuid,
  p_supplier_id uuid,
  p_batch_number text,
  p_expiry_date date,
  p_purchase_price numeric,
  p_selling_price numeric,
  p_quantity integer,
  p_reason text,
  p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_batch_id uuid;
  v_existing_actor uuid;
begin
  if auth.uid() is null or not public.is_pharmacy_admin(p_pharmacy_id) then
    raise exception 'Pharmacy administrator permission is required';
  end if;
  if p_idempotency_key is null then
    raise exception 'An idempotency key is required';
  end if;
  if not exists (
    select 1 from public.pharmacies
    where id = p_pharmacy_id and is_active
  ) then
    raise exception 'Pharmacy is inactive';
  end if;
  perform pg_advisory_xact_lock(
    hashtext(p_pharmacy_id::text),
    hashtext(p_idempotency_key::text)
  );
  select batch_id, actor_id into v_batch_id, v_existing_actor
  from public.inventory_movements
  where pharmacy_id = p_pharmacy_id
    and idempotency_key = p_idempotency_key;
  if found then
    if v_existing_actor is distinct from auth.uid() then
      raise exception 'Idempotency key already belongs to another user';
    end if;
    return v_batch_id;
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Stock quantity must be greater than zero';
  end if;
  if p_expiry_date is null or p_expiry_date < current_date then
    raise exception 'New stock must not be expired';
  end if;
  if p_batch_number is null or length(btrim(p_batch_number)) = 0 then
    raise exception 'Batch number is required';
  end if;
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'A reason is required for manual stock entry';
  end if;
  if not exists (
    select 1 from public.locations
    where id = p_location_id and pharmacy_id = p_pharmacy_id and is_active
  ) then
    raise exception 'Active location not found in this pharmacy';
  end if;
  if not exists (
    select 1 from public.medicines
    where id = p_medicine_id and pharmacy_id = p_pharmacy_id and is_active
  ) then
    raise exception 'Active medicine not found in this pharmacy';
  end if;
  if not exists (
    select 1 from public.suppliers
    where id = p_supplier_id and pharmacy_id = p_pharmacy_id
      and is_active
  ) then
    raise exception 'Active supplier not found in this pharmacy';
  end if;

  perform set_config('app.inventory_movement_type', 'receipt', true);
  perform set_config('app.inventory_source_type', 'manual_adjustment', true);
  perform set_config('app.inventory_source_id', '', true);
  perform set_config('app.inventory_idempotency_key', p_idempotency_key::text, true);
  perform set_config('app.inventory_note', left(btrim(p_reason), 500), true);

  insert into public.medicine_batches as existing_batch (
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
    p_medicine_id,
    p_supplier_id,
    btrim(p_batch_number),
    p_expiry_date,
    p_purchase_price,
    p_selling_price,
    p_quantity
  )
  on conflict (pharmacy_id, location_id, medicine_id, supplier_id, batch_number)
  do update set
    available_quantity = existing_batch.available_quantity + excluded.available_quantity,
    updated_at = now()
  where existing_batch.expiry_date = excluded.expiry_date
    and existing_batch.purchase_price = excluded.purchase_price
    and existing_batch.selling_price = excluded.selling_price
  returning id into v_batch_id;

  if v_batch_id is null then
    raise exception 'Existing batch metadata does not match the submitted stock';
  end if;
  perform set_config('app.inventory_movement_type', '', true);
  perform set_config('app.inventory_source_type', '', true);
  perform set_config('app.inventory_source_id', '', true);
  perform set_config('app.inventory_idempotency_key', '', true);
  perform set_config('app.inventory_note', '', true);
  return v_batch_id;
end;
$$;
