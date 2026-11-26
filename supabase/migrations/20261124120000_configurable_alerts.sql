begin;

alter table public.alert_settings
  alter column expiry_warning_days drop not null,
  alter column expiry_warning_days drop default;

create function public.get_pharmacy_alerts(p_pharmacy_id uuid)
returns table (
  alert_type text,
  medicine_id uuid,
  medicine_name text,
  category_name text,
  location_id uuid,
  location_name text,
  batch_id uuid,
  batch_number text,
  remaining_quantity integer,
  location_stock_quantity integer,
  expiry_date date,
  days_remaining integer,
  threshold integer
)
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, auth
as $$
declare
  v_time_zone text;
  v_today date;
  v_global_expiry_days integer;
begin
  if auth.uid() is null or not public.is_pharmacy_admin(p_pharmacy_id) then
    raise exception 'Pharmacy administrator permission is required';
  end if;

  select p.time_zone into v_time_zone
  from public.pharmacies p
  where p.id = p_pharmacy_id and p.is_active;
  if not found then
    raise exception 'Active pharmacy not found';
  end if;
  v_today := (now() at time zone v_time_zone)::date;

  select coalesce(a.expiry_warning_days, 30)
  into v_global_expiry_days
  from public.alert_settings a
  where a.pharmacy_id = p_pharmacy_id
    and a.location_id is null
    and a.medicine_id is null
    and a.category_id is null
    and a.is_enabled;
  v_global_expiry_days := coalesce(v_global_expiry_days, 30);

  return query
  with active_batches as (
    select
      b.id as batch_id,
      b.medicine_id,
      m.name as medicine_name,
      m.category_id,
      c.name as category_name,
      b.location_id,
      l.name as location_name,
      b.batch_number,
      b.available_quantity,
      b.expiry_date,
      coalesce((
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
          and a.category_id = m.category_id
      ), (
        select a.expiry_warning_days
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id is null
          and a.category_id = m.category_id
      ), (
        select a.expiry_warning_days
        from public.alert_settings a
        where a.pharmacy_id = p_pharmacy_id
          and a.is_enabled
          and a.location_id = b.location_id
          and a.medicine_id is null
          and a.category_id is null
      ), v_global_expiry_days) as expiry_warning_days
    from public.medicine_batches b
    join public.medicines m
      on m.id = b.medicine_id and m.pharmacy_id = b.pharmacy_id
    join public.categories c
      on c.id = m.category_id and c.pharmacy_id = m.pharmacy_id
    join public.locations l
      on l.id = b.location_id and l.pharmacy_id = b.pharmacy_id
    where b.pharmacy_id = p_pharmacy_id
      and b.available_quantity > 0
      and m.is_active
      and l.is_active
  ),
  expiry_alerts as (
    select
      case
        when b.expiry_date < v_today then 'expired'
        else 'expiring_soon'
      end as kind,
      b.medicine_id,
      b.medicine_name,
      b.category_name,
      b.location_id,
      b.location_name,
      b.batch_id,
      b.batch_number,
      b.available_quantity as remaining_quantity,
      b.expiry_date - v_today as days_remaining,
      b.expiry_date,
      null::integer as threshold,
      null::integer as location_stock_quantity
    from active_batches b
    where b.expiry_date < v_today
       or (
         b.expiry_date >= v_today
         and b.expiry_date <= v_today + b.expiry_warning_days
       )
  ),
  stock_by_location as (
    select
      m.id as medicine_id,
      m.name as medicine_name,
      m.category_id,
      c.name as category_name,
      m.minimum_stock,
      l.id as location_id,
      l.name as location_name,
      coalesce(sum(b.available_quantity) filter (
        where b.expiry_date >= v_today
      ), 0)::integer as available_quantity
    from public.medicines m
    join public.categories c
      on c.id = m.category_id and c.pharmacy_id = m.pharmacy_id
    join public.locations l
      on l.pharmacy_id = m.pharmacy_id and l.is_active
    left join public.medicine_batches b
      on b.pharmacy_id = m.pharmacy_id
     and b.medicine_id = m.id
     and b.location_id = l.id
     and b.available_quantity > 0
    where m.pharmacy_id = p_pharmacy_id
      and m.is_active
    group by m.id, m.name, m.category_id, c.name, m.minimum_stock, l.id, l.name
  ),
  threshold_values as (
    select
      s.*,
      sum(s.available_quantity) over (
        partition by s.medicine_id
      )::integer as total_available_quantity,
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
      )) as configured_threshold
    from stock_by_location s
  ),
  low_stock as (
    select
      s.*,
      coalesce(s.configured_threshold, nullif(s.minimum_stock, 0)) as threshold
    from threshold_values s
    where (
      s.configured_threshold is not null
      and s.available_quantity <= s.configured_threshold
    ) or (
      s.configured_threshold is null
      and s.minimum_stock > 0
      and s.total_available_quantity <= s.minimum_stock
    )
  ),
  low_stock_alerts as (
    select
      s.medicine_id,
      s.medicine_name,
      s.category_name,
      s.location_id,
      s.location_name,
      b.id as batch_id,
      b.batch_number,
      coalesce(b.available_quantity, 0)::integer as remaining_quantity,
      s.available_quantity as location_stock_quantity,
      b.expiry_date,
      case when b.id is null then null else b.expiry_date - v_today end
        as days_remaining,
      s.threshold
    from low_stock s
    left join public.medicine_batches b
      on b.pharmacy_id = p_pharmacy_id
     and b.medicine_id = s.medicine_id
     and b.location_id = s.location_id
     and b.expiry_date >= v_today
     and b.available_quantity > 0
  )
  select
    e.kind,
    e.medicine_id,
    e.medicine_name,
    e.category_name,
    e.location_id,
    e.location_name,
    e.batch_id,
    e.batch_number,
    e.remaining_quantity,
    e.location_stock_quantity,
    e.expiry_date,
    e.days_remaining,
    e.threshold
  from expiry_alerts e
  union all
  select
    'low_stock',
    l.medicine_id,
    l.medicine_name,
    l.category_name,
    l.location_id,
    l.location_name,
    l.batch_id,
    l.batch_number,
    l.remaining_quantity,
    l.location_stock_quantity,
    l.expiry_date,
    l.days_remaining,
    l.threshold
  from low_stock_alerts l
  order by 1, 12 nulls last, 2, 7;
end;
$$;

revoke all on function public.get_pharmacy_alerts(uuid)
  from public, anon;
grant execute on function public.get_pharmacy_alerts(uuid) to authenticated;

commit;
