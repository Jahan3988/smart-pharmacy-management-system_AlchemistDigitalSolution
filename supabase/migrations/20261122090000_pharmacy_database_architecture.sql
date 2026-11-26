-- Smart Pharmacy Management System
-- Apply only after reviewing and explicitly approving this migration.
-- All operational data is pharmacy-scoped; locations partition physical stock.

create type public.app_role as enum ('admin', 'cashier');
create type public.purchase_order_status as enum (
  'draft',
  'submitted',
  'partially_received',
  'received',
  'cancelled'
);
create type public.supplier_invoice_status as enum (
  'draft',
  'verified',
  'paid',
  'void'
);
create type public.payment_method as enum (
  'cash',
  'card',
  'bank_transfer',
  'mobile',
  'other'
);
create type public.sale_status as enum ('completed', 'voided');
create type public.return_status as enum ('completed', 'voided');
create type public.inventory_movement_type as enum (
  'receipt',
  'sale',
  'customer_return',
  'supplier_return',
  'adjustment'
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 160),
  currency_code text not null default 'PKR'
    check (currency_code ~ '^[A-Z]{3}$'),
  time_zone text not null default 'Asia/Karachi',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id)
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 120),
  address text,
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, name)
);

create table public.pharmacy_memberships (
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (pharmacy_id, user_id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 100),
  description text,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, name)
);

create table public.medicines (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  category_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 180),
  generic_name text,
  brand_name text,
  dosage_form text,
  strength text,
  barcode text,
  tax_rate numeric(5, 2) not null default 0
    check (tax_rate between 0 and 100),
  prescription_required boolean not null default false,
  description text,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  foreign key (category_id, pharmacy_id)
    references public.categories (id, pharmacy_id) on delete restrict
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 180),
  contact_name text,
  email text,
  phone text,
  address text,
  tax_identifier text,
  notes text,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  full_name text not null check (length(btrim(full_name)) between 1 and 180),
  phone text,
  email text,
  notes text,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id)
);

create table public.medicine_batches (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  medicine_id uuid not null,
  supplier_id uuid not null,
  batch_number text not null check (length(btrim(batch_number)) between 1 and 100),
  expiry_date date not null,
  purchase_price numeric(12, 2) not null check (purchase_price >= 0),
  selling_price numeric(12, 2) not null check (selling_price >= 0),
  available_quantity integer not null default 0 check (available_quantity >= 0),
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id, location_id, medicine_id),
  unique (pharmacy_id, location_id, medicine_id, supplier_id, batch_number),
  foreign key (location_id, pharmacy_id)
    references public.locations (id, pharmacy_id) on delete restrict,
  foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id) on delete restrict,
  foreign key (supplier_id, pharmacy_id)
    references public.suppliers (id, pharmacy_id) on delete restrict
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  supplier_id uuid not null,
  order_number text not null check (length(btrim(order_number)) between 1 and 80),
  status public.purchase_order_status not null default 'draft',
  expected_delivery_date date,
  notes text,
  subtotal numeric(14, 2) not null default 0 check (subtotal >= 0),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (id, pharmacy_id, location_id),
  unique (id, pharmacy_id, supplier_id),
  unique (pharmacy_id, order_number),
  foreign key (location_id, pharmacy_id)
    references public.locations (id, pharmacy_id) on delete restrict,
  foreign key (supplier_id, pharmacy_id)
    references public.suppliers (id, pharmacy_id) on delete restrict
);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  purchase_order_id uuid not null,
  medicine_id uuid not null,
  ordered_quantity integer not null check (ordered_quantity > 0),
  received_quantity integer not null default 0
    check (received_quantity >= 0 and received_quantity <= ordered_quantity),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  line_subtotal numeric(14, 2) generated always as
    (round(ordered_quantity::numeric * unit_cost, 2)) stored,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (id, pharmacy_id, purchase_order_id, medicine_id),
  foreign key (purchase_order_id, pharmacy_id)
    references public.purchase_orders (id, pharmacy_id) on delete restrict,
  foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id) on delete restrict
);

create table public.purchase_order_receipts (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  purchase_order_id uuid not null,
  received_by uuid not null references public.profiles (id) on delete restrict,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id, purchase_order_id),
  unique (pharmacy_id, idempotency_key),
  foreign key (purchase_order_id, pharmacy_id)
    references public.purchase_orders (id, pharmacy_id) on delete restrict
);

create table public.purchase_order_receipt_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  purchase_order_id uuid not null,
  receipt_id uuid not null,
  purchase_order_item_id uuid not null,
  location_id uuid not null,
  medicine_id uuid not null,
  batch_id uuid not null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  foreign key (receipt_id, pharmacy_id, purchase_order_id)
    references public.purchase_order_receipts (id, pharmacy_id, purchase_order_id)
    on delete restrict,
  foreign key (purchase_order_item_id, pharmacy_id, purchase_order_id, medicine_id)
    references public.purchase_order_items (id, pharmacy_id, purchase_order_id, medicine_id)
    on delete restrict,
  foreign key (location_id, pharmacy_id)
    references public.locations (id, pharmacy_id) on delete restrict,
  foreign key (batch_id, pharmacy_id, location_id, medicine_id)
    references public.medicine_batches (id, pharmacy_id, location_id, medicine_id)
    on delete restrict
);

create table public.supplier_invoices (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  supplier_id uuid not null,
  purchase_order_id uuid,
  invoice_number text not null check (length(btrim(invoice_number)) between 1 and 100),
  invoice_date date not null,
  status public.supplier_invoice_status not null default 'draft',
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  subtotal numeric(14, 2) not null default 0 check (subtotal >= 0),
  tax_amount numeric(14, 2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(14, 2) not null default 0 check (total_amount >= 0),
  check (total_amount = subtotal + tax_amount),
  notes text,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (pharmacy_id, supplier_id, invoice_number),
  foreign key (supplier_id, pharmacy_id)
    references public.suppliers (id, pharmacy_id) on delete restrict,
  foreign key (purchase_order_id, pharmacy_id, supplier_id)
    references public.purchase_orders (id, pharmacy_id, supplier_id) on delete restrict
);

create table public.supplier_invoice_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  supplier_invoice_id uuid not null,
  medicine_id uuid not null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  tax_rate numeric(5, 2) not null default 0 check (tax_rate between 0 and 100),
  line_subtotal numeric(14, 2) generated always as
    (round(quantity::numeric * unit_cost, 2)) stored,
  line_tax numeric(14, 2) generated always as
    (round(quantity::numeric * unit_cost * tax_rate / 100, 2)) stored,
  line_total numeric(14, 2) generated always as
    (round(quantity::numeric * unit_cost, 2)
      + round(quantity::numeric * unit_cost * tax_rate / 100, 2)) stored,
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  foreign key (supplier_invoice_id, pharmacy_id)
    references public.supplier_invoices (id, pharmacy_id) on delete restrict,
  foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id) on delete restrict
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  customer_id uuid,
  cashier_id uuid not null references public.profiles (id) on delete restrict,
  idempotency_key uuid not null,
  status public.sale_status not null default 'completed',
  payment_method public.payment_method not null,
  subtotal numeric(14, 2) not null default 0 check (subtotal >= 0),
  tax_amount numeric(14, 2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(14, 2) not null default 0 check (total_amount >= 0),
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id),
  unique (id, pharmacy_id, location_id),
  unique (pharmacy_id, idempotency_key),
  check (total_amount = subtotal + tax_amount),
  foreign key (location_id, pharmacy_id)
    references public.locations (id, pharmacy_id) on delete restrict,
  foreign key (customer_id, pharmacy_id)
    references public.customers (id, pharmacy_id) on delete restrict
);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  sale_id uuid not null,
  medicine_id uuid not null,
  batch_id uuid not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  tax_rate numeric(5, 2) not null check (tax_rate between 0 and 100),
  line_subtotal numeric(14, 2) generated always as
    (round(quantity::numeric * unit_price, 2)) stored,
  line_tax numeric(14, 2) generated always as
    (round(quantity::numeric * unit_price * tax_rate / 100, 2)) stored,
  line_total numeric(14, 2) generated always as
    (round(quantity::numeric * unit_price, 2)
      + round(quantity::numeric * unit_price * tax_rate / 100, 2)) stored,
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id, location_id, medicine_id, batch_id),
  foreign key (sale_id, pharmacy_id, location_id)
    references public.sales (id, pharmacy_id, location_id) on delete restrict,
  foreign key (batch_id, pharmacy_id, location_id, medicine_id)
    references public.medicine_batches (id, pharmacy_id, location_id, medicine_id)
    on delete restrict,
  foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id) on delete restrict
);

create table public.customer_returns (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  sale_id uuid not null,
  processed_by uuid not null references public.profiles (id) on delete restrict,
  idempotency_key uuid not null,
  status public.return_status not null default 'completed',
  refund_method public.payment_method not null,
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  refund_total numeric(14, 2) not null default 0 check (refund_total >= 0),
  reason text,
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id, location_id),
  unique (pharmacy_id, idempotency_key),
  foreign key (sale_id, pharmacy_id, location_id)
    references public.sales (id, pharmacy_id, location_id) on delete restrict
);

create table public.customer_return_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  customer_return_id uuid not null,
  sale_item_id uuid not null,
  medicine_id uuid not null,
  batch_id uuid not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  tax_rate numeric(5, 2) not null check (tax_rate between 0 and 100),
  restocked boolean not null,
  line_total numeric(14, 2) generated always as
    (round(quantity::numeric * unit_price, 2)
      + round(quantity::numeric * unit_price * tax_rate / 100, 2)) stored,
  created_at timestamptz not null default now(),
  foreign key (customer_return_id, pharmacy_id, location_id)
    references public.customer_returns (id, pharmacy_id, location_id) on delete restrict,
  foreign key (sale_item_id, pharmacy_id, location_id, medicine_id, batch_id)
    references public.sale_items (id, pharmacy_id, location_id, medicine_id, batch_id)
    on delete restrict
);

create table public.supplier_returns (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  supplier_id uuid not null,
  processed_by uuid not null references public.profiles (id) on delete restrict,
  idempotency_key uuid not null,
  status public.return_status not null default 'completed',
  currency_code text not null check (currency_code ~ '^[A-Z]{3}$'),
  return_total numeric(14, 2) not null default 0 check (return_total >= 0),
  reason text not null check (length(btrim(reason)) > 0),
  created_at timestamptz not null default now(),
  unique (id, pharmacy_id, location_id),
  unique (pharmacy_id, idempotency_key),
  foreign key (location_id, pharmacy_id)
    references public.locations (id, pharmacy_id) on delete restrict,
  foreign key (supplier_id, pharmacy_id)
    references public.suppliers (id, pharmacy_id) on delete restrict
);

create table public.supplier_return_items (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  supplier_return_id uuid not null,
  medicine_id uuid not null,
  batch_id uuid not null,
  quantity integer not null check (quantity > 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  line_total numeric(14, 2) generated always as
    (round(quantity::numeric * unit_cost, 2)) stored,
  created_at timestamptz not null default now(),
  foreign key (supplier_return_id, pharmacy_id, location_id)
    references public.supplier_returns (id, pharmacy_id, location_id) on delete restrict,
  foreign key (batch_id, pharmacy_id, location_id, medicine_id)
    references public.medicine_batches (id, pharmacy_id, location_id, medicine_id)
    on delete restrict
);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid not null,
  medicine_id uuid not null,
  batch_id uuid not null,
  movement_type public.inventory_movement_type not null,
  quantity_delta integer not null check (quantity_delta <> 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  unit_selling_price numeric(12, 2) not null check (unit_selling_price >= 0),
  source_type text not null check (
    source_type in (
      'purchase_order',
      'purchase_order_receipt',
      'sale',
      'customer_return',
      'supplier_return',
      'manual_adjustment'
    )
  ),
  source_id uuid,
  idempotency_key uuid,
  note text,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (
    (movement_type in ('receipt', 'customer_return') and quantity_delta > 0)
    or (movement_type in ('sale', 'supplier_return') and quantity_delta < 0)
    or movement_type = 'adjustment'
  ),
  foreign key (batch_id, pharmacy_id, location_id, medicine_id)
    references public.medicine_batches (id, pharmacy_id, location_id, medicine_id)
    on delete restrict
);

create table public.alert_settings (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid,
  medicine_id uuid,
  category_id uuid,
  low_stock_threshold integer check (low_stock_threshold > 0),
  expiry_warning_days integer not null default 30 check (expiry_warning_days > 0),
  is_enabled boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (medicine_id is null or category_id is null),
  foreign key (location_id, pharmacy_id)
    references public.locations (id, pharmacy_id) on delete restrict,
  foreign key (medicine_id, pharmacy_id)
    references public.medicines (id, pharmacy_id) on delete restrict,
  foreign key (category_id, pharmacy_id)
    references public.categories (id, pharmacy_id) on delete restrict
);

create table public.system_settings (
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  setting_key text not null check (length(btrim(setting_key)) between 1 and 120),
  setting_value jsonb not null default '{}'::jsonb,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (pharmacy_id, setting_key)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  location_id uuid,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  entity_name text not null,
  record_id text not null,
  created_at timestamptz not null default now(),
  foreign key (location_id, pharmacy_id)
    references public.locations (id, pharmacy_id) on delete restrict
);

create index memberships_user_idx on public.pharmacy_memberships (user_id, is_active);
create index locations_pharmacy_active_idx on public.locations (pharmacy_id, is_active);
create index categories_pharmacy_active_idx on public.categories (pharmacy_id, is_active);
create index medicines_pharmacy_category_idx on public.medicines (pharmacy_id, category_id);
create index medicines_pharmacy_name_idx on public.medicines (pharmacy_id, lower(name));
create index medicines_barcode_idx on public.medicines (pharmacy_id, barcode)
  where barcode is not null;
create index suppliers_pharmacy_active_idx on public.suppliers (pharmacy_id, is_active);
create index customers_pharmacy_name_idx on public.customers (pharmacy_id, lower(full_name));
create index customers_phone_idx on public.customers (pharmacy_id, phone)
  where phone is not null;
create index batches_fefo_idx on public.medicine_batches
  (pharmacy_id, location_id, medicine_id, expiry_date, received_at)
  where available_quantity > 0;
create index batches_supplier_idx on public.medicine_batches
  (pharmacy_id, supplier_id, expiry_date);
create index purchase_orders_pharmacy_status_date_idx on public.purchase_orders
  (pharmacy_id, status, created_at desc);
create index purchase_orders_location_date_idx on public.purchase_orders
  (pharmacy_id, location_id, created_at desc);
create index purchase_orders_supplier_idx on public.purchase_orders
  (pharmacy_id, supplier_id, created_at desc);
create index purchase_order_items_order_idx on public.purchase_order_items
  (pharmacy_id, purchase_order_id);
create index purchase_order_items_medicine_idx on public.purchase_order_items
  (pharmacy_id, medicine_id);
create index purchase_order_receipts_order_idx on public.purchase_order_receipts
  (pharmacy_id, purchase_order_id, created_at desc);
create index purchase_order_receipt_items_receipt_idx on public.purchase_order_receipt_items
  (pharmacy_id, receipt_id);
create index purchase_order_receipt_items_batch_idx on public.purchase_order_receipt_items
  (pharmacy_id, batch_id);
create index supplier_invoices_supplier_date_idx on public.supplier_invoices
  (pharmacy_id, supplier_id, invoice_date desc);
create index supplier_invoices_purchase_order_idx on public.supplier_invoices
  (pharmacy_id, purchase_order_id)
  where purchase_order_id is not null;
create index supplier_invoice_items_invoice_idx on public.supplier_invoice_items
  (pharmacy_id, supplier_invoice_id);
create index sales_location_date_idx on public.sales
  (pharmacy_id, location_id, created_at desc);
create index sales_cashier_date_idx on public.sales
  (pharmacy_id, cashier_id, created_at desc);
create index sales_customer_date_idx on public.sales
  (pharmacy_id, customer_id, created_at desc)
  where customer_id is not null;
create index sale_items_sale_idx on public.sale_items (pharmacy_id, sale_id);
create index sale_items_batch_idx on public.sale_items (pharmacy_id, batch_id);
create index customer_returns_sale_idx on public.customer_returns
  (pharmacy_id, sale_id, created_at desc);
create index customer_return_items_return_idx on public.customer_return_items
  (pharmacy_id, customer_return_id);
create index customer_return_items_sale_item_idx on public.customer_return_items
  (pharmacy_id, sale_item_id);
create index supplier_returns_supplier_date_idx on public.supplier_returns
  (pharmacy_id, supplier_id, created_at desc);
create index supplier_return_items_return_idx on public.supplier_return_items
  (pharmacy_id, supplier_return_id);
create index inventory_movements_batch_date_idx on public.inventory_movements
  (pharmacy_id, batch_id, created_at desc);
create index inventory_movements_location_date_idx on public.inventory_movements
  (pharmacy_id, location_id, created_at desc);
create index inventory_movements_source_idx on public.inventory_movements
  (pharmacy_id, source_type, source_id)
  where source_id is not null;
create unique index inventory_movements_idempotency_unique
  on public.inventory_movements (pharmacy_id, idempotency_key)
  where idempotency_key is not null;
create index alert_settings_pharmacy_location_idx on public.alert_settings
  (pharmacy_id, location_id, is_enabled);
create unique index alert_settings_global_scope_unique
  on public.alert_settings (pharmacy_id)
  where location_id is null and medicine_id is null and category_id is null;
create unique index alert_settings_location_scope_unique
  on public.alert_settings (pharmacy_id, location_id)
  where location_id is not null and medicine_id is null and category_id is null;
create unique index alert_settings_medicine_scope_unique
  on public.alert_settings (pharmacy_id, medicine_id)
  where location_id is null and medicine_id is not null;
create unique index alert_settings_location_medicine_scope_unique
  on public.alert_settings (pharmacy_id, location_id, medicine_id)
  where location_id is not null and medicine_id is not null;
create unique index alert_settings_category_scope_unique
  on public.alert_settings (pharmacy_id, category_id)
  where location_id is null and category_id is not null;
create unique index alert_settings_location_category_scope_unique
  on public.alert_settings (pharmacy_id, location_id, category_id)
  where location_id is not null and category_id is not null;
create index audit_logs_pharmacy_date_idx on public.audit_logs
  (pharmacy_id, created_at desc);
create index audit_logs_actor_date_idx on public.audit_logs
  (pharmacy_id, actor_id, created_at desc);
create index audit_logs_location_date_idx on public.audit_logs
  (pharmacy_id, location_id, created_at desc)
  where location_id is not null;

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (id, full_name)
  values (
    new.id,
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger auth_user_profile_created
after insert on auth.users
for each row execute function public.create_profile_for_auth_user();

insert into public.profiles (id, full_name)
select
  u.id,
  nullif(btrim(u.raw_user_meta_data ->> 'full_name'), '')
from auth.users u
on conflict (id) do nothing;

create trigger profiles_touch_updated_at
before update on public.profiles
for each row execute function public.touch_updated_at();
create trigger pharmacies_touch_updated_at
before update on public.pharmacies
for each row execute function public.touch_updated_at();
create trigger locations_touch_updated_at
before update on public.locations
for each row execute function public.touch_updated_at();
create trigger memberships_touch_updated_at
before update on public.pharmacy_memberships
for each row execute function public.touch_updated_at();
create trigger categories_touch_updated_at
before update on public.categories
for each row execute function public.touch_updated_at();
create trigger medicines_touch_updated_at
before update on public.medicines
for each row execute function public.touch_updated_at();
create trigger suppliers_touch_updated_at
before update on public.suppliers
for each row execute function public.touch_updated_at();
create trigger customers_touch_updated_at
before update on public.customers
for each row execute function public.touch_updated_at();
create trigger batches_touch_updated_at
before update on public.medicine_batches
for each row execute function public.touch_updated_at();
create trigger purchase_orders_touch_updated_at
before update on public.purchase_orders
for each row execute function public.touch_updated_at();
create trigger purchase_order_items_touch_updated_at
before update on public.purchase_order_items
for each row execute function public.touch_updated_at();
create trigger supplier_invoices_touch_updated_at
before update on public.supplier_invoices
for each row execute function public.touch_updated_at();
create trigger alert_settings_touch_updated_at
before update on public.alert_settings
for each row execute function public.touch_updated_at();
create trigger system_settings_touch_updated_at
before update on public.system_settings
for each row execute function public.touch_updated_at();

create function public.set_system_setting_actor()
returns trigger
language plpgsql
set search_path = pg_catalog, public, auth
as $$
begin
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger system_settings_set_actor
before insert or update on public.system_settings
for each row execute function public.set_system_setting_actor();

create function public.refresh_purchase_order_totals()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_pharmacy_id uuid;
  v_purchase_order_id uuid;
begin
  if tg_op = 'DELETE' then
    v_pharmacy_id := old.pharmacy_id;
    v_purchase_order_id := old.purchase_order_id;
  else
    v_pharmacy_id := new.pharmacy_id;
    v_purchase_order_id := new.purchase_order_id;
  end if;

  update public.purchase_orders po
  set subtotal = coalesce((
    select sum(poi.line_subtotal)
    from public.purchase_order_items poi
    where poi.purchase_order_id = v_purchase_order_id
      and poi.pharmacy_id = v_pharmacy_id
  ), 0)
  where po.id = v_purchase_order_id and po.pharmacy_id = v_pharmacy_id;

  return null;
end;
$$;

create trigger purchase_order_items_refresh_totals
after insert or update or delete on public.purchase_order_items
for each row execute function public.refresh_purchase_order_totals();

create function public.refresh_supplier_invoice_totals()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_pharmacy_id uuid;
  v_invoice_id uuid;
begin
  if tg_op = 'DELETE' then
    v_pharmacy_id := old.pharmacy_id;
    v_invoice_id := old.supplier_invoice_id;
  else
    v_pharmacy_id := new.pharmacy_id;
    v_invoice_id := new.supplier_invoice_id;
  end if;

  update public.supplier_invoices si
  set subtotal = totals.subtotal,
      tax_amount = totals.tax_amount,
      total_amount = totals.subtotal + totals.tax_amount
  from (
    select
      coalesce(sum(sii.line_subtotal), 0)::numeric(14, 2) as subtotal,
      coalesce(sum(sii.line_tax), 0)::numeric(14, 2) as tax_amount
    from public.supplier_invoice_items sii
    where sii.supplier_invoice_id = v_invoice_id
      and sii.pharmacy_id = v_pharmacy_id
  ) totals
  where si.id = v_invoice_id and si.pharmacy_id = v_pharmacy_id;

  return null;
end;
$$;

create trigger supplier_invoice_items_refresh_totals
after insert or update or delete on public.supplier_invoice_items
for each row execute function public.refresh_supplier_invoice_totals();

create function public.lock_purchase_order_item_parent()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_pharmacy_id uuid;
  v_order_id uuid;
begin
  if tg_op = 'DELETE' then
    v_pharmacy_id := old.pharmacy_id;
    v_order_id := old.purchase_order_id;
  else
    v_pharmacy_id := new.pharmacy_id;
    v_order_id := new.purchase_order_id;
  end if;

  perform 1
  from public.purchase_orders po
  where po.id = v_order_id and po.pharmacy_id = v_pharmacy_id
  for update;
  if not found then
    raise exception 'Purchase order not found';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

create trigger purchase_order_items_financial_parent_lock
before insert or update or delete on public.purchase_order_items
for each row execute function public.lock_purchase_order_item_parent();

create function public.lock_supplier_invoice_item_parent()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_pharmacy_id uuid;
  v_invoice_id uuid;
begin
  if tg_op = 'DELETE' then
    v_pharmacy_id := old.pharmacy_id;
    v_invoice_id := old.supplier_invoice_id;
  else
    v_pharmacy_id := new.pharmacy_id;
    v_invoice_id := new.supplier_invoice_id;
  end if;

  perform 1
  from public.supplier_invoices si
  where si.id = v_invoice_id and si.pharmacy_id = v_pharmacy_id
  for update;
  if not found then
    raise exception 'Supplier invoice not found';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

create trigger supplier_invoice_items_a_financial_parent_lock
before insert or update or delete on public.supplier_invoice_items
for each row execute function public.lock_supplier_invoice_item_parent();

create function public.guard_supplier_invoice_item_state()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_pharmacy_id uuid;
  v_invoice_id uuid;
  v_status public.supplier_invoice_status;
begin
  if tg_op = 'DELETE' then
    v_pharmacy_id := old.pharmacy_id;
    v_invoice_id := old.supplier_invoice_id;
  else
    v_pharmacy_id := new.pharmacy_id;
    v_invoice_id := new.supplier_invoice_id;
  end if;
  select status into v_status
  from public.supplier_invoices
  where id = v_invoice_id and pharmacy_id = v_pharmacy_id;
  if v_status is distinct from 'draft' then
    raise exception 'Only draft supplier invoices can have line items changed';
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

create trigger supplier_invoice_items_draft_guard
before insert or update or delete on public.supplier_invoice_items
for each row execute function public.guard_supplier_invoice_item_state();

create function public.audit_pharmacy_row_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_row jsonb;
  v_pharmacy_id uuid;
  v_location_id uuid;
  v_record_id text;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;

  v_pharmacy_id := nullif(v_row ->> 'pharmacy_id', '')::uuid;
  if v_pharmacy_id is null and tg_table_name = 'pharmacies' then
    v_pharmacy_id := nullif(v_row ->> 'id', '')::uuid;
  end if;
  if v_pharmacy_id is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  v_location_id := nullif(v_row ->> 'location_id', '')::uuid;
  v_record_id := coalesce(
    v_row ->> 'id',
    v_row ->> 'user_id',
    v_row ->> 'setting_key',
    'unknown'
  );

     insert into public.audit_logs (
    pharmacy_id,
    location_id,
    actor_id,
    action,
    entity_name,
    record_id
  )
  values (
    v_pharmacy_id,
    v_location_id,
    auth.uid(),
    tg_op,
    tg_table_name,
    v_record_id
  );

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

create trigger pharmacies_audit
after insert or update or delete on public.pharmacies
for each row execute function public.audit_pharmacy_row_change();
create trigger locations_audit
after insert or update or delete on public.locations
for each row execute function public.audit_pharmacy_row_change();
create trigger memberships_audit
after insert or update or delete on public.pharmacy_memberships
for each row execute function public.audit_pharmacy_row_change();
create trigger categories_audit
after insert or update or delete on public.categories
for each row execute function public.audit_pharmacy_row_change();
create trigger medicines_audit
after insert or update or delete on public.medicines
for each row execute function public.audit_pharmacy_row_change();
create trigger suppliers_audit
after insert or update or delete on public.suppliers
for each row execute function public.audit_pharmacy_row_change();
create trigger customers_audit
after insert or update or delete on public.customers
for each row execute function public.audit_pharmacy_row_change();
create trigger batches_audit
after insert or update or delete on public.medicine_batches
for each row execute function public.audit_pharmacy_row_change();
create trigger purchase_orders_audit
after insert or update or delete on public.purchase_orders
for each row execute function public.audit_pharmacy_row_change();
create trigger purchase_order_items_audit
after insert or update or delete on public.purchase_order_items
for each row execute function public.audit_pharmacy_row_change();
create trigger purchase_order_receipts_audit
after insert or update or delete on public.purchase_order_receipts
for each row execute function public.audit_pharmacy_row_change();
create trigger purchase_order_receipt_items_audit
after insert or update or delete on public.purchase_order_receipt_items
for each row execute function public.audit_pharmacy_row_change();
create trigger supplier_invoices_audit
after insert or update or delete on public.supplier_invoices
for each row execute function public.audit_pharmacy_row_change();
create trigger supplier_invoice_items_audit
after insert or update or delete on public.supplier_invoice_items
for each row execute function public.audit_pharmacy_row_change();
create trigger sales_audit
after insert or update or delete on public.sales
for each row execute function public.audit_pharmacy_row_change();
create trigger sale_items_audit
after insert or update or delete on public.sale_items
for each row execute function public.audit_pharmacy_row_change();
create trigger customer_returns_audit
after insert or update or delete on public.customer_returns
for each row execute function public.audit_pharmacy_row_change();
create trigger customer_return_items_audit
after insert or update or delete on public.customer_return_items
for each row execute function public.audit_pharmacy_row_change();
create trigger supplier_returns_audit
after insert or update or delete on public.supplier_returns
for each row execute function public.audit_pharmacy_row_change();
create trigger supplier_return_items_audit
after insert or update or delete on public.supplier_return_items
for each row execute function public.audit_pharmacy_row_change();
create trigger alert_settings_audit
after insert or update or delete on public.alert_settings
for each row execute function public.audit_pharmacy_row_change();
create trigger system_settings_audit
after insert or update or delete on public.system_settings
for each row execute function public.audit_pharmacy_row_change();

create function public.current_user_is_active()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.is_active
  );
$$;

create function public.is_pharmacy_member(p_pharmacy_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.pharmacy_memberships pm
      join public.profiles p on p.id = pm.user_id
      join public.pharmacies ph on ph.id = pm.pharmacy_id
      where pm.pharmacy_id = p_pharmacy_id
        and pm.user_id = auth.uid()
        and pm.is_active
        and p.is_active
        and ph.is_active
    );
$$;

create function public.is_pharmacy_admin(p_pharmacy_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.pharmacy_memberships pm
      join public.profiles p on p.id = pm.user_id
      where pm.pharmacy_id = p_pharmacy_id
        and pm.user_id = auth.uid()
        and pm.role = 'admin'
        and pm.is_active
        and p.is_active
    );
$$;

create function public.create_pharmacy(
  p_name text,
  p_location_name text default 'Main location',
  p_currency_code text default 'PKR',
  p_time_zone text default 'Asia/Karachi'
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_pharmacy_id uuid;
begin
  if v_user_id is null or not public.current_user_is_active() then
    raise exception 'An active authenticated profile is required';
  end if;
  perform 1
  from public.profiles
  where id = v_user_id
  for update;
  if exists (
    select 1
    from public.pharmacy_memberships as membership
    join public.pharmacies as pharmacy
      on pharmacy.id = membership.pharmacy_id
    where membership.user_id = v_user_id
      and membership.is_active
      and pharmacy.is_active
  ) then
    raise exception 'User already has an active pharmacy membership';
  end if;
  if p_currency_code !~ '^[A-Z]{3}$' then
    raise exception 'Currency code must be a three-letter uppercase code';
  end if;
  if not exists (
    select 1
    from pg_catalog.pg_timezone_names
    where name = p_time_zone
  ) then
    raise exception 'A valid time zone is required';
  end if;

  insert into public.pharmacies (name, currency_code, time_zone)
  values (p_name, p_currency_code, p_time_zone)
  returning id into v_pharmacy_id;

  insert into public.pharmacy_memberships (pharmacy_id, user_id, role)
  values (v_pharmacy_id, v_user_id, 'admin');

  insert into public.locations (pharmacy_id, name)
  values (v_pharmacy_id, p_location_name);

  return v_pharmacy_id;
end;
$$;

create function public.set_pharmacy_membership(
  p_pharmacy_id uuid,
  p_user_id uuid,
  p_role public.app_role,
  p_is_active boolean default true
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_existing public.pharmacy_memberships%rowtype;
  v_active_admins bigint;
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

  perform pg_advisory_xact_lock(hashtext(p_pharmacy_id::text), 0);

  select * into v_existing
  from public.pharmacy_memberships
  where pharmacy_id = p_pharmacy_id and user_id = p_user_id
  for update;

  if found
    and v_existing.role = 'admin'
    and v_existing.is_active
    and (p_role <> 'admin' or not p_is_active)
  then
    select count(*) into v_active_admins
    from public.pharmacy_memberships
    where pharmacy_id = p_pharmacy_id
      and role = 'admin'
      and is_active;

    if v_active_admins <= 1 then
      raise exception 'A pharmacy must retain at least one active administrator';
    end if;
  end if;

  insert into public.pharmacy_memberships (pharmacy_id, user_id, role, is_active)
  values (p_pharmacy_id, p_user_id, p_role, p_is_active)
  on conflict (pharmacy_id, user_id) do update
  set role = excluded.role,
      is_active = excluded.is_active,
      updated_at = now();
end;
$$;

create function public.track_batch_quantity_change()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_delta integer;
  v_movement_type public.inventory_movement_type;
  v_source_type text;
  v_source_id uuid;
  v_idempotency_key uuid;
  v_note text;
begin
  if tg_op = 'INSERT' then
    v_delta := new.available_quantity;
  else
    v_delta := new.available_quantity - old.available_quantity;
  end if;
  if v_delta = 0 then return new; end if;

  v_movement_type := coalesce(
    nullif(current_setting('app.inventory_movement_type', true), ''),
    case when tg_op = 'INSERT' then 'receipt' else 'adjustment' end
  )::public.inventory_movement_type;
  v_source_type := coalesce(
    nullif(current_setting('app.inventory_source_type', true), ''),
    'manual_adjustment'
  );
  v_source_id := nullif(current_setting('app.inventory_source_id', true), '')::uuid;
  v_idempotency_key := nullif(
    current_setting('app.inventory_idempotency_key', true),
    ''
  )::uuid;
  v_note := nullif(current_setting('app.inventory_note', true), '');

  insert into public.inventory_movements (
    pharmacy_id,
    location_id,
    medicine_id,
    batch_id,
    movement_type,
    quantity_delta,
    unit_cost,
    unit_selling_price,
    source_type,
    source_id,
    idempotency_key,
    note,
    actor_id
  )
  values (
    new.pharmacy_id,
    new.location_id,
    new.medicine_id,
    new.id,
    v_movement_type,
    v_delta,
    new.purchase_price,
    new.selling_price,
    v_source_type,
    v_source_id,
    v_idempotency_key,
    v_note,
    auth.uid()
  );
  return new;
end;
$$;

create trigger batch_quantity_movement
after insert or update of available_quantity on public.medicine_batches
for each row execute function public.track_batch_quantity_change();

create function public.guard_purchase_order_receipts()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status public.purchase_order_status;
begin
  if tg_op = 'INSERT' then
    if new.received_quantity <> 0 then
      raise exception 'Received quantity is controlled by the receiving function';
    end if;
    select status into v_status
    from public.purchase_orders
    where id = new.purchase_order_id and pharmacy_id = new.pharmacy_id;
    if v_status is distinct from 'draft' then
      raise exception 'Purchase order items can only be added to draft orders';
    end if;
    return new;
  end if;

  select status into v_status
  from public.purchase_orders
  where id = new.purchase_order_id and pharmacy_id = new.pharmacy_id;

  if current_setting('app.po_receiving', true) = 'on' then
    if new.ordered_quantity is distinct from old.ordered_quantity
      or new.unit_cost is distinct from old.unit_cost
      or new.purchase_order_id is distinct from old.purchase_order_id
      or new.medicine_id is distinct from old.medicine_id
    then
      raise exception 'Receiving cannot change the purchase order definition';
    end if;
    if v_status not in ('submitted', 'partially_received') then
      raise exception 'Only submitted purchase orders can receive stock';
    end if;
  else
    if new.received_quantity is distinct from old.received_quantity then
      raise exception 'Received quantity is controlled by the receiving function';
    end if;
    if v_status is distinct from 'draft' then
      raise exception 'Only draft purchase order items can be edited';
    end if;
  end if;
  return new;
end;
$$;

create trigger purchase_order_receipt_guard
before insert or update on public.purchase_order_items
for each row execute function public.guard_purchase_order_receipts();

create function public.guard_purchase_order_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'submitted' and not exists (
    select 1
    from public.purchase_order_items poi
    where poi.purchase_order_id = old.id
      and poi.pharmacy_id = old.pharmacy_id
  ) then
    raise exception 'A purchase order needs at least one item before submission';
  end if;

  if new.status in ('partially_received', 'received')
    and current_setting('app.po_receiving', true) is distinct from 'on'
  then
    raise exception 'Receiving status is controlled by the receiving function';
  end if;

  if new.status not in ('partially_received', 'received')
    and exists (
      select 1
      from public.purchase_order_items poi
      where poi.purchase_order_id = old.id
        and poi.pharmacy_id = old.pharmacy_id
        and poi.received_quantity > 0
    )
  then
    raise exception 'An order with received items cannot return to an unreceived state';
  end if;
  return new;
end;
$$;

create trigger purchase_order_status_guard
before update of status on public.purchase_orders
for each row execute function public.guard_purchase_order_status();

create function public.guard_purchase_order_header()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Purchase orders must start in draft status';
    end if;
    return new;
  end if;

  if old.status <> 'draft'
    and (
      new.supplier_id is distinct from old.supplier_id
      or new.location_id is distinct from old.location_id
      or new.order_number is distinct from old.order_number
    )
  then
    raise exception 'Supplier, location, and order number are immutable after submission';
  end if;
  return new;
end;
$$;

create trigger purchase_order_header_guard
before insert or update on public.purchase_orders
for each row execute function public.guard_purchase_order_header();

create function public.guard_supplier_invoice_state()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Supplier invoices must start in draft status';
    end if;
    return new;
  end if;

  if old.status <> 'draft'
    and (
      new.supplier_id is distinct from old.supplier_id
      or new.purchase_order_id is distinct from old.purchase_order_id
      or new.invoice_number is distinct from old.invoice_number
      or new.invoice_date is distinct from old.invoice_date
      or new.currency_code is distinct from old.currency_code
    )
  then
    raise exception 'Verified supplier invoice details are immutable';
  end if;
  if old.status = 'draft' and new.status not in ('draft', 'verified', 'void') then
    raise exception 'Invalid supplier invoice status transition';
  end if;
  if old.status = 'verified' and new.status not in ('verified', 'paid', 'void') then
    raise exception 'Invalid supplier invoice status transition';
  end if;
  if old.status in ('paid', 'void') and new.status <> old.status then
    raise exception 'Paid or void supplier invoices cannot change status';
  end if;
  return new;
end;
$$;

create trigger supplier_invoice_state_guard
before insert or update on public.supplier_invoices
for each row execute function public.guard_supplier_invoice_state();

alter table public.profiles enable row level security;
alter table public.pharmacies enable row level security;
alter table public.locations enable row level security;
alter table public.pharmacy_memberships enable row level security;
alter table public.categories enable row level security;
alter table public.medicines enable row level security;
alter table public.suppliers enable row level security;
alter table public.customers enable row level security;
alter table public.medicine_batches enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.purchase_order_receipts enable row level security;
alter table public.purchase_order_receipt_items enable row level security;
alter table public.supplier_invoices enable row level security;
alter table public.supplier_invoice_items enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.customer_returns enable row level security;
alter table public.customer_return_items enable row level security;
alter table public.supplier_returns enable row level security;
alter table public.supplier_return_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.alert_settings enable row level security;
alter table public.system_settings enable row level security;
alter table public.audit_logs enable row level security;

create policy profiles_select_self_or_admin
on public.profiles for select to authenticated
using (
  id = auth.uid()
  or exists (
    select 1
    from public.pharmacy_memberships pm
    where pm.user_id = profiles.id
      and public.is_pharmacy_admin(pm.pharmacy_id)
  )
);
create policy profiles_update_self
on public.profiles for update to authenticated
using (id = auth.uid() and public.current_user_is_active())
with check (id = auth.uid() and public.current_user_is_active());

create policy pharmacies_select_member
on public.pharmacies for select to authenticated
using (public.is_pharmacy_member(id));
create policy pharmacies_update_admin
on public.pharmacies for update to authenticated
using (public.is_pharmacy_admin(id))
with check (public.is_pharmacy_admin(id));

create policy locations_select_member
on public.locations for select to authenticated
using (public.is_pharmacy_member(pharmacy_id));
create policy locations_insert_admin
on public.locations for insert to authenticated
with check (public.is_pharmacy_admin(pharmacy_id));
create policy locations_update_admin
on public.locations for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy memberships_select_self_or_admin
on public.pharmacy_memberships for select to authenticated
using (user_id = auth.uid() or public.is_pharmacy_admin(pharmacy_id));

create policy categories_select_member
on public.categories for select to authenticated
using (
  public.is_pharmacy_admin(pharmacy_id)
  or (public.is_pharmacy_member(pharmacy_id) and is_active)
);
create policy categories_insert_admin
on public.categories for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and (created_by is null or created_by = auth.uid())
);
create policy categories_update_admin
on public.categories for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy medicines_select_member
on public.medicines for select to authenticated
using (
  public.is_pharmacy_admin(pharmacy_id)
  or (public.is_pharmacy_member(pharmacy_id) and is_active)
);
create policy medicines_insert_admin
on public.medicines for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and (created_by is null or created_by = auth.uid())
);
create policy medicines_update_admin
on public.medicines for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy suppliers_select_member
on public.suppliers for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy suppliers_insert_admin
on public.suppliers for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and (created_by is null or created_by = auth.uid())
);
create policy suppliers_update_admin
on public.suppliers for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy customers_select_member
on public.customers for select to authenticated
using (
  public.is_pharmacy_admin(pharmacy_id)
  or (public.is_pharmacy_member(pharmacy_id) and is_active)
);
create policy customers_insert_member
on public.customers for insert to authenticated
with check (
  public.is_pharmacy_member(pharmacy_id)
  and (created_by is null or created_by = auth.uid())
);
create policy customers_update_member
on public.customers for update to authenticated
using (public.is_pharmacy_member(pharmacy_id))
with check (public.is_pharmacy_member(pharmacy_id));

create policy batches_select_member
on public.medicine_batches for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));

create policy purchase_orders_select_member
on public.purchase_orders for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy purchase_orders_insert_admin
on public.purchase_orders for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and created_by = auth.uid()
);
create policy purchase_orders_update_admin
on public.purchase_orders for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy purchase_order_items_select_member
on public.purchase_order_items for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy purchase_order_items_insert_admin
on public.purchase_order_items for insert to authenticated
with check (public.is_pharmacy_admin(pharmacy_id));
create policy purchase_order_items_update_admin
on public.purchase_order_items for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy purchase_order_receipts_select_admin
on public.purchase_order_receipts for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy purchase_order_receipt_items_select_admin
on public.purchase_order_receipt_items for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));

create policy supplier_invoices_select_admin
on public.supplier_invoices for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy supplier_invoices_insert_admin
on public.supplier_invoices for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and (created_by is null or created_by = auth.uid())
);
create policy supplier_invoices_update_admin
on public.supplier_invoices for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));
create policy supplier_invoice_items_admin_all
on public.supplier_invoice_items for all to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy sales_select_cashier_or_admin
on public.sales for select to authenticated
using (
  public.is_pharmacy_admin(pharmacy_id)
  or (
    public.is_pharmacy_member(pharmacy_id)
    and cashier_id = auth.uid()
  )
);
create policy sale_items_select_cashier_or_admin
on public.sale_items for select to authenticated
using (
  public.is_pharmacy_admin(pharmacy_id)
  or exists (
    select 1
    from public.sales s
    where s.id = sale_items.sale_id
      and s.pharmacy_id = sale_items.pharmacy_id
      and s.cashier_id = auth.uid()
      and public.is_pharmacy_member(s.pharmacy_id)
  )
);

create policy customer_returns_select_cashier_or_admin
on public.customer_returns for select to authenticated
using (
  public.is_pharmacy_admin(pharmacy_id)
  or (
    public.is_pharmacy_member(pharmacy_id)
    and processed_by = auth.uid()
  )
);
create policy customer_return_items_select_cashier_or_admin
on public.customer_return_items for select to authenticated
using (
  public.is_pharmacy_admin(pharmacy_id)
  or exists (
    select 1
    from public.customer_returns cr
    where cr.id = customer_return_items.customer_return_id
      and cr.pharmacy_id = customer_return_items.pharmacy_id
      and cr.processed_by = auth.uid()
      and public.is_pharmacy_member(cr.pharmacy_id)
  )
);

create policy supplier_returns_admin_select
on public.supplier_returns for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy supplier_return_items_admin_select
on public.supplier_return_items for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));

create policy inventory_movements_select_actor_or_admin
on public.inventory_movements for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));

create policy alert_settings_select_member
on public.alert_settings for select to authenticated
using (public.is_pharmacy_member(pharmacy_id));
create policy alert_settings_insert_admin
on public.alert_settings for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and (created_by is null or created_by = auth.uid())
);
create policy alert_settings_update_admin
on public.alert_settings for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));

create policy system_settings_select_admin
on public.system_settings for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));
create policy system_settings_insert_admin
on public.system_settings for insert to authenticated
with check (
  public.is_pharmacy_admin(pharmacy_id)
  and (updated_by is null or updated_by = auth.uid())
);
create policy system_settings_update_admin
on public.system_settings for update to authenticated
using (public.is_pharmacy_admin(pharmacy_id))
with check (public.is_pharmacy_admin(pharmacy_id));
create policy audit_logs_admin_select
on public.audit_logs for select to authenticated
using (public.is_pharmacy_admin(pharmacy_id));

create view public.medicine_batch_inventory
with (security_barrier = true)
as
select
  b.id,
  b.pharmacy_id,
  b.location_id,
  b.medicine_id,
  b.batch_number,
  b.expiry_date,
  b.selling_price,
  b.available_quantity,
  b.received_at
from public.medicine_batches b
join public.medicines m
  on m.id = b.medicine_id and m.pharmacy_id = b.pharmacy_id
where public.is_pharmacy_member(b.pharmacy_id)
  and (
    public.is_pharmacy_admin(b.pharmacy_id)
    or (
      m.is_active
      and b.available_quantity > 0
      and b.expiry_date >= current_date
    )
  );

create view public.medicine_batch_costs
with (security_barrier = true)
as
select
  b.id,
  b.pharmacy_id,
  b.location_id,
  b.medicine_id,
  b.supplier_id,
  b.batch_number,
  b.expiry_date,
  b.purchase_price,
  b.selling_price,
  b.available_quantity,
  b.received_at
from public.medicine_batches b
where public.is_pharmacy_admin(b.pharmacy_id);

revoke all on table
  public.profiles,
  public.pharmacies,
  public.locations,
  public.pharmacy_memberships,
  public.categories,
  public.medicines,
  public.suppliers,
  public.customers,
  public.medicine_batches,
  public.purchase_orders,
  public.purchase_order_items,
  public.purchase_order_receipts,
  public.purchase_order_receipt_items,
  public.supplier_invoices,
  public.supplier_invoice_items,
  public.sales,
  public.sale_items,
  public.customer_returns,
  public.customer_return_items,
  public.supplier_returns,
  public.supplier_return_items,
  public.inventory_movements,
  public.alert_settings,
  public.system_settings,
  public.audit_logs
from public, anon, authenticated;

grant select on table
  public.profiles,
  public.pharmacies,
  public.locations,
  public.pharmacy_memberships,
  public.categories,
  public.medicines,
  public.suppliers,
  public.customers,
  public.medicine_batches,
  public.purchase_orders,
  public.purchase_order_items,
  public.purchase_order_receipts,
  public.purchase_order_receipt_items,
  public.supplier_invoices,
  public.supplier_invoice_items,
  public.sales,
  public.sale_items,
  public.customer_returns,
  public.customer_return_items,
  public.supplier_returns,
  public.supplier_return_items,
  public.inventory_movements,
  public.alert_settings,
  public.system_settings,
  public.audit_logs
to authenticated;

revoke select on public.medicine_batches from authenticated;
revoke all on public.medicine_batch_inventory, public.medicine_batch_costs
  from public, anon, authenticated;
grant select on public.medicine_batch_inventory, public.medicine_batch_costs
  to authenticated;

grant update (full_name, avatar_url) on public.profiles to authenticated;

grant update (name, time_zone, is_active)
  on public.pharmacies to authenticated;
grant insert (pharmacy_id, name, address, phone, is_active)
  on public.locations to authenticated;
grant update (name, address, phone, is_active)
  on public.locations to authenticated;

grant insert (pharmacy_id, name, description, is_active, created_by)
  on public.categories to authenticated;
grant update (name, description, is_active)
  on public.categories to authenticated;
grant insert (
  pharmacy_id, category_id, name, generic_name, brand_name, dosage_form,
  strength, barcode, tax_rate, prescription_required, description, is_active,
  created_by
) on public.medicines to authenticated;
grant update (
  category_id, name, generic_name, brand_name, dosage_form, strength, barcode,
  tax_rate, prescription_required, description, is_active
) on public.medicines to authenticated;
grant insert (
  pharmacy_id, name, contact_name, email, phone, address, tax_identifier,
  notes, is_active, created_by
) on public.suppliers to authenticated;
grant update (
  name, contact_name, email, phone, address, tax_identifier, notes, is_active
) on public.suppliers to authenticated;
grant insert (
  pharmacy_id, full_name, phone, email, notes, is_active, created_by
) on public.customers to authenticated;
grant update (full_name, phone, email, notes, is_active)
  on public.customers to authenticated;

grant insert (
  pharmacy_id, location_id, supplier_id, order_number, status,
  expected_delivery_date, notes, created_by
) on public.purchase_orders to authenticated;
grant update (
  location_id, supplier_id, order_number, status, expected_delivery_date, notes
) on public.purchase_orders to authenticated;
grant insert (
  pharmacy_id, purchase_order_id, medicine_id, ordered_quantity, unit_cost, notes
) on public.purchase_order_items to authenticated;
grant update (ordered_quantity, unit_cost, notes)
  on public.purchase_order_items to authenticated;

grant insert (
  pharmacy_id, supplier_id, purchase_order_id, invoice_number, invoice_date,
  status, currency_code, notes, created_by
) on public.supplier_invoices to authenticated;
grant update (
  supplier_id, purchase_order_id, invoice_number, invoice_date, status,
  currency_code, notes
) on public.supplier_invoices to authenticated;
grant insert (
  pharmacy_id, supplier_invoice_id, medicine_id, quantity, unit_cost, tax_rate
) on public.supplier_invoice_items to authenticated;
grant update (quantity, unit_cost, tax_rate)
  on public.supplier_invoice_items to authenticated;

grant insert (
  pharmacy_id, location_id, medicine_id, category_id, low_stock_threshold,
  expiry_warning_days, is_enabled, created_by
) on public.alert_settings to authenticated;
grant update (
  location_id, medicine_id, category_id, low_stock_threshold,
  expiry_warning_days, is_enabled
) on public.alert_settings to authenticated;
grant insert (pharmacy_id, setting_key, setting_value, updated_by)
  on public.system_settings to authenticated;
grant update (setting_key, setting_value)
  on public.system_settings to authenticated;

revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.set_system_setting_actor() from public, anon, authenticated;
revoke all on function public.create_profile_for_auth_user() from public, anon, authenticated;
revoke all on function public.audit_pharmacy_row_change() from public, anon, authenticated;
revoke all on function public.refresh_purchase_order_totals() from public, anon, authenticated;
revoke all on function public.refresh_supplier_invoice_totals() from public, anon, authenticated;
revoke all on function public.lock_purchase_order_item_parent() from public, anon, authenticated;
revoke all on function public.lock_supplier_invoice_item_parent() from public, anon, authenticated;
revoke all on function public.guard_supplier_invoice_item_state() from public, anon, authenticated;
revoke all on function public.current_user_is_active() from public, anon, authenticated;
revoke all on function public.is_pharmacy_member(uuid) from public, anon, authenticated;
revoke all on function public.is_pharmacy_admin(uuid) from public, anon, authenticated;
revoke all on function public.create_pharmacy(text, text, text, text) from public, anon, authenticated;
revoke all on function public.set_pharmacy_membership(uuid, uuid, public.app_role, boolean)
  from public, anon, authenticated;
revoke all on function public.track_batch_quantity_change() from public, anon, authenticated;
revoke all on function public.guard_purchase_order_receipts() from public, anon, authenticated;
revoke all on function public.guard_purchase_order_status() from public, anon, authenticated;
revoke all on function public.guard_purchase_order_header() from public, anon, authenticated;
revoke all on function public.guard_supplier_invoice_state() from public, anon, authenticated;

grant execute on function public.current_user_is_active() to authenticated;
grant execute on function public.is_pharmacy_member(uuid) to authenticated;
grant execute on function public.is_pharmacy_admin(uuid) to authenticated;
grant execute on function public.create_pharmacy(text, text, text, text) to authenticated;
grant execute on function public.set_pharmacy_membership(uuid, uuid, public.app_role, boolean)
  to authenticated;

create function public.add_stock(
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
  ) then
    raise exception 'Supplier not found in this pharmacy';
  end if;

  perform set_config('app.inventory_movement_type', 'adjustment', true);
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

create function public.receive_purchase_order(
  p_pharmacy_id uuid,
  p_purchase_order_id uuid,
  p_idempotency_key uuid,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $$
declare
  v_order public.purchase_orders%rowtype;
  v_input record;
  v_order_item public.purchase_order_items%rowtype;
  v_batch_id uuid;
  v_receipt_id uuid;
  v_existing_order_id uuid;
  v_existing_receiver uuid;
  v_all_received boolean;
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
  if p_idempotency_key is null then
    raise exception 'An idempotency key is required';
  end if;

  select id, purchase_order_id, received_by
  into v_receipt_id, v_existing_order_id, v_existing_receiver
  from public.purchase_order_receipts
  where pharmacy_id = p_pharmacy_id
    and idempotency_key = p_idempotency_key;
  if found then
    if v_existing_order_id <> p_purchase_order_id
      or v_existing_receiver <> auth.uid()
    then
      raise exception 'Idempotency key already belongs to another receipt';
    end if;
    return v_receipt_id;
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) = 0
    or jsonb_array_length(p_items) > 100
  then
    raise exception 'A receipt must contain between 1 and 100 lines';
  end if;

  insert into public.purchase_order_receipts (
    pharmacy_id,
    purchase_order_id,
    received_by,
    idempotency_key
  )
  values (
    p_pharmacy_id,
    p_purchase_order_id,
    auth.uid(),
    p_idempotency_key
  )
  on conflict (pharmacy_id, idempotency_key) do nothing
  returning id into v_receipt_id;

  if v_receipt_id is null then
    select id, purchase_order_id, received_by
    into v_receipt_id, v_existing_order_id, v_existing_receiver
    from public.purchase_order_receipts
    where pharmacy_id = p_pharmacy_id
      and idempotency_key = p_idempotency_key;
    if v_existing_order_id <> p_purchase_order_id
      or v_existing_receiver <> auth.uid()
    then
      raise exception 'Idempotency key already belongs to another receipt';
    end if;
    return v_receipt_id;
  end if;

  select * into v_order
  from public.purchase_orders
  where id = p_purchase_order_id and pharmacy_id = p_pharmacy_id
  for update;
  if not found then
    raise exception 'Purchase order not found in this pharmacy';
  end if;
  if v_order.status not in ('submitted', 'partially_received') then
    raise exception 'Only submitted or partially received orders can be received';
  end if;

  for v_input in
    select *
    from jsonb_to_recordset(p_items) as x(
      purchase_order_item_id uuid,
      batch_number text,
      expiry_date date,
      selling_price numeric,
      quantity integer
    )
  loop
    if v_input.purchase_order_item_id is null
      or v_input.quantity is null or v_input.quantity <= 0
      or v_input.batch_number is null or length(btrim(v_input.batch_number)) = 0
      or v_input.expiry_date is null or v_input.expiry_date < current_date
      or v_input.selling_price is null or v_input.selling_price < 0
    then
      raise exception 'Receipt lines require a valid item, quantity, unexpired batch, and selling price';
    end if;

    select poi.* into v_order_item
    from public.purchase_order_items poi
    where poi.id = v_input.purchase_order_item_id
      and poi.pharmacy_id = p_pharmacy_id
      and poi.purchase_order_id = p_purchase_order_id
    for update;
    if not found then
      raise exception 'Purchase order item does not belong to this order';
    end if;
    if v_input.quantity > v_order_item.ordered_quantity - v_order_item.received_quantity then
      raise exception 'Receipt quantity exceeds the outstanding order quantity';
    end if;

    perform set_config('app.inventory_movement_type', 'receipt', true);
    perform set_config('app.inventory_source_type', 'purchase_order_receipt', true);
    perform set_config('app.inventory_source_id', v_receipt_id::text, true);
    perform set_config('app.inventory_idempotency_key', '', true);
    perform set_config(
      'app.inventory_note',
      'Purchase order ' || v_order.order_number,
      true
    );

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
      v_order.location_id,
      v_order_item.medicine_id,
      v_order.supplier_id,
      btrim(v_input.batch_number),
      v_input.expiry_date,
      v_order_item.unit_cost,
      v_input.selling_price,
      v_input.quantity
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
      raise exception 'Existing batch metadata does not match the receipt';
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
      p_purchase_order_id,
      v_receipt_id,
      v_order_item.id,
      v_order.location_id,
      v_order_item.medicine_id,
      v_batch_id,
      v_input.quantity,
      v_order_item.unit_cost
    );

    perform set_config('app.po_receiving', 'on', true);
    update public.purchase_order_items
    set received_quantity = received_quantity + v_input.quantity,
        updated_at = now()
    where id = v_order_item.id and pharmacy_id = p_pharmacy_id;

  end loop;

  select not exists (
    select 1
    from public.purchase_order_items poi
    where poi.purchase_order_id = p_purchase_order_id
      and poi.pharmacy_id = p_pharmacy_id
      and poi.received_quantity < poi.ordered_quantity
  ) into v_all_received;

  perform set_config('app.po_receiving', 'on', true);
  update public.purchase_orders
  set status = case
        when v_all_received then 'received'::public.purchase_order_status
        else 'partially_received'::public.purchase_order_status
      end,
      updated_at = now()
  where id = p_purchase_order_id and pharmacy_id = p_pharmacy_id;

  perform set_config('app.po_receiving', '', true);
  perform set_config('app.inventory_movement_type', '', true);
  perform set_config('app.inventory_source_type', '', true);
  perform set_config('app.inventory_source_id', '', true);
  perform set_config('app.inventory_idempotency_key', '', true);
  perform set_config('app.inventory_note', '', true);
  return v_receipt_id;
end;
$$;

create function public.post_sale(
  p_pharmacy_id uuid,
  p_location_id uuid,
  p_customer_id uuid,
  p_payment_method public.payment_method,
  p_idempotency_key uuid,
  p_items jsonb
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
  v_item record;
  v_batch public.medicine_batches%rowtype;
  v_tax_rate numeric(5, 2);
  v_remaining integer;
  v_take integer;
  v_subtotal numeric(14, 2);
  v_tax_amount numeric(14, 2);
  v_existing_cashier uuid;
begin
  if v_actor_id is null or not public.is_pharmacy_member(p_pharmacy_id) then
    raise exception 'Active pharmacy membership is required';
  end if;
  if p_idempotency_key is null then
    raise exception 'An idempotency key is required';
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

  select currency_code into v_currency_code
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

  insert into public.sales (
    pharmacy_id,
    location_id,
    customer_id,
    cashier_id,
    idempotency_key,
    payment_method,
    currency_code
  )
  values (
    p_pharmacy_id,
    p_location_id,
    p_customer_id,
    v_actor_id,
    p_idempotency_key,
    p_payment_method,
    v_currency_code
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
        and b.expiry_date >= current_date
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

  select coalesce(sum(line_subtotal), 0), coalesce(sum(line_tax), 0)
  into v_subtotal, v_tax_amount
  from public.sale_items
  where sale_id = v_sale_id and pharmacy_id = p_pharmacy_id;

  update public.sales
  set subtotal = v_subtotal,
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

create function public.process_customer_return(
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
  v_refund_total numeric(14, 2);
begin
  if v_actor_id is null or not public.is_pharmacy_member(p_pharmacy_id) then
    raise exception 'Active pharmacy membership is required';
  end if;
  if not exists (
    select 1 from public.pharmacies
    where id = p_pharmacy_id and is_active
  ) then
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

  insert into public.customer_returns (
    pharmacy_id,
    location_id,
    sale_id,
    processed_by,
    idempotency_key,
    refund_method,
    currency_code,
    reason
  )
  values (
    p_pharmacy_id,
    v_sale.location_id,
    v_sale.id,
    v_actor_id,
    p_idempotency_key,
    p_refund_method,
    v_sale.currency_code,
    nullif(btrim(p_reason), '')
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
    if v_input.restock and v_sale_item.expiry_date < current_date then
      raise exception 'Expired items cannot be returned to available stock';
    end if;

    select coalesce(sum(cri.quantity), 0)::integer into v_previously_returned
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
      restocked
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
      v_input.restock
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

create function public.process_supplier_return(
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
  v_input record;
  v_batch public.medicine_batches%rowtype;
  v_return_total numeric(14, 2);
begin
  if v_actor_id is null or not public.is_pharmacy_admin(p_pharmacy_id) then
    raise exception 'Pharmacy administrator permission is required';
  end if;
  select currency_code into v_currency_code
  from public.pharmacies
  where id = p_pharmacy_id and is_active;
  if not found then
    raise exception 'Pharmacy is inactive';
  end if;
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
  if p_reason is null or length(btrim(p_reason)) = 0 then
    raise exception 'A supplier return reason is required';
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
    where id = p_location_id and pharmacy_id = p_pharmacy_id
  ) then
    raise exception 'Location not found in this pharmacy';
  end if;
  if not exists (
    select 1 from public.suppliers
    where id = p_supplier_id and pharmacy_id = p_pharmacy_id
  ) then
    raise exception 'Supplier not found in this pharmacy';
  end if;

  insert into public.supplier_returns (
    pharmacy_id,
    location_id,
    supplier_id,
    processed_by,
    idempotency_key,
    currency_code,
    reason
  )
  values (
    p_pharmacy_id,
    p_location_id,
    p_supplier_id,
    v_actor_id,
    p_idempotency_key,
    v_currency_code,
    btrim(p_reason)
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
    perform set_config('app.inventory_note', left(btrim(p_reason), 500), true);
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

revoke all on function public.add_stock(
  uuid, uuid, uuid, uuid, text, date, numeric, numeric, integer, text, uuid
) from public, anon, authenticated;
revoke all on function public.receive_purchase_order(uuid, uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.post_sale(
  uuid, uuid, uuid, public.payment_method, uuid, jsonb
) from public, anon, authenticated;
revoke all on function public.process_customer_return(
  uuid, uuid, public.payment_method, uuid, jsonb, text
) from public, anon, authenticated;
revoke all on function public.process_supplier_return(
  uuid, uuid, uuid, uuid, jsonb, text
) from public, anon, authenticated;

grant execute on function public.add_stock(
  uuid, uuid, uuid, uuid, text, date, numeric, numeric, integer, text, uuid
) to authenticated;
grant execute on function public.receive_purchase_order(uuid, uuid, uuid, jsonb)
  to authenticated;
grant execute on function public.post_sale(
  uuid, uuid, uuid, public.payment_method, uuid, jsonb
) to authenticated;
grant execute on function public.process_customer_return(
  uuid, uuid, public.payment_method, uuid, jsonb, text
) to authenticated;
grant execute on function public.process_supplier_return(
  uuid, uuid, uuid, uuid, jsonb, text
) to authenticated;
