"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { loadPharmacyReportsAction } from "@/app/reports/actions";
import type { PharmacyReports } from "@/lib/reports";
import { formatCurrency } from "@/lib/format-currency";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Download, Printer } from "lucide-react";

const fieldClass =
  "h-10 rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs font-medium text-[#7b8981]">{label}</p>
        <p className="mt-2 text-xl font-semibold tracking-[-0.03em] text-[#24352b]">{value}</p>
        {detail && <p className="mt-1 text-[10px] text-[#98a39c]">{detail}</p>}
      </CardContent>
    </Card>
  );
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function ReportsDashboard({
  initialReports,
  startDate,
  endDate,
}: {
  initialReports: PharmacyReports;
  startDate: string;
  endDate: string;
}) {
  const [reports, setReports] = useState(initialReports);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const currency = reports.currency_code;

  async function submitRange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    try {
      const result = await loadPharmacyReportsAction({
        startDate: String(formData.get("start_date") ?? ""),
        endDate: String(formData.get("end_date") ?? ""),
      });
      if (!result.success) {
        setError(result.error);
        return;
      }
      setReports(result.data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load reports.");
    } finally {
      setLoading(false);
    }
  }

  const profit = reports.profit_loss;
  const stock = reports.stock_valuation;
  const expiry = reports.expiry_report;
  const purchases = reports.purchase_report;

  function csvCell(value: string | number | null | undefined) {
    const text = value === null || value === undefined ? "" : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  }

  function exportCsv() {
    const rows: Array<Array<string | number>> = [
      ["Financial and stock report", reports.start_date, reports.end_date],
      ["Metric", "Value"],
      ["Sales count", profit.sales_count],
      ["Net sales revenue", profit.sales_revenue],
      ["Customer refunds", profit.customer_refunds],
      ["Net revenue", profit.net_revenue],
      ["Gross profit / net profit before operating expenses", profit.gross_profit],
      ["Cost of goods sold", profit.net_cost_of_goods_sold],
      ["Tax collected", profit.tax_collected],
      ["Net collections", profit.net_collections],
      ["Unexpired stock quantity", stock.unexpired_quantity],
      ["Unexpired stock value", stock.unexpired_value],
      ["Expired stock quantity", stock.expired_quantity],
      ["Expired stock value", stock.expired_value],
      ["Purchase orders", purchases.purchase_order_count],
      ["Ordered value", purchases.ordered_value],
      ["Received quantity", purchases.received_quantity],
      ["Received value", purchases.received_value],
      ["Supplier return value", purchases.supplier_return_value],
      [],
      ["Cashier", "Sales", "Sales revenue", "Collections", "Refunds", "Returns processed"],
      ...reports.cashier_performance.map((row) => [
        row.cashier_name,
        row.sales_count,
        row.sales_revenue,
        row.collections,
        row.refunds_processed,
        row.returns_processed,
      ]),
    ];
    const csv = rows
      .map((row) => row.map((value) => csvCell(value)).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `pak-pharmacy-report-${reports.start_date}-to-${reports.end_date}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="reports-dashboard-root space-y-5">
      <Card>
        <CardContent className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-sm font-semibold text-[#33443a]">Reporting period</h2>
            <p className="mt-1 text-xs text-[#8b9790]">Maximum range: 366 days.</p>
          </div>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            key={`${reports.start_date}:${reports.end_date}`}
            onSubmit={submitRange}
          >
            <label>
              <span className="mb-1 block text-[10px] font-medium text-[#68766e]">From</span>
              <input className={fieldClass} defaultValue={reports.start_date || startDate} name="start_date" required type="date" />
            </label>
            <label>
              <span className="mb-1 block text-[10px] font-medium text-[#68766e]">To</span>
              <input className={fieldClass} defaultValue={reports.end_date || endDate} name="end_date" required type="date" />
            </label>
            <button
              className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white disabled:opacity-50"
              disabled={loading}
              type="submit"
            >
              {loading ? "Loading…" : "Apply"}
            </button>
          </form>
          <div className="flex gap-2">
            <button
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#e1e8e4] px-3 text-xs font-semibold text-[#34443b]"
              onClick={exportCsv}
              type="button"
            >
              <Download className="size-4" />
              Export CSV
            </button>
            <button
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#e1e8e4] px-3 text-xs font-semibold text-[#34443b]"
              onClick={() => window.print()}
              type="button"
            >
              <Printer className="size-4" />
              Print
            </button>
          </div>
        </CardContent>
        {error && <p className="px-5 pb-4 text-xs text-[#a6473d]" role="alert">{error}</p>}
      </Card>

      <section aria-label="Profit and loss summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Net sales revenue" value={formatCurrency(profit.sales_revenue, currency)} detail="Sales after discounts, before refunds" />
        <Metric label="Customer refunds" value={formatCurrency(profit.customer_refunds, currency)} detail={`${profit.customer_return_count} completed return(s), excluding refunded tax`} />
        <Metric label="Net revenue" value={formatCurrency(profit.net_revenue, currency)} />
        <Metric label="Gross profit" value={formatCurrency(profit.gross_profit, currency)} detail="Net revenue less net cost of goods sold" />
        <Metric label="Net profit" value={formatCurrency(profit.gross_profit, currency)} detail="Before recorded operating expenses; operating expense ledger unavailable" />
        <Metric label="Cost of goods sold" value={formatCurrency(profit.net_cost_of_goods_sold, currency)} detail={`${formatCurrency(profit.restocked_cost_reversal, currency)} reversed for restocked returns`} />
        <Metric label="Tax collected" value={formatCurrency(profit.tax_collected, currency)} detail="After customer-return tax refunds" />
        <Metric label="Net collections" value={formatCurrency(profit.net_collections, currency)} detail="Includes tax; after refunds" />
        <Metric label="Completed sales" value={profit.sales_count.toLocaleString()} detail={`${formatCurrency(profit.discounts, currency)} discounts applied`} />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Daily sales</CardTitle>
          <p className="text-xs text-[#8b9790]">Net sales revenue and customer refunds by pharmacy-local date.</p>
        </CardHeader>
        <CardContent>
          <div className="h-75 w-full" role="img" aria-label="Daily sales and refunds chart">
            <ResponsiveContainer height="100%" width="100%">
              <LineChart data={reports.daily_sales} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#eef2ef" strokeDasharray="4 5" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "#87948c", fontSize: 10 }} tickFormatter={(value: string) => value.slice(5)} tickLine={false} />
                <YAxis tick={{ fill: "#87948c", fontSize: 10 }} tickFormatter={(value: number) => formatCurrency(value, currency)} />
                <Tooltip
                  contentStyle={{ border: "1px solid #e8eeea", borderRadius: 12, fontSize: 12 }}
                  formatter={(value) => formatCurrency(Number(value), currency)}
                />
                <Legend />
                <Line dataKey="sales" name="Sales" stroke="#07875d" strokeWidth={2} dot={false} type="monotone" />
                <Line dataKey="refunds" name="Refunds" stroke="#ca7567" strokeWidth={2} dot={false} type="monotone" />
                <Line dataKey="net_revenue" name="Net revenue" stroke="#547b99" strokeWidth={2} dot={false} type="monotone" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Monthly sales</CardTitle>
          <p className="text-xs text-[#8b9790]">Trailing 12 months through the selected period’s end date.</p>
        </CardHeader>
        <CardContent>
          <div className="h-75 w-full" role="img" aria-label="Monthly sales and refunds chart">
            <ResponsiveContainer height="100%" width="100%">
              <BarChart data={reports.monthly_sales} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#eef2ef" strokeDasharray="4 5" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: "#87948c", fontSize: 10 }} tickLine={false} />
                <YAxis tick={{ fill: "#87948c", fontSize: 10 }} tickFormatter={(value: number) => formatCurrency(value, currency)} />
                <Tooltip
                  contentStyle={{ border: "1px solid #e8eeea", borderRadius: 12, fontSize: 12 }}
                  formatter={(value) => formatCurrency(Number(value), currency)}
                />
                <Legend />
                <Bar dataKey="sales" name="Sales" fill="#07875d" radius={[4, 4, 0, 0]} />
                <Bar dataKey="refunds" name="Refunds" fill="#ca7567" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stock valuation</CardTitle>
            <p className="text-xs text-[#8b9790]">On-hand quantities valued at each batch’s recorded purchase cost.</p>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <Metric label="Unexpired stock" value={formatCurrency(stock.unexpired_value, currency)} detail={`${stock.unexpired_quantity.toLocaleString()} units`} />
            <Metric label="Expired stock" value={formatCurrency(stock.expired_value, currency)} detail={`${stock.expired_quantity.toLocaleString()} units`} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Expiry report</CardTitle>
            <p className="text-xs text-[#8b9790]">Current batch exposure based on configured expiry alert lead times.</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Metric label="Expired batches" value={expiry.expired_batches.toLocaleString()} detail={`${expiry.expired_quantity.toLocaleString()} units · ${formatCurrency(expiry.expired_value, currency)}`} />
              <Metric label="Expiring soon" value={expiry.expiring_batches.toLocaleString()} detail={`${expiry.expiring_quantity.toLocaleString()} units · ${formatCurrency(expiry.expiring_value, currency)}`} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-200 text-left">
                <thead>
                  <tr className="border-b border-[#edf1ee] text-[10px] uppercase tracking-[0.08em] text-[#98a39c]">
                    <th className="pb-2 pr-3">Medicine</th>
                    <th className="pb-2 pr-3">Category / location</th>
                    <th className="pb-2 pr-3">Batch</th>
                    <th className="pb-2 pr-3">Remaining</th>
                    <th className="pb-2 pr-3">Expiry</th>
                    <th className="pb-2 pr-3">Days remaining</th>
                    <th className="pb-2">Value</th>
                  </tr>
                </thead>
                <tbody>
                  {expiry.batches.map((batch, index) => (
                    <tr className="border-b border-[#f0f3f1] last:border-0" key={`${batch.batch_number}:${batch.location_name}:${index}`}>
                      <td className="py-2.5 pr-3 text-xs font-medium text-[#33443a]">{batch.medicine_name}</td>
                      <td className="py-2.5 pr-3 text-xs text-[#59675f]">
                        {batch.category_name}
                        <span className="block text-[10px] text-[#8b9790]">{batch.location_name}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[#59675f]">{batch.batch_number}</td>
                      <td className="py-2.5 pr-3 text-xs text-[#59675f]">{batch.remaining_quantity}</td>
                      <td className="py-2.5 pr-3 text-xs text-[#59675f]">{batch.expiry_date}</td>
                      <td className="py-2.5 pr-3 text-xs text-[#59675f]">{batch.days_remaining}</td>
                      <td className="py-2.5 text-xs text-[#59675f]">{formatCurrency(batch.stock_value, currency)}</td>
                    </tr>
                  ))}
                  {!expiry.batches.length && (
                    <tr><td className="py-5 text-center text-xs text-[#8b9790]" colSpan={7}>No expired or expiring batches.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Purchases</CardTitle>
          <p className="text-xs text-[#8b9790]">Received amounts use confirmed receipt records; purchase orders are shown separately.</p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Purchase orders" value={purchases.purchase_order_count.toLocaleString()} detail={`${formatCurrency(purchases.ordered_value, currency)} ordered`} />
          <Metric label="Received purchases" value={formatCurrency(purchases.received_value, currency)} detail={`${purchases.received_quantity.toLocaleString()} units received`} />
          <Metric label="Supplier returns" value={formatCurrency(purchases.supplier_return_value, currency)} />
          <Metric label="Net received value" value={formatCurrency(purchases.received_value - purchases.supplier_return_value, currency)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Supplier returns</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-225 text-left">
              <thead><tr className="border-b border-[#edf1ee] text-[10px] uppercase tracking-[0.08em] text-[#98a39c]"><th className="pb-2 pr-3">Return</th><th className="pb-2 pr-3">Supplier</th><th className="pb-2 pr-3">Items / batch</th><th className="pb-2 pr-3">Reason</th><th className="pb-2 pr-3">Date</th><th className="pb-2">Amount</th></tr></thead>
              <tbody>
                {reports.supplier_returns.map((row) => (
                  <tr className="border-b border-[#f0f3f1] last:border-0" key={row.return_number}>
                    <td className="py-2.5 pr-3 text-xs font-medium text-[#33443a]">{row.return_number}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{row.supplier_name}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">
                      {row.items.map((item) => (
                        <div key={`${item.batch_number}:${item.medicine_name}`}>
                          {item.medicine_name} · {item.batch_number} × {item.quantity}
                        </div>
                      ))}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{row.reason}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{formatTimestamp(row.created_at)}</td>
                    <td className="py-2.5 text-xs text-[#59675f]">{formatCurrency(row.return_total, currency)}</td>
                  </tr>
                ))}
                {!reports.supplier_returns.length && <tr><td className="py-5 text-center text-xs text-[#8b9790]" colSpan={6}>No supplier returns in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Customer returns</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-225 text-left">
              <thead><tr className="border-b border-[#edf1ee] text-[10px] uppercase tracking-[0.08em] text-[#98a39c]"><th className="pb-2 pr-3">Return</th><th className="pb-2 pr-3">Original invoice</th><th className="pb-2 pr-3">Items / batch</th><th className="pb-2 pr-3">Processed by</th><th className="pb-2 pr-3">Date</th><th className="pb-2">Refund</th></tr></thead>
              <tbody>
                {reports.customer_returns.map((row) => (
                  <tr className="border-b border-[#f0f3f1] last:border-0" key={row.return_number}>
                    <td className="py-2.5 pr-3 text-xs font-medium text-[#33443a]">{row.return_number}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{row.invoice_number}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">
                      {row.items.map((item) => (
                        <div key={`${item.batch_number}:${item.medicine_name}`}>
                          {item.medicine_name} · {item.batch_number} × {item.quantity}
                          {item.restocked ? " · restocked" : ""}
                        </div>
                      ))}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{row.cashier_name}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{formatTimestamp(row.created_at)}</td>
                    <td className="py-2.5 text-xs text-[#59675f]">{formatCurrency(row.refund_total, currency)}</td>
                  </tr>
                ))}
                {!reports.customer_returns.length && <tr><td className="py-5 text-center text-xs text-[#8b9790]" colSpan={6}>No customer returns in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Cashier performance</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-200 text-left">
              <thead><tr className="border-b border-[#edf1ee] text-[10px] uppercase tracking-[0.08em] text-[#98a39c]"><th className="pb-2 pr-3">Cashier</th><th className="pb-2 pr-3">Sales</th><th className="pb-2 pr-3">Sales revenue</th><th className="pb-2 pr-3">Collections</th><th className="pb-2 pr-3">Refunds for sales</th><th className="pb-2 pr-3">Returns processed</th><th className="pb-2">Refunds processed</th></tr></thead>
              <tbody>
                {reports.cashier_performance.map((row) => (
                  <tr className="border-b border-[#f0f3f1] last:border-0" key={row.cashier_id}>
                    <td className="py-2.5 pr-3 text-xs font-medium text-[#33443a]">{row.cashier_name}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{row.sales_count.toLocaleString()}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{formatCurrency(row.sales_revenue, currency)}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{formatCurrency(row.collections, currency)}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{formatCurrency(row.refunds_for_sales, currency)}</td>
                    <td className="py-2.5 pr-3 text-xs text-[#59675f]">{row.returns_processed.toLocaleString()}</td>
                    <td className="py-2.5 text-xs text-[#59675f]">{formatCurrency(row.refunds_processed, currency)}</td>
                  </tr>
                ))}
                {!reports.cashier_performance.length && <tr><td className="py-5 text-center text-xs text-[#8b9790]" colSpan={7}>No cashier activity in this period.</td></tr>}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs leading-5 text-[#849189]">
        Gross profit uses the actual purchase cost of sold batches and reverses cost only for customer returns that were restocked. Operating expenses are not recorded in the current database, so net operating profit is unavailable.
      </p>
    </div>
  );
}
