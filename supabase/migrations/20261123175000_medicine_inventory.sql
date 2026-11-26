create unique index medicines_pharmacy_barcode_unique
  on public.medicines (pharmacy_id, lower(btrim(barcode)))
  where barcode is not null and length(btrim(barcode)) > 0;

grant insert (unit, minimum_stock)
  on public.medicines to authenticated;
grant update (unit, minimum_stock)
  on public.medicines to authenticated;

create index inventory_movements_received_quantity_idx
  on public.inventory_movements (pharmacy_id, batch_id)
  where quantity_delta > 0
    and source_type in ('purchase_order_receipt', 'manual_adjustment');

create view public.medicine_batch_management
with (security_barrier = true)
as
select
  batch.id,
  batch.pharmacy_id,
  batch.location_id,
  batch.medicine_id,
  batch.supplier_id,
  batch.batch_number,
  batch.expiry_date,
  batch.purchase_price,
  batch.selling_price,
  coalesce(received.quantity_received, 0) as quantity_received,
  batch.available_quantity,
  batch.received_at,
  medicine.name as medicine_name,
  medicine.barcode,
  medicine.generic_name,
  medicine.brand_name,
  medicine.strength,
  medicine.dosage_form,
  medicine.unit,
  medicine.minimum_stock,
  medicine.category_id,
  category.name as category_name,
  supplier.name as supplier_name,
  location.name as location_name
from public.medicine_batches batch
join public.medicines medicine
  on medicine.id = batch.medicine_id
 and medicine.pharmacy_id = batch.pharmacy_id
join public.categories category
  on category.id = medicine.category_id
 and category.pharmacy_id = medicine.pharmacy_id
join public.suppliers supplier
  on supplier.id = batch.supplier_id
 and supplier.pharmacy_id = batch.pharmacy_id
join public.locations location
  on location.id = batch.location_id
 and location.pharmacy_id = batch.pharmacy_id
left join lateral (
  select sum(movement.quantity_delta)::bigint as quantity_received
  from public.inventory_movements movement
  where movement.pharmacy_id = batch.pharmacy_id
    and movement.batch_id = batch.id
    and movement.quantity_delta > 0
    and movement.source_type in (
      'purchase_order_receipt',
      'manual_adjustment'
    )
) received on true
where public.is_pharmacy_admin(batch.pharmacy_id);

revoke all on public.medicine_batch_management
  from public, anon, authenticated;
grant select on public.medicine_batch_management to authenticated;

create view public.medicine_stock_lookup
with (security_barrier = true)
as
select
  batch.id,
  batch.pharmacy_id,
  batch.location_id,
  batch.medicine_id,
  batch.batch_number,
  batch.expiry_date,
  batch.selling_price,
  batch.available_quantity,
  batch.received_at,
  medicine.name as medicine_name,
  medicine.barcode,
  medicine.generic_name,
  medicine.brand_name,
  medicine.strength,
  medicine.dosage_form,
  medicine.unit,
  medicine.category_id,
  category.name as category_name,
  location.name as location_name
from public.medicine_batches batch
join public.medicines medicine
  on medicine.id = batch.medicine_id
 and medicine.pharmacy_id = batch.pharmacy_id
join public.categories category
  on category.id = medicine.category_id
 and category.pharmacy_id = medicine.pharmacy_id
join public.locations location
  on location.id = batch.location_id
 and location.pharmacy_id = batch.pharmacy_id
where public.is_pharmacy_member(batch.pharmacy_id)
  and medicine.is_active
  and batch.available_quantity > 0
    and batch.expiry_date >= (
    now() at time zone (
      select p.time_zone
      from public.pharmacies p
      where p.id = batch.pharmacy_id
    )
  )::date;

revoke all on public.medicine_stock_lookup
  from public, anon, authenticated;
grant select on public.medicine_stock_lookup to authenticated;
