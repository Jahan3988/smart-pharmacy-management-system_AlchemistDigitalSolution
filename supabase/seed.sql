begin;

-- Local/test-only accounts. Re-running this file is intended to be idempotent.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at, confirmed_at, is_sso_user
) values
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000001',
    'authenticated', 'authenticated', 'admin@pakpharmacy.test',
    crypt('PakPharmacy#2026', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Ayesha Khan","name":"Ayesha Khan"}'::jsonb,
    now(), now(), now(), false
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000002',
    'authenticated', 'authenticated', 'cashier@pakpharmacy.test',
    crypt('PakPharmacy#2026', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Ali Raza","name":"Ali Raza"}'::jsonb,
    now(), now(), now(), false
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000003',
    'authenticated', 'authenticated', 'admin2@pakpharmacy.test',
    crypt('PakPharmacy#2026', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Sara Ahmed","name":"Sara Ahmed"}'::jsonb,
    now(), now(), now(), false
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '10000000-0000-4000-8000-000000000004',
    'authenticated', 'authenticated', 'cashier2@pakpharmacy.test',
    crypt('PakPharmacy#2026', gen_salt('bf')),
    now(), '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Bilal Noor","name":"Bilal Noor"}'::jsonb,
    now(), now(), now(), false
  )
on conflict (id) do update set
  email = excluded.email,
  encrypted_password = excluded.encrypted_password,
  email_confirmed_at = excluded.email_confirmed_at,
  raw_app_meta_data = excluded.raw_app_meta_data,
  raw_user_meta_data = excluded.raw_user_meta_data,
  confirmed_at = excluded.confirmed_at,
  updated_at = now();

insert into auth.identities (
  provider_id, user_id, identity_data, provider,
  last_sign_in_at, created_at, updated_at
) values
  (
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '{"sub":"10000000-0000-4000-8000-000000000001","email":"admin@pakpharmacy.test"}'::jsonb,
    'email', now(), now(), now()
  ),
  (
    '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000002',
    '{"sub":"10000000-0000-4000-8000-000000000002","email":"cashier@pakpharmacy.test"}'::jsonb,
    'email', now(), now(), now()
  ),
  (
    '10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000003',
    '{"sub":"10000000-0000-4000-8000-000000000003","email":"admin2@pakpharmacy.test"}'::jsonb,
    'email', now(), now(), now()
  ),
  (
    '10000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000004',
    '{"sub":"10000000-0000-4000-8000-000000000004","email":"cashier2@pakpharmacy.test"}'::jsonb,
    'email', now(), now(), now()
  )
on conflict (provider_id, provider) do update set
  identity_data = excluded.identity_data,
  last_sign_in_at = excluded.last_sign_in_at,
  updated_at = excluded.updated_at;

insert into public.profiles (
  id, full_name, avatar_url, is_active, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000001', 'Ayesha Khan', null, true, now(), now()),
  ('10000000-0000-4000-8000-000000000002', 'Ali Raza', null, true, now(), now()),
  ('10000000-0000-4000-8000-000000000003', 'Sara Ahmed', null, true, now(), now()),
  ('10000000-0000-4000-8000-000000000004', 'Bilal Noor', null, true, now(), now())
on conflict (id) do update set
  full_name = excluded.full_name,
  avatar_url = excluded.avatar_url,
  is_active = excluded.is_active;

insert into public.pharmacies (
  id, name, currency_code, time_zone, is_active, created_at, updated_at
) values
  ('20000000-0000-4000-8000-000000000001', 'Pak Pharmacy Central', 'PKR', 'Asia/Karachi', true, now(), now()),
  ('20000000-0000-4000-8000-000000000002', 'Pak Pharmacy North', 'PKR', 'Asia/Karachi', true, now(), now())
on conflict (id) do update set
  name = excluded.name,
  currency_code = excluded.currency_code,
  time_zone = excluded.time_zone,
  is_active = excluded.is_active;

insert into public.locations (
  id, pharmacy_id, name, address, phone, is_active, created_at, updated_at
) values
  (
    '21000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'Main Branch', '12 Pharmacy Road, Lahore', '+92-300-1111111',
    true, now(), now()
  ),
  (
    '21000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    'Emergency Counter', '12 Pharmacy Road, Lahore', '+92-300-2222222',
    true, now(), now()
  ),
  (
    '21000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000002',
    'North Main', '44 North Avenue, Islamabad', '+92-300-3333333',
    true, now(), now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  name = excluded.name,
  address = excluded.address,
  phone = excluded.phone,
  is_active = excluded.is_active;

insert into public.pharmacy_memberships (
  pharmacy_id, user_id, role, is_active, created_at, updated_at
) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'admin', true, now(), now()),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'cashier', true, now(), now()),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', 'admin', true, now(), now()),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'cashier', true, now(), now())
on conflict (pharmacy_id, user_id) do update set
  role = excluded.role,
  is_active = excluded.is_active;

insert into public.categories (
  id, pharmacy_id, name, description, is_active,
  created_by, created_at, updated_at
) values
  (
    '22000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'OTC Test Category',
    'Seeded over-the-counter medicines',
    true,
    '10000000-0000-4000-8000-000000000001',
    now(), now()
  ),
  (
    '22000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    'Prescription Test Category',
    'Seeded prescription medicines',
    true,
    '10000000-0000-4000-8000-000000000003',
    now(), now()
  )
on conflict (pharmacy_id, name) do update set
  id = excluded.id,
  description = excluded.description,
  is_active = excluded.is_active,
  created_by = excluded.created_by;

insert into public.medicines (
  id, pharmacy_id, category_id, name, generic_name, brand_name,
  dosage_form, strength, barcode, tax_rate, prescription_required,
  description, is_active, created_by, created_at, updated_at,
  unit, minimum_stock
) values
  (
    '23000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '22000000-0000-4000-8000-000000000001',
    'Panadol 500mg',
    'Paracetamol',
    'Panadol',
    'Tablet',
    '500 mg',
    'SEED-PANADOL-500',
    0,
    false,
    'Seeded fever and pain relief medicine',
    true,
    '10000000-0000-4000-8000-000000000001',
    now(), now(), 'tablet', 20
  ),
  (
    '23000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    '22000000-0000-4000-8000-000000000001',
    'Vitamin C 1000mg',
    'Ascorbic acid',
    'Cebion',
    'Tablet',
    '1000 mg',
    'SEED-VITAMIN-C',
    5,
    false,
    'Seeded vitamin supplement',
    true,
    '10000000-0000-4000-8000-000000000001',
    now(), now(), 'tablet', 10
  ),
  (
    '23000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000002',
    '22000000-0000-4000-8000-000000000002',
    'Amoxicillin 250mg',
    'Amoxicillin',
    'Amoxil',
    'Capsule',
    '250 mg',
    'SEED-AMOXICILLIN',
    17,
    true,
    'Seeded antibiotic medicine',
    true,
    '10000000-0000-4000-8000-000000000003',
    now(), now(), 'capsule', 15
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  category_id = excluded.category_id,
  name = excluded.name,
  generic_name = excluded.generic_name,
  brand_name = excluded.brand_name,
  dosage_form = excluded.dosage_form,
  strength = excluded.strength,
  barcode = excluded.barcode,
  tax_rate = excluded.tax_rate,
  prescription_required = excluded.prescription_required,
  description = excluded.description,
  is_active = excluded.is_active,
  created_by = excluded.created_by,
  unit = excluded.unit,
  minimum_stock = excluded.minimum_stock;

insert into public.suppliers (
  id, pharmacy_id, name, contact_name, email, phone, address,
  tax_identifier, notes, is_active, created_by, created_at, updated_at,
  company
) values
  (
    '24000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'HealthCare Distributors',
    'Usman Tariq',
    'orders@healthcare.test',
    '+92-42-9000001',
    '15 Industrial Estate, Lahore',
    'PK-SEED-001',
    'Primary seeded supplier',
    true,
    '10000000-0000-4000-8000-000000000001',
    now(), now(),
    'HealthCare Distributors Ltd.'
  ),
  (
    '24000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    'Capital Pharma Supply',
    'Mariam Iqbal',
    'orders@capitalpharma.test',
    '+92-51-9000002',
    '22 Capital Zone, Islamabad',
    'PK-SEED-002',
    'Secondary seeded supplier',
    true,
    '10000000-0000-4000-8000-000000000003',
    now(), now(),
    'Capital Pharma Supply Ltd.'
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  name = excluded.name,
  contact_name = excluded.contact_name,
  email = excluded.email,
  phone = excluded.phone,
  address = excluded.address,
  tax_identifier = excluded.tax_identifier,
  notes = excluded.notes,
  is_active = excluded.is_active,
  created_by = excluded.created_by,
  company = excluded.company;

insert into public.customers (
  id, pharmacy_id, full_name, phone, email, notes,
  is_active, created_by, created_at, updated_at
) values
  (
    '25000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    'Hina Saleem',
    '+92-300-5555555',
    'hina@example.test',
    'Seeded walk-in customer',
    true,
    '10000000-0000-4000-8000-000000000002',
    now(), now()
  ),
  (
    '25000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    'Omar Farooq',
    '+92-300-6666666',
    'omar@example.test',
    'Seeded north-branch customer',
    true,
    '10000000-0000-4000-8000-000000000004',
    now(), now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  full_name = excluded.full_name,
  phone = excluded.phone,
  email = excluded.email,
  notes = excluded.notes,
  is_active = excluded.is_active,
  created_by = excluded.created_by;

insert into public.medicine_batches (
  id, pharmacy_id, location_id, medicine_id, supplier_id,
  batch_number, expiry_date, purchase_price, selling_price,
  available_quantity, received_at, created_at, updated_at
) values
  (
    '26000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '24000000-0000-4000-8000-000000000001',
    'PAN-2026-A',
    (current_date + interval '300 days')::date,
    120,
    180,
    0,
    now(), now(), now()
  ),
  (
    '26000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000002',
    '24000000-0000-4000-8000-000000000001',
    'VIT-C-2026-A',
    (current_date + interval '420 days')::date,
    300,
    450,
    0,
    now(), now(), now()
  ),
  (
    '26000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000002',
    '21000000-0000-4000-8000-000000000003',
    '23000000-0000-4000-8000-000000000003',
    '24000000-0000-4000-8000-000000000002',
    'AMOX-2026-A',
    (current_date + interval '540 days')::date,
    500,
    700,
    0,
    now(), now(), now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  medicine_id = excluded.medicine_id,
  supplier_id = excluded.supplier_id,
  batch_number = excluded.batch_number,
  expiry_date = excluded.expiry_date,
  purchase_price = excluded.purchase_price,
  selling_price = excluded.selling_price,
  available_quantity = 0,
  received_at = excluded.received_at;

select set_config('app.inventory_movement_type', 'receipt', false);
select set_config('app.inventory_source_type', 'manual_adjustment', false);
select set_config('app.inventory_source_id', '', false);
select set_config('app.inventory_idempotency_key', '30000000-0000-4000-8000-000000000001', false);
select set_config('app.inventory_note', 'Seed batch opening stock', false);

update public.medicine_batches
set available_quantity = 100
where id = '26000000-0000-4000-8000-000000000001';

select set_config('app.inventory_idempotency_key', '30000000-0000-4000-8000-000000000002', false);
update public.medicine_batches
set available_quantity = 50
where id = '26000000-0000-4000-8000-000000000002';

select set_config('app.inventory_idempotency_key', '30000000-0000-4000-8000-000000000003', false);
update public.medicine_batches
set available_quantity = 60
where id = '26000000-0000-4000-8000-000000000003';

insert into public.purchase_orders (
  id, pharmacy_id, location_id, supplier_id, order_number,
  status, expected_delivery_date, notes, subtotal,
  created_by, created_at, updated_at
) values
  (
    '27000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '24000000-0000-4000-8000-000000000001',
    'PO-SEED-2026-001',
    'draft',
    (current_date + interval '14 days')::date,
    'Seed purchase order',
    0,
    '10000000-0000-4000-8000-000000000001',
    now(), now()
  ),
  (
    '27000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '21000000-0000-4000-8000-000000000003',
    '24000000-0000-4000-8000-000000000002',
    'PO-SEED-2026-002',
    'draft',
    (current_date + interval '10 days')::date,
    'Seed north-branch purchase order',
    0,
    '10000000-0000-4000-8000-000000000003',
    now(), now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  supplier_id = excluded.supplier_id,
  order_number = excluded.order_number,
  expected_delivery_date = excluded.expected_delivery_date,
  notes = excluded.notes,
  subtotal = excluded.subtotal,
  created_by = excluded.created_by;

insert into public.purchase_order_items (
  id, pharmacy_id, purchase_order_id, medicine_id,
  ordered_quantity, received_quantity, unit_cost, notes,
  created_at, updated_at
) values
  (
    '27100000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '27000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    100, 0, 120,
    'Seeded Panadol line',
    now(), now()
  ),
  (
    '27100000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '27000000-0000-4000-8000-000000000002',
    '23000000-0000-4000-8000-000000000003',
    60, 0, 500,
    'Seeded Amoxicillin line',
    now(), now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  purchase_order_id = excluded.purchase_order_id,
  medicine_id = excluded.medicine_id,
  ordered_quantity = excluded.ordered_quantity,
  unit_cost = excluded.unit_cost,
  notes = excluded.notes;

insert into public.purchase_order_receipts (
  id, pharmacy_id, purchase_order_id, received_by,
  idempotency_key, created_at
) values
  (
    '28000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '27000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '28000000-0000-4000-8000-000000000011',
    now()
  ),
  (
    '28000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '27000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    '28000000-0000-4000-8000-000000000012',
    now()
  )
on conflict (pharmacy_id, idempotency_key) do update set
  purchase_order_id = excluded.purchase_order_id,
  received_by = excluded.received_by;

insert into public.purchase_order_receipt_items (
  id, pharmacy_id, purchase_order_id, receipt_id,
  purchase_order_item_id, location_id, medicine_id, batch_id,
  quantity, unit_cost, created_at
) values
  (
    '28100000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '27000000-0000-4000-8000-000000000001',
    '28000000-0000-4000-8000-000000000001',
    '27100000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    100, 120, now()
  ),
  (
    '28100000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '27000000-0000-4000-8000-000000000002',
    '28000000-0000-4000-8000-000000000002',
    '27100000-0000-4000-8000-000000000002',
    '21000000-0000-4000-8000-000000000003',
    '23000000-0000-4000-8000-000000000003',
    '26000000-0000-4000-8000-000000000003',
    60, 500, now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  purchase_order_id = excluded.purchase_order_id,
  receipt_id = excluded.receipt_id,
  purchase_order_item_id = excluded.purchase_order_item_id,
  location_id = excluded.location_id,
  medicine_id = excluded.medicine_id,
  batch_id = excluded.batch_id,
  quantity = excluded.quantity,
  unit_cost = excluded.unit_cost;

select set_config('app.po_receiving', 'on', false);

update public.purchase_orders
set status = 'submitted'
where id in (
  '27000000-0000-4000-8000-000000000001',
  '27000000-0000-4000-8000-000000000002'
) and status = 'draft';

select set_config('app.po_receiving', 'on', false);

update public.purchase_order_items
set received_quantity = 100
where id = '27100000-0000-4000-8000-000000000001'
  and received_quantity = 0
  and exists (
    select 1
    from public.purchase_orders po
    where po.id = '27000000-0000-4000-8000-000000000001'
      and po.status = 'submitted'
  );

update public.purchase_order_items
set received_quantity = 60
where id = '27100000-0000-4000-8000-000000000002'
  and received_quantity = 0
  and exists (
    select 1
    from public.purchase_orders po
    where po.id = '27000000-0000-4000-8000-000000000002'
      and po.status = 'submitted'
  );

update public.purchase_orders
set status = 'received'
where id in (
  '27000000-0000-4000-8000-000000000001',
  '27000000-0000-4000-8000-000000000002'
) and status = 'submitted';

insert into public.supplier_invoices (
  id, pharmacy_id, supplier_id, purchase_order_id,
  invoice_number, invoice_date, status, currency_code,
  subtotal, tax_amount, total_amount, notes,
  created_by, created_at, updated_at,
  storage_path
) values
  (
    '29000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '24000000-0000-4000-8000-000000000001',
    '27000000-0000-4000-8000-000000000001',
    'INV-SEED-2026-001',
    current_date,
    'draft',
    'PKR',
    12000,
    0,
    12000,
    'Seeded supplier invoice',
    '10000000-0000-4000-8000-000000000001',
    now(), now(),
    'supplier-invoices/seed-invoice-001.pdf'
  ),
  (
    '29000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '24000000-0000-4000-8000-000000000002',
    '27000000-0000-4000-8000-000000000002',
    'INV-SEED-2026-002',
    current_date,
    'draft',
    'PKR',
    30000,
    5100,
    35100,
    'Seeded north-branch supplier invoice',
    '10000000-0000-4000-8000-000000000003',
    now(), now(),
    'supplier-invoices/seed-invoice-002.pdf'
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  supplier_id = excluded.supplier_id,
  purchase_order_id = excluded.purchase_order_id,
  invoice_number = excluded.invoice_number,
  invoice_date = excluded.invoice_date,
  currency_code = excluded.currency_code,
  subtotal = excluded.subtotal,
  tax_amount = excluded.tax_amount,
  total_amount = excluded.total_amount,
  notes = excluded.notes,
  created_by = excluded.created_by,
  storage_path = excluded.storage_path;

insert into public.supplier_invoice_items (
  id, pharmacy_id, supplier_invoice_id, medicine_id,
  quantity, unit_cost, tax_rate, created_at,
  batch_number, expiry_date, selling_price,
  generic_name, category_suggestion
) values
  (
    '29100000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '29000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    100, 120, 0, now(),
    'PAN-2026-A',
    (current_date + interval '300 days')::date,
    180,
    'Paracetamol',
    'OTC Test Category'
  ),
  (
    '29100000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '29000000-0000-4000-8000-000000000002',
    '23000000-0000-4000-8000-000000000003',
    60, 500, 17, now(),
    'AMOX-2026-A',
    (current_date + interval '540 days')::date,
    700,
    'Amoxicillin',
    'Prescription Test Category'
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  supplier_invoice_id = excluded.supplier_invoice_id,
  medicine_id = excluded.medicine_id,
  quantity = excluded.quantity,
  unit_cost = excluded.unit_cost,
  tax_rate = excluded.tax_rate,
  batch_number = excluded.batch_number,
  expiry_date = excluded.expiry_date,
  selling_price = excluded.selling_price,
  generic_name = excluded.generic_name,
  category_suggestion = excluded.category_suggestion;

update public.supplier_invoices
set status = 'verified'
where id in (
  '29000000-0000-4000-8000-000000000001',
  '29000000-0000-4000-8000-000000000002'
) and status = 'draft';

update public.supplier_invoices
set status = 'paid'
where id in (
  '29000000-0000-4000-8000-000000000001',
  '29000000-0000-4000-8000-000000000002'
) and status = 'verified';

update public.purchase_order_receipts
set supplier_invoice_id = '29000000-0000-4000-8000-000000000001'
where id = '28000000-0000-4000-8000-000000000001';

update public.purchase_order_receipts
set supplier_invoice_id = '29000000-0000-4000-8000-000000000002'
where id = '28000000-0000-4000-8000-000000000002';

insert into public.sales (
  id, pharmacy_id, location_id, customer_id, cashier_id,
  idempotency_key, status, payment_method, subtotal, tax_amount,
  total_amount, currency_code, created_at,
  invoice_number, discount_rate, discount_amount
) values
  (
    '2a000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '25000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    '2a000000-0000-4000-8000-000000000011',
    'completed',
    'cash',
    350,
    17.5,
    367.5,
    'PKR',
    now(),
    'POS-SEED-2026-001',
    5,
    10
  ),
  (
    '2a000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '21000000-0000-4000-8000-000000000003',
    '25000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000004',
    '2a000000-0000-4000-8000-000000000012',
    'completed',
    'card',
    1400,
    238,
    1638,
    'PKR',
    now(),
    'POS-SEED-2026-002',
    0,
    0
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  customer_id = excluded.customer_id,
  cashier_id = excluded.cashier_id,
  status = excluded.status,
  payment_method = excluded.payment_method,
  subtotal = excluded.subtotal,
  tax_amount = excluded.tax_amount,
  total_amount = excluded.total_amount,
  currency_code = excluded.currency_code,
  invoice_number = excluded.invoice_number,
  discount_rate = excluded.discount_rate,
  discount_amount = excluded.discount_amount;

insert into public.sale_items (
  id, pharmacy_id, location_id, sale_id, medicine_id, batch_id,
  quantity, unit_price, tax_rate, created_at,
  line_discount_amount
) values
  (
    '2a100000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '2a000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    2, 180, 5, now(), 10
  ),
  (
    '2a100000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '2a000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000002',
    '26000000-0000-4000-8000-000000000002',
    1, 450, 5, now(), 0
  ),
  (
    '2a100000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000002',
    '21000000-0000-4000-8000-000000000003',
    '2a000000-0000-4000-8000-000000000002',
    '23000000-0000-4000-8000-000000000003',
    '26000000-0000-4000-8000-000000000003',
    2, 700, 17, now(), 0
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  sale_id = excluded.sale_id,
  medicine_id = excluded.medicine_id,
  batch_id = excluded.batch_id,
  quantity = excluded.quantity,
  unit_price = excluded.unit_price,
  tax_rate = excluded.tax_rate,
  line_discount_amount = excluded.line_discount_amount;

insert into public.customer_returns (
  id, pharmacy_id, location_id, sale_id, processed_by,
  idempotency_key, status, refund_method, currency_code,
  refund_total, reason, created_at, return_number
) values
  (
    '2b000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '2a000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    '2b000000-0000-4000-8000-000000000011',
    'completed',
    'cash',
    'PKR',
    189,
    'Seeded customer return',
    now(),
    'CR-SEED-2026-001'
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  sale_id = excluded.sale_id,
  processed_by = excluded.processed_by,
  status = excluded.status,
  refund_method = excluded.refund_method,
  currency_code = excluded.currency_code,
  refund_total = excluded.refund_total,
  reason = excluded.reason,
  return_number = excluded.return_number;

insert into public.customer_return_items (
  id, pharmacy_id, location_id, customer_return_id,
  sale_item_id, medicine_id, batch_id, quantity,
  unit_price, tax_rate, restocked,
  line_discount_amount, line_tax_amount, created_at
) values
  (
    '2b100000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '2b000000-0000-4000-8000-000000000001',
    '2a100000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    1, 180, 5, true, 5, 8.75, now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  customer_return_id = excluded.customer_return_id,
  sale_item_id = excluded.sale_item_id,
  medicine_id = excluded.medicine_id,
  batch_id = excluded.batch_id,
  quantity = excluded.quantity,
  unit_price = excluded.unit_price,
  tax_rate = excluded.tax_rate,
  restocked = excluded.restocked,
  line_discount_amount = excluded.line_discount_amount,
  line_tax_amount = excluded.line_tax_amount;

insert into public.supplier_returns (
  id, pharmacy_id, location_id, supplier_id, processed_by,
  idempotency_key, status, currency_code, return_total,
  reason, created_at, return_number
) values
  (
    '2c000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '24000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    '2c000000-0000-4000-8000-000000000011',
    'completed',
    'PKR',
    600,
    'Seeded damaged stock return',
    now(),
    'SR-SEED-2026-001'
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  supplier_id = excluded.supplier_id,
  processed_by = excluded.processed_by,
  status = excluded.status,
  currency_code = excluded.currency_code,
  return_total = excluded.return_total,
  reason = excluded.reason,
  return_number = excluded.return_number;

insert into public.supplier_return_items (
  id, pharmacy_id, location_id, supplier_return_id,
  medicine_id, batch_id, quantity, unit_cost, created_at
) values
  (
    '2c100000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '2c000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    5, 120, now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  supplier_return_id = excluded.supplier_return_id,
  medicine_id = excluded.medicine_id,
  batch_id = excluded.batch_id,
  quantity = excluded.quantity,
  unit_cost = excluded.unit_cost;

insert into public.inventory_movements (
  id, pharmacy_id, location_id, medicine_id, batch_id,
  movement_type, quantity_delta, unit_cost, unit_selling_price,
  source_type, source_id, idempotency_key, note, actor_id, created_at
) values
  (
    '2d000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    'receipt', 100, 120, 180,
    'purchase_order_receipt',
    '28000000-0000-4000-8000-000000000001',
    '2d000000-0000-4000-8000-000000000011',
    'Seed purchase receipt',
    '10000000-0000-4000-8000-000000000001',
    now()
  ),
  (
    '2d000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    'sale', -2, 120, 180,
    'sale',
    '2a000000-0000-4000-8000-000000000001',
    '2d000000-0000-4000-8000-000000000012',
    'Seed POS sale',
    '10000000-0000-4000-8000-000000000002',
    now()
  ),
  (
    '2d000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    'customer_return', 1, 120, 180,
    'customer_return',
    '2b000000-0000-4000-8000-000000000001',
    '2d000000-0000-4000-8000-000000000013',
    'Seed customer restock',
    '10000000-0000-4000-8000-000000000002',
    now()
  ),
  (
    '2d000000-0000-4000-8000-000000000004',
    '20000000-0000-4000-8000-000000000001',
    '21000000-0000-4000-8000-000000000001',
    '23000000-0000-4000-8000-000000000001',
    '26000000-0000-4000-8000-000000000001',
    'supplier_return', -5, 120, 180,
    'supplier_return',
    '2c000000-0000-4000-8000-000000000001',
    '2d000000-0000-4000-8000-000000000014',
    'Seed supplier return',
    '10000000-0000-4000-8000-000000000001',
    now()
  ),
  (
    '2d000000-0000-4000-8000-000000000005',
    '20000000-0000-4000-8000-000000000002',
    '21000000-0000-4000-8000-000000000003',
    '23000000-0000-4000-8000-000000000003',
    '26000000-0000-4000-8000-000000000003',
    'receipt', 60, 500, 700,
    'purchase_order_receipt',
    '28000000-0000-4000-8000-000000000002',
    '2d000000-0000-4000-8000-000000000015',
    'Seed north-branch purchase receipt',
    '10000000-0000-4000-8000-000000000003',
    now()
  )
on conflict (pharmacy_id, idempotency_key) do update set
  location_id = excluded.location_id,
  medicine_id = excluded.medicine_id,
  batch_id = excluded.batch_id,
  movement_type = excluded.movement_type,
  quantity_delta = excluded.quantity_delta,
  unit_cost = excluded.unit_cost,
  unit_selling_price = excluded.unit_selling_price,
  source_type = excluded.source_type,
  source_id = excluded.source_id,
  note = excluded.note,
  actor_id = excluded.actor_id;

insert into public.alert_settings (
  id, pharmacy_id, location_id, medicine_id, category_id,
  low_stock_threshold, expiry_warning_days, is_enabled,
  created_by, created_at, updated_at
) values
  (
    '2e000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    null,
    null,
    null,
    20,
    30,
    true,
    '10000000-0000-4000-8000-000000000001',
    now(), now()
  ),
  (
    '2e000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000001',
    null,
    '23000000-0000-4000-8000-000000000001',
    null,
    25,
    45,
    true,
    '10000000-0000-4000-8000-000000000001',
    now(), now()
  ),
  (
    '2e000000-0000-4000-8000-000000000003',
    '20000000-0000-4000-8000-000000000002',
    null,
    null,
    '22000000-0000-4000-8000-000000000002',
    15,
    60,
    true,
    '10000000-0000-4000-8000-000000000003',
    now(), now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  location_id = excluded.location_id,
  medicine_id = excluded.medicine_id,
  category_id = excluded.category_id,
  low_stock_threshold = excluded.low_stock_threshold,
  expiry_warning_days = excluded.expiry_warning_days,
  is_enabled = excluded.is_enabled,
  created_by = excluded.created_by;

insert into public.system_settings (
  pharmacy_id, setting_key, setting_value, updated_by, updated_at
) values
  (
    '20000000-0000-4000-8000-000000000001',
    'low_stock_threshold',
    '{"threshold":20,"unit":"quantity"}'::jsonb,
    '10000000-0000-4000-8000-000000000001',
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000001',
    'expiry_warning_days',
    '{"days":30}'::jsonb,
    '10000000-0000-4000-8000-000000000001',
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    'low_stock_threshold',
    '{"threshold":15,"unit":"quantity"}'::jsonb,
    '10000000-0000-4000-8000-000000000003',
    now()
  )
on conflict (pharmacy_id, setting_key) do update set
  setting_value = excluded.setting_value,
  updated_by = excluded.updated_by,
  updated_at = excluded.updated_at;

insert into public.invoice_scans (
  id, pharmacy_id, uploaded_by, storage_path, original_filename,
  mime_type, status, extracted_data, confirmed_data,
  supplier_invoice_id, confirmed_by, created_at, confirmed_at,
  reconciled_at, reconciliation_data
) values
  (
    '2f000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'supplier-invoices/seed-invoice-001.pdf',
    'seed-invoice-001.pdf',
    'application/pdf',
    'confirmed',
    '{"supplier":"HealthCare Distributors","invoice_number":"INV-SEED-2026-001","lines":[{"name":"Panadol 500mg","quantity":100}]}'::jsonb,
    '{"supplier":"HealthCare Distributors","invoice_number":"INV-SEED-2026-001","lines":[{"medicine_id":"23000000-0000-4000-8000-000000000001","quantity":100}]}'::jsonb,
    '29000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    now(), now(),
    now(),
    '{"matched_purchase_order":"27000000-0000-4000-8000-000000000001","match_status":"matched"}'::jsonb
  ),
  (
    '2f000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    'supplier-invoices/seed-invoice-002.pdf',
    'seed-invoice-002.pdf',
    'application/pdf',
    'review',
    '{"supplier":"Capital Pharma Supply","invoice_number":"INV-PENDING-2026","lines":[{"name":"Amoxicillin 250mg","quantity":60}]}'::jsonb,
    null,
    null,
    null,
    now(), null,
    null,
    null
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  uploaded_by = excluded.uploaded_by,
  storage_path = excluded.storage_path,
  original_filename = excluded.original_filename,
  mime_type = excluded.mime_type,
  status = excluded.status,
  extracted_data = excluded.extracted_data,
  confirmed_data = excluded.confirmed_data,
  supplier_invoice_id = excluded.supplier_invoice_id,
  confirmed_by = excluded.confirmed_by,
  confirmed_at = excluded.confirmed_at,
  reconciled_at = excluded.reconciled_at,
  reconciliation_data = excluded.reconciliation_data;

insert into public.support_conversations (
  id, pharmacy_id, created_by, subject, status, created_at, updated_at
) values
  (
    '30000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    'Seeded support request',
    'open',
    now(), now()
  ),
  (
    '30000000-0000-4000-8000-000000000002',
    '20000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000004',
    'North branch support request',
    'resolved',
    now(), now()
  )
on conflict (id) do update set
  pharmacy_id = excluded.pharmacy_id,
  created_by = excluded.created_by,
  subject = excluded.subject,
  status = excluded.status;

delete from public.support_messages
where conversation_id in (
  '30000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000002'
);

insert into public.support_messages (
  pharmacy_id, conversation_id, sender_id, body, created_at
) values
  (
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    'Seeded message from the cashier.',
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000001',
    'Seeded administrator response.',
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000004',
    'Seeded north branch question.',
    now()
  ),
  (
    '20000000-0000-4000-8000-000000000002',
    '30000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    'Seeded north branch resolution.',
    now()
  );

commit;

