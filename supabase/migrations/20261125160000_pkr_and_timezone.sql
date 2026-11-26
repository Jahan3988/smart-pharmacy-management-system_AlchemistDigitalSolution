begin;

alter table public.pharmacies
  alter column currency_code set default 'PKR',
  alter column time_zone set default 'Asia/Karachi';

update public.pharmacies
set currency_code = 'PKR',
    time_zone = case when time_zone = 'UTC' then 'Asia/Karachi' else time_zone end;

update public.supplier_invoices set currency_code = 'PKR'
where currency_code <> 'PKR';
update public.sales set currency_code = 'PKR'
where currency_code <> 'PKR';
update public.customer_returns set currency_code = 'PKR'
where currency_code <> 'PKR';
update public.supplier_returns set currency_code = 'PKR'
where currency_code <> 'PKR';

create or replace function public.create_pharmacy(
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
  if p_currency_code is distinct from 'PKR' then
    raise exception 'This system is configured for PKR currency';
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

notify pgrst, 'reload schema';

commit;
