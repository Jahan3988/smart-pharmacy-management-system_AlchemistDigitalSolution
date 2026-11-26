begin;

create function public.get_pharmacy_reports(
  p_pharmacy_id uuid,
  p_start_date date,
  p_end_date date
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = pg_catalog, public, auth
as $$
declare
  v_time_zone text;
  v_currency_code text;
  v_today date;
  v_range_start timestamptz;
  v_range_end timestamptz;
  v_sales_count bigint;
  v_sales_revenue numeric(14, 2);
  v_discount_total numeric(14, 2);
  v_tax_collected numeric(14, 2);
  v_gross_sales_total numeric(14, 2);
  v_refund_count bigint;
  v_refund_total numeric(14, 2);
  v_refund_net_revenue numeric(14, 2);
  v_refund_tax numeric(14, 2);
  v_sold_cogs numeric(14, 2);
  v_restocked_cogs numeric(14, 2);
  v_daily_sales jsonb;
  v_monthly_sales jsonb;
  v_profit_loss jsonb;
  v_stock_valuation jsonb;
  v_expiry_report jsonb;
  v_purchase_report jsonb;
  v_supplier_returns jsonb;
  v_customer_returns jsonb;
  v_cashier_performance jsonb;
begin
  if auth.uid() is null or not public.is_pharmacy_admin(p_pharmacy_id) then
    raise exception 'Pharmacy administrator permission is required';
  end if;
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date then
    raise exception 'A valid reporting date range is required';
  end if;
  if p_end_date - p_start_date > 365 then
    raise exception 'Reporting date range cannot exceed 366 days';
  end if;

  select p.time_zone, p.currency_code into v_time_zone, v_currency_code
  from public.pharmacies p
  where p.id = p_pharmacy_id and p.is_active;
  if not found then
    raise exception 'Active pharmacy not found';
  end if;
  v_today := (now() at time zone v_time_zone)::date;
  v_range_start := p_start_date::timestamp at time zone v_time_zone;
  v_range_end := (p_end_date + 1)::timestamp at time zone v_time_zone;

  select
    count(*),
    coalesce(sum(s.subtotal), 0),
    coalesce(sum(s.discount_amount), 0),
    coalesce(sum(s.tax_amount), 0),
    coalesce(sum(s.total_amount), 0)
  into
    v_sales_count,
    v_sales_revenue,
    v_discount_total,
    v_tax_collected,
    v_gross_sales_total
  from public.sales s
  where s.pharmacy_id = p_pharmacy_id
    and s.status = 'completed'
    and s.created_at >= v_range_start
    and s.created_at < v_range_end;

  select
    count(*),
    coalesce(sum(r.refund_total), 0)
  into v_refund_count, v_refund_total
  from public.customer_returns r
  where r.pharmacy_id = p_pharmacy_id
    and r.status = 'completed'
    and r.created_at >= v_range_start
    and r.created_at < v_range_end;

  select
    coalesce(sum(item.line_total - item.line_tax_amount), 0),
    coalesce(sum(item.line_tax_amount), 0)
  into v_refund_net_revenue, v_refund_tax
  from public.customer_returns r
  join public.customer_return_items item
    on item.customer_return_id = r.id
   and item.pharmacy_id = r.pharmacy_id
  where r.pharmacy_id = p_pharmacy_id
    and r.status = 'completed'
    and r.created_at >= v_range_start
    and r.created_at < v_range_end;

  select coalesce(sum(item.quantity * batch.purchase_price), 0)
  into v_sold_cogs
  from public.sales s
  join public.sale_items item
    on item.sale_id = s.id
   and item.pharmacy_id = s.pharmacy_id
  join public.medicine_batch_costs batch
    on batch.id = item.batch_id
   and batch.pharmacy_id = item.pharmacy_id
  where s.pharmacy_id = p_pharmacy_id
    and s.status = 'completed'
    and s.created_at >= v_range_start
    and s.created_at < v_range_end;

  select coalesce(sum(item.quantity * batch.purchase_price), 0)
  into v_restocked_cogs
  from public.customer_returns r
  join public.customer_return_items item
    on item.customer_return_id = r.id
   and item.pharmacy_id = r.pharmacy_id
   and item.restocked
  join public.medicine_batch_costs batch
    on batch.id = item.batch_id
   and batch.pharmacy_id = item.pharmacy_id
  where r.pharmacy_id = p_pharmacy_id
    and r.status = 'completed'
    and r.created_at >= v_range_start
    and r.created_at < v_range_end;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'date', to_char(days.day::date, 'YYYY-MM-DD'),
      'sales', coalesce(sales.total, 0),
      'refunds', coalesce(refunds.total, 0),
      'net_revenue', coalesce(sales.total, 0) - coalesce(refunds.total, 0)
    )
    order by days.day
  ), '[]'::jsonb)
  into v_daily_sales
  from generate_series(
    p_start_date::timestamp,
    p_end_date::timestamp,
    interval '1 day'
  ) days(day)
  left join lateral (
    select sum(s.subtotal) as total
    from public.sales s
    where s.pharmacy_id = p_pharmacy_id
      and s.status = 'completed'
      and s.created_at >= (days.day::date::timestamp at time zone v_time_zone)
      and s.created_at < ((days.day::date + 1)::timestamp at time zone v_time_zone)
  ) sales on true
  left join lateral (
    select sum(item.line_total - item.line_tax_amount) as total
    from public.customer_returns r
    join public.customer_return_items item
      on item.customer_return_id = r.id
     and item.pharmacy_id = r.pharmacy_id
    where r.pharmacy_id = p_pharmacy_id
      and r.status = 'completed'
      and r.created_at >= (days.day::date::timestamp at time zone v_time_zone)
      and r.created_at < ((days.day::date + 1)::timestamp at time zone v_time_zone)
  ) refunds on true;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'month', to_char(months.month::date, 'YYYY-MM'),
      'sales', coalesce(sales.total, 0),
      'refunds', coalesce(refunds.total, 0),
      'net_revenue', coalesce(sales.total, 0) - coalesce(refunds.total, 0)
    )
    order by months.month
  ), '[]'::jsonb)
  into v_monthly_sales
  from generate_series(
    date_trunc('month', p_end_date::timestamp) - interval '11 months',
    date_trunc('month', p_end_date::timestamp),
    interval '1 month'
  ) months(month)
  left join lateral (
    select sum(s.subtotal) as total
    from public.sales s
    where s.pharmacy_id = p_pharmacy_id
      and s.status = 'completed'
      and s.created_at >= (months.month::date::timestamp at time zone v_time_zone)
      and s.created_at < (
        (months.month::date + interval '1 month')::timestamp at time zone v_time_zone
      )
  ) sales on true
  left join lateral (
    select sum(item.line_total - item.line_tax_amount) as total
    from public.customer_returns r
    join public.customer_return_items item
      on item.customer_return_id = r.id
     and item.pharmacy_id = r.pharmacy_id
    where r.pharmacy_id = p_pharmacy_id
      and r.status = 'completed'
      and r.created_at >= (months.month::date::timestamp at time zone v_time_zone)
      and r.created_at < (
        (months.month::date + interval '1 month')::timestamp at time zone v_time_zone
      )
  ) refunds on true;

  v_profit_loss := jsonb_build_object(
    'sales_count', v_sales_count,
    'sales_revenue', v_sales_revenue,
    'discounts', v_discount_total,
    'customer_refunds', v_refund_net_revenue,
    'net_revenue', v_sales_revenue - v_refund_net_revenue,
    'tax_collected', v_tax_collected - v_refund_tax,
    'net_collections', v_gross_sales_total - v_refund_total,
    'customer_return_count', v_refund_count,
    'cost_of_goods_sold', v_sold_cogs,
    'restocked_cost_reversal', v_restocked_cogs,
    'net_cost_of_goods_sold', v_sold_cogs - v_restocked_cogs,
    'gross_profit',
      (v_sales_revenue - v_refund_net_revenue)
        - (v_sold_cogs - v_restocked_cogs),
    'operating_expenses', null,
    'net_profit', null
  );

  select jsonb_build_object(
    'unexpired_quantity', coalesce(sum(batch.available_quantity) filter (
      where batch.expiry_date >= v_today
    ), 0),
    'unexpired_value', coalesce(sum(
      batch.available_quantity * batch.purchase_price
    ) filter (where batch.expiry_date >= v_today), 0),
    'expired_quantity', coalesce(sum(batch.available_quantity) filter (
      where batch.expiry_date < v_today
    ), 0),
    'expired_value', coalesce(sum(
      batch.available_quantity * batch.purchase_price
    ) filter (where batch.expiry_date < v_today), 0)
  )
  into v_stock_valuation
  from public.medicine_batch_costs batch
  where batch.pharmacy_id = p_pharmacy_id
    and batch.available_quantity > 0;

  select jsonb_build_object(
    'expired_batches', count(*) filter (where alert.alert_type = 'expired'),
    'expired_quantity', coalesce(sum(alert.remaining_quantity) filter (
      where alert.alert_type = 'expired'
    ), 0),
    'expired_value', coalesce(sum(
      alert.remaining_quantity * batch.purchase_price
    ) filter (where alert.alert_type = 'expired'), 0),
    'expiring_batches', count(*) filter (
      where alert.alert_type = 'expiring_soon'
    ),
    'expiring_quantity', coalesce(sum(alert.remaining_quantity) filter (
      where alert.alert_type = 'expiring_soon'
    ), 0),
    'expiring_value', coalesce(sum(
      alert.remaining_quantity * batch.purchase_price
    ) filter (where alert.alert_type = 'expiring_soon'), 0),
    'batches', coalesce(jsonb_agg(
      jsonb_build_object(
        'alert_type', alert.alert_type,
        'medicine_name', alert.medicine_name,
        'category_name', alert.category_name,
        'location_name', alert.location_name,
        'batch_number', alert.batch_number,
        'remaining_quantity', alert.remaining_quantity,
        'expiry_date', alert.expiry_date,
        'days_remaining', alert.days_remaining,
        'stock_value', alert.remaining_quantity * batch.purchase_price
      )
      order by alert.expiry_date, alert.medicine_name, alert.batch_number
    ) filter (where alert.alert_type in ('expired', 'expiring_soon')), '[]'::jsonb)
  )
  into v_expiry_report
  from public.get_pharmacy_alerts(p_pharmacy_id) alert
  join public.medicine_batch_costs batch
    on batch.id = alert.batch_id
   and batch.pharmacy_id = p_pharmacy_id
  where alert.alert_type in ('expired', 'expiring_soon');

  select jsonb_build_object(
    'purchase_order_count', (
      select count(*)
      from public.purchase_orders po
      where po.pharmacy_id = p_pharmacy_id
        and po.created_at >= v_range_start
        and po.created_at < v_range_end
    ),
    'ordered_value', (
      select coalesce(sum(po.subtotal), 0)
      from public.purchase_orders po
      where po.pharmacy_id = p_pharmacy_id
        and po.created_at >= v_range_start
        and po.created_at < v_range_end
        and po.status <> 'cancelled'
    ),
    'received_quantity', (
      select coalesce(sum(item.quantity), 0)
      from public.purchase_order_receipt_items item
      where item.pharmacy_id = p_pharmacy_id
        and item.created_at >= v_range_start
        and item.created_at < v_range_end
    ),
    'received_value', (
      select coalesce(sum(item.quantity * item.unit_cost), 0)
      from public.purchase_order_receipt_items item
      where item.pharmacy_id = p_pharmacy_id
        and item.created_at >= v_range_start
        and item.created_at < v_range_end
    ),
    'supplier_return_value', (
      select coalesce(sum(r.return_total), 0)
      from public.supplier_returns r
      where r.pharmacy_id = p_pharmacy_id
        and r.status = 'completed'
        and r.created_at >= v_range_start
        and r.created_at < v_range_end
    )
  )
  into v_purchase_report;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'return_number', r.return_number,
      'supplier_name', supplier.name,
      'reason', r.reason,
      'created_at', r.created_at,
      'return_total', r.return_total,
      'items', coalesce(return_items.items, '[]'::jsonb)
    )
    order by r.created_at desc
  ), '[]'::jsonb)
  into v_supplier_returns
  from public.supplier_returns r
  join public.suppliers supplier
    on supplier.id = r.supplier_id and supplier.pharmacy_id = r.pharmacy_id
  left join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'medicine_name', medicine.name,
        'batch_number', batch.batch_number,
        'quantity', item.quantity,
        'unit_cost', item.unit_cost,
        'line_total', item.line_total
      )
      order by medicine.name, batch.batch_number
    ) as items
    from public.supplier_return_items item
    join public.medicines medicine
      on medicine.id = item.medicine_id and medicine.pharmacy_id = item.pharmacy_id
    join public.medicine_batches batch
      on batch.id = item.batch_id
     and batch.pharmacy_id = item.pharmacy_id
     and batch.location_id = item.location_id
     and batch.medicine_id = item.medicine_id
    where item.supplier_return_id = r.id
      and item.pharmacy_id = r.pharmacy_id
  ) return_items on true
  where r.pharmacy_id = p_pharmacy_id
    and r.status = 'completed'
    and r.created_at >= v_range_start
    and r.created_at < v_range_end;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'return_number', r.return_number,
      'invoice_number', sale.invoice_number,
      'cashier_name', coalesce(profile.full_name, 'Pharmacy user'),
      'created_at', r.created_at,
      'refund_total', r.refund_total,
      'items', coalesce(return_items.items, '[]'::jsonb)
    )
    order by r.created_at desc
  ), '[]'::jsonb)
  into v_customer_returns
  from public.customer_returns r
  join public.sales sale
    on sale.id = r.sale_id and sale.pharmacy_id = r.pharmacy_id
  join public.profiles profile
    on profile.id = r.processed_by
  left join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'medicine_name', medicine.name,
        'batch_number', batch.batch_number,
        'quantity', item.quantity,
        'line_total', item.line_total,
        'restocked', item.restocked
      )
      order by medicine.name, batch.batch_number
    ) as items
    from public.customer_return_items item
    join public.medicines medicine
      on medicine.id = item.medicine_id and medicine.pharmacy_id = item.pharmacy_id
    join public.medicine_batches batch
      on batch.id = item.batch_id
     and batch.pharmacy_id = item.pharmacy_id
     and batch.location_id = item.location_id
     and batch.medicine_id = item.medicine_id
    where item.customer_return_id = r.id
      and item.pharmacy_id = r.pharmacy_id
  ) return_items on true
  where r.pharmacy_id = p_pharmacy_id
    and r.status = 'completed'
    and r.created_at >= v_range_start
    and r.created_at < v_range_end;

  with sales_by_cashier as (
    select
      s.cashier_id,
      count(*) as sales_count,
      coalesce(sum(s.subtotal), 0) as sales_revenue,
      coalesce(sum(s.total_amount), 0) as collections
    from public.sales s
    where s.pharmacy_id = p_pharmacy_id
      and s.status = 'completed'
      and s.created_at >= v_range_start
      and s.created_at < v_range_end
    group by s.cashier_id
  ),
  refunds_for_sales as (
    select
      sale.cashier_id,
      coalesce(sum(item.line_total - item.line_tax_amount), 0) as refund_net
    from public.customer_returns r
    join public.sales sale
      on sale.id = r.sale_id and sale.pharmacy_id = r.pharmacy_id
    join public.customer_return_items item
      on item.customer_return_id = r.id and item.pharmacy_id = r.pharmacy_id
    where r.pharmacy_id = p_pharmacy_id
      and r.status = 'completed'
      and r.created_at >= v_range_start
      and r.created_at < v_range_end
    group by sale.cashier_id
  ),
  refunds_by_processor as (
    select
      r.processed_by as cashier_id,
      count(distinct r.id) as returns_processed,
      coalesce(sum(r.refund_total), 0) as refund_amount
    from public.customer_returns r
    where r.pharmacy_id = p_pharmacy_id
      and r.status = 'completed'
      and r.created_at >= v_range_start
      and r.created_at < v_range_end
    group by r.processed_by
  ),
  cashier_totals as (
    select cashier_id from sales_by_cashier
    union
    select cashier_id from refunds_by_processor
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'cashier_id', cashier.cashier_id,
      'cashier_name', coalesce(profile.full_name, 'Pharmacy user'),
      'sales_count', coalesce(sales.sales_count, 0),
      'sales_revenue', coalesce(sales.sales_revenue, 0),
      'collections', coalesce(sales.collections, 0),
      'refunds_for_sales', coalesce(sales_refunds.refund_net, 0),
      'net_sales_revenue',
        coalesce(sales.sales_revenue, 0) - coalesce(sales_refunds.refund_net, 0),
      'returns_processed', coalesce(processed.returns_processed, 0),
      'refunds_processed', coalesce(processed.refund_amount, 0)
    )
    order by coalesce(profile.full_name, cashier.cashier_id::text)
  ), '[]'::jsonb)
  into v_cashier_performance
  from cashier_totals cashier
  join public.profiles profile on profile.id = cashier.cashier_id
  left join sales_by_cashier sales on sales.cashier_id = cashier.cashier_id
  left join refunds_for_sales sales_refunds on sales_refunds.cashier_id = cashier.cashier_id
  left join refunds_by_processor processed on processed.cashier_id = cashier.cashier_id;

  return jsonb_build_object(
    'currency_code', v_currency_code,
    'start_date', p_start_date,
    'end_date', p_end_date,
    'daily_sales', v_daily_sales,
    'monthly_sales', v_monthly_sales,
    'profit_loss', v_profit_loss,
    'stock_valuation', v_stock_valuation,
    'expiry_report', v_expiry_report,
    'purchase_report', v_purchase_report,
    'supplier_returns', v_supplier_returns,
    'customer_returns', v_customer_returns,
    'cashier_performance', v_cashier_performance
  );
end;
$$;

revoke all on function public.get_pharmacy_reports(uuid, date, date)
  from public, anon;
grant execute on function public.get_pharmacy_reports(uuid, date, date)
  to authenticated;

commit;
