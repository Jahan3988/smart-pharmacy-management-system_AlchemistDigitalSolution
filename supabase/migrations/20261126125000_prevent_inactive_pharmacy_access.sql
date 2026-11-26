begin;

create or replace function public.is_pharmacy_admin(p_pharmacy_id uuid)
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
        and pm.role = 'admin'
        and pm.is_active
        and p.is_active
        and ph.is_active
    );
$$;

revoke update (is_active) on table public.pharmacies from authenticated;

notify pgrst, 'reload schema';

commit;
