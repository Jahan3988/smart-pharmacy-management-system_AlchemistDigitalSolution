alter table public.medicines
  add column unit text not null default 'unit'
    check (length(btrim(unit)) between 1 and 40),
  add column minimum_stock integer not null default 0
    check (minimum_stock >= 0);

create unique index categories_pharmacy_name_ci_unique
  on public.categories (pharmacy_id, lower(name));

create index sales_dashboard_date_idx
  on public.sales (pharmacy_id, created_at desc)
  include (total_amount)
  where status = 'completed';

create index customer_returns_dashboard_date_idx
  on public.customer_returns (pharmacy_id, created_at desc)
  where status = 'completed';

create index batches_dashboard_expiry_idx
  on public.medicine_batches (pharmacy_id, expiry_date, medicine_id, location_id)
  where available_quantity > 0;

create function public.seed_default_categories_for_pharmacy()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.categories (pharmacy_id, name)
  select new.id, defaults.name
  from (
    values
      ('Tablets'),
      ('Capsules'),
      ('Syrups'),
      ('Injections'),
      ('Drops'),
      ('Ointments'),
      ('Creams'),
      ('Medical Devices'),
      ('Surgical Equipment'),
      ('Nutraceuticals'),
      ('Other')
  ) as defaults(name)
  on conflict do nothing;

  return new;
end;
$$;

revoke all on function public.seed_default_categories_for_pharmacy()
  from public, anon, authenticated;

create trigger pharmacies_seed_default_categories
after insert on public.pharmacies
for each row
execute function public.seed_default_categories_for_pharmacy();

insert into public.categories (pharmacy_id, name)
select p.id, defaults.name
from public.pharmacies p
cross join (
  values
    ('Tablets'),
    ('Capsules'),
    ('Syrups'),
    ('Injections'),
    ('Drops'),
    ('Ointments'),
    ('Creams'),
    ('Medical Devices'),
    ('Surgical Equipment'),
    ('Nutraceuticals'),
    ('Other')
) as defaults(name)
on conflict do nothing;

create view public.medicine_batch_dashboard
with (security_barrier = true)
as
select
  b.pharmacy_id,
  b.location_id,
  b.medicine_id,
  m.category_id,
  b.expiry_date,
  b.available_quantity
from public.medicine_batches b
join public.medicines m
  on m.id = b.medicine_id
 and m.pharmacy_id = b.pharmacy_id
where public.is_pharmacy_member(b.pharmacy_id);

revoke all on public.medicine_batch_dashboard from public, anon, authenticated;
grant select on public.medicine_batch_dashboard to authenticated;

create function public.get_pharmacy_dashboard_summary(p_pharmacy_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, auth
as $$
declare
  v_role public.app_role;
  v_currency_code text;
  v_time_zone text;
  v_today date;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_month_start timestamptz;
  v_month_end timestamptz;
  v_expiry_warning_days integer;
  v_has_low_stock_thresholds boolean;
  v_daily_sales numeric(14, 2);
  v_monthly_sales numeric(14, 2);
  v_gross_profit numeric(14, 2);
  v_stock_valuation numeric(14, 2);
  v_pending_purchase_orders bigint;
  v_total_medicines bigint;
  v_expired_medicines bigint;
  v_expiring_medicines bigint;
  v_low_stock_medicines bigint;
  v_revenue_chart jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not public.is_pharmacy_member(p_pharmacy_id) then
    raise exception 'Active pharmacy membership is required';
  end if;

  select pm.role
  into v_role
  from public.pharmacy_memberships pm
  where pm.pharmacy_id = p_pharmacy_id
    and pm.user_id = auth.uid()
    and pm.is_active;

  select p.currency_code, p.time_zone
  into v_currency_code, v_time_zone
  from public.pharmacies p
  where p.id = p_pharmacy_id
    and p.is_active;

  if not found then
    raise exception 'Active pharmacy is required';
  end if;

  v_today := (now() at time zone v_time_zone)::date;
  v_day_start := v_today::timestamp at time zone v_time_zone;
  v_day_end := (v_today + 1)::timestamp at time zone v_time_zone;
  v_month_start := date_trunc('month', v_today::timestamp) at time zone v_time_zone;
  v_month_end := (date_trunc('month', v_today::timestamp) + interval '1 month')
    at time zone v_time_zone;

  select a.expiry_warning_days
  into v_expiry_warning_days
  from public.alert_settings a
  where a.pharmacy_id = p_pharmacy_id
    and a.location_id is null
    and a.medicine_id is null
    and a.category_id is null
    and a.is_enabled
  limit 1;
  v_expiry_warning_days := coalesce(v_expiry_warning_days, 30);

  select exists (
    select 1
    from public.alert_settings a
    where a.pharmacy_id = p_pharmacy_id
      and a.is_enabled
      and a.low_stock_threshold is not null
  ) or exists (
    select 1
    from public.medicines m
    where m.pharmacy_id = p_pharmacy_id
      and m.is_active
      and m.minimum_stock > 0
  )
  into v_has_low_stock_thresholds;

  select count(*)
  into v_total_medicines
  from public.medicines m
  where m.pharmacy_id = p_pharmacy_id;

  select count(distinct b.medicine_id)
  into v_expired_medicines
  from public.medicine_batch_dashboard b
  where b.pharmacy_id = p_pharmacy_id
    and b.available_quantity > 0
    and b.expiry_date < v_today;

  select count(distinct b.medicine_id)
  into v_expiring_medicines
  from public.medicine_batch_dashboard b
  where b.pharmacy_id = p_pharmacy_id
    and b.available_quantity > 0
    and b.expiry_date >= v_today
    and b.expiry_date <= v_today + coalesce((
      select a.expiry_warning_days
      from public.alert_settings a
      where a.pharmacy_id = p_pharmacy_id
        and a.is_enabled
        and a.location_id = b.location_id
        and a.medicine_id = b.medicine_id
    ), (
      select a.expiry_warning_days
      from public.alert_settings a
      where a.pharmacy_id = p_pharmacy_id
        and a.is_enabled
        and a.location_id is null
        and a.medicine_id = b.medicine_id
    ), (
      select a.expiry_warning_days
      from public.alert_settings a
      where a.pharmacy_id = p_pharmacy_id
        and a.is_enabled
        and a.location_id = b.location_id
        and a.category_id = b.category_id
    ), (
      select a.expiry_warning_days
      from public.alert_settings a
      where a.pharmacy_id = p_pharmacy_id
        and a.is_enabled
        and a.location_id is null
        and a.category_id = b.category_id
    ), (
      select a.expiry_warning_days
      from public.alert_settings a
      where a.pharmacy_id = p_pharmacy_id
        and a.is_enabled
        and a.location_id = b.location_id
        and a.medicine_id is null
        and a.category_id is null
    ), v_expiry_warning_days);

  with stock_by_location as (
    select
      m.id as medicine_id,
      m.category_id,
      m.minimum_stock,
      l.id as location_id,
      coalesce(sum(b.available_quantity) filter (
        where b.expiry_date >= v_today
      ), 0) as available_quantity
    from public.medicines m
    cross join public.locations l
    left join public.medicine_batch_dashboard b
      on b.pharmacy_id = m.pharmacy_id
     and b.medicine_id = m.id
     and b.location_id = l.id
    where m.pharmacy_id = p_pharmacy_id
      and m.is_active
      and l.pharmacy_id = p_pharmacy_id
      and l.is_active
    group by m.id, m.category_id, m.minimum_stock, l.id
  ),
  stock_with_thresholds as (
    select
      s.medicine_id,
      s.minimum_stock,
      s.available_quantity,
      sum(s.available_quantity) over (
        partition by s.medicine_id
      ) as total_available_quantity,
      coalesce((
        select a.low_stock_threshold
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id = s.location_id
          and a.medicine_id = s.medicine_id
      ), (
        select a.low_stock_threshold
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id is null
          and a.medicine_id = s.medicine_id
      ), (
        select a.low_stock_threshold
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id = s.location_id
          and a.category_id = s.category_id
      ), (
        select a.low_stock_threshold
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id is null
          and a.category_id = s.category_id
      ), (
        select a.low_stock_threshold
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id = s.location_id
          and a.medicine_id is null
          and a.category_id is null
      ), (
        select a.low_stock_threshold
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id is null
          and a.medicine_id is null
          and a.category_id is null
      )) as low_stock_threshold
    from stock_by_location s
  )
  select count(distinct s.medicine_id)
  into v_low_stock_medicines
  from stock_with_thresholds s
  where (
    s.low_stock_threshold is not null
    and s.available_quantity <= s.low_stock_threshold
  ) or (
    s.low_stock_threshold is null
    and s.minimum_stock > 0
    and s.total_available_quantity <= s.minimum_stock
  );

  if v_role = 'admin' then
    select coalesce(sum(s.subtotal), 0)
    into v_daily_sales
    from public.sales s
    where s.pharmacy_id = p_pharmacy_id
      and s.status = 'completed'
      and s.created_at >= v_day_start
      and s.created_at < v_day_end;

    select coalesce(sum(s.subtotal), 0)
    into v_monthly_sales
    from public.sales s
    where s.pharmacy_id = p_pharmacy_id
      and s.status = 'completed'
      and s.created_at >= v_month_start
      and s.created_at < v_month_end;

    select
      coalesce(sum(
        si.line_subtotal
        - si.line_discount_amount
        - (si.quantity * batch.purchase_price)
      ), 0)
    into v_gross_profit
    from public.sales s
    join public.sale_items si
      on si.sale_id = s.id
     and si.pharmacy_id = s.pharmacy_id
    join public.medicine_batch_costs batch
      on batch.id = si.batch_id
     and batch.pharmacy_id = si.pharmacy_id
    where s.pharmacy_id = p_pharmacy_id
      and s.status = 'completed'
      and s.created_at >= v_month_start
      and s.created_at < v_month_end;

    v_gross_profit := v_gross_profit + coalesce((
      select sum(
        (case
          when item.restocked then batch.purchase_price * item.quantity
          else 0
        end) - (item.line_total - item.line_tax_amount)
      )
      from public.customer_returns r
      join public.customer_return_items item
        on item.customer_return_id = r.id
       and item.pharmacy_id = r.pharmacy_id
      join public.medicine_batch_costs batch
        on batch.id = item.batch_id
       and batch.pharmacy_id = item.pharmacy_id
      where r.pharmacy_id = p_pharmacy_id
        and r.status = 'completed'
        and r.created_at >= v_month_start
        and r.created_at < v_month_end
    ), 0);

    select coalesce(sum(batch.available_quantity * batch.purchase_price), 0)
    into v_stock_valuation
    from public.medicine_batch_costs batch
    where batch.pharmacy_id = p_pharmacy_id
      and batch.available_quantity > 0
      and batch.expiry_date >= v_today;

    select count(*)
    into v_pending_purchase_orders
    from public.purchase_orders po
    where po.pharmacy_id = p_pharmacy_id
      and po.status in ('draft', 'submitted', 'partially_received');

    select coalesce(jsonb_agg(
      jsonb_build_object(
        'date', to_char(days.day::date, 'YYYY-MM-DD'),
        'revenue', coalesce(daily.total, 0)
      )
      order by days.day
    ), '[]'::jsonb)
    into v_revenue_chart
    from generate_series(
      (v_today - 29)::timestamp,
      v_today::timestamp,
      interval '1 day'
    ) as days(day)
    left join lateral (
      select sum(s.subtotal) as total
      from public.sales s
      where s.pharmacy_id = p_pharmacy_id
        and s.status = 'completed'
        and s.created_at >= (days.day::date::timestamp at time zone v_time_zone)
        and s.created_at < ((days.day::date + 1)::timestamp at time zone v_time_zone)
    ) daily on true;
  end if;

  return jsonb_build_object(
    'currency_code', v_currency_code,
    'daily_sales', v_daily_sales,
    'monthly_sales', v_monthly_sales,
    'gross_profit', v_gross_profit,
    'stock_valuation', v_stock_valuation,
    'pending_purchase_orders', v_pending_purchase_orders,
    'total_medicines', v_total_medicines,
    'expired_medicines', v_expired_medicines,
    'expiring_medicines', v_expiring_medicines,
    'low_stock_medicines',
      case when v_has_low_stock_thresholds then v_low_stock_medicines else null end,
    'expiry_warning_days', v_expiry_warning_days,
    'revenue_chart', v_revenue_chart
  );
end;
$$;

revoke all on function public.get_pharmacy_dashboard_summary(uuid)
  from public, anon;
grant execute on function public.get_pharmacy_dashboard_summary(uuid)
  to authenticated;

create function public.get_pharmacy_categories(
  p_pharmacy_id uuid,
  p_search text default null,
  p_status text default 'all'
)
returns table (
  id uuid,
  name text,
  description text,
  is_active boolean,
  created_at timestamptz,
  medicine_count bigint
)
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, auth
as $$
begin
  if auth.uid() is null or not public.is_pharmacy_admin(p_pharmacy_id) then
    raise exception 'Pharmacy administrator permission is required';
  end if;
  if p_status not in ('all', 'active', 'inactive') then
    raise exception 'Unsupported category status filter';
  end if;
  if p_search is not null and length(p_search) > 100 then
    raise exception 'Category search must not exceed 100 characters';
  end if;

  return query
  select
    c.id,
    c.name,
    c.description,
    c.is_active,
    c.created_at,
    count(m.id) as medicine_count
  from public.categories c
  left join public.medicines m
    on m.category_id = c.id
   and m.pharmacy_id = c.pharmacy_id
  where c.pharmacy_id = p_pharmacy_id
    and (
      p_search is null
      or c.name ilike '%' || p_search || '%'
    )
    and (
      p_status = 'all'
      or (p_status = 'active' and c.is_active)
      or (p_status = 'inactive' and not c.is_active)
    )
  group by c.id
  order by c.name;
end;
$$;

revoke all on function public.get_pharmacy_categories(uuid, text, text)
  from public, anon;
grant execute on function public.get_pharmacy_categories(uuid, text, text)
  to authenticated;
