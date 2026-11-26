begin;

alter function public.get_pharmacy_alerts(uuid) security definer;
alter function public.get_pharmacy_reports(uuid, date, date) security definer;

notify pgrst, 'reload schema';

commit;
