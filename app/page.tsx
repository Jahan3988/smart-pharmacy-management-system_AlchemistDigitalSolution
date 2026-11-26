import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CircleAlert,
  Clock3,
  PackageSearch,
  Pill,
  Plus,
  ReceiptText,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { RevenueChart } from "@/components/revenue-chart";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePharmacyContext } from "@/lib/auth";
import { getDashboardSummary } from "@/lib/dashboard";
import { formatCurrency } from "@/lib/format-currency";
import { PharmacyClock } from "@/components/pharmacy-clock";

type Metric = {
  label: string;
  value: string;
  note: string;
  icon: LucideIcon;
  tone: "green" | "blue" | "amber" | "purple" | "red";
  adminOnly?: boolean;
};

const iconStyles: Record<Metric["tone"], string> = {
  green: "bg-[#e8f6ee] text-[#07875d]",
  blue: "bg-[#eaf2fb] text-[#4e83bc]",
  amber: "bg-[#fff4de] text-[#c3861c]",
  purple: "bg-[#f3edfb] text-[#8b68bd]",
  red: "bg-[#fff0ef] text-[#ce6359]",
};

function formatPharmacyDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

function purchaseOrderTone(status: string) {
  if (status === "received") return "green" as const;
  if (status === "cancelled") return "red" as const;
  if (status === "draft") return "gray" as const;
  return "amber" as const;
}

export default async function DashboardPage() {
  const context = await requirePharmacyContext();
  const summary = await getDashboardSummary(
    context.supabase,
    context.pharmacy.id,
  );
  const { data: recentSales, error: salesError } = await context.supabase
    .from("sales")
    .select("id, created_at, total_amount, currency_code, payment_method")
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(5);

  if (salesError) {
    throw new Error(`Unable to load recent sales: ${salesError.message}`);
  }

  let recentPurchaseOrders: {
    id: string;
    order_number: string;
    status: string;
    expected_delivery_date: string | null;
    subtotal: number;
    created_at: string;
    supplier_name: string;
  }[] = [];

  if (context.role === "admin") {
    const { data: orders, error: ordersError } = await context.supabase
      .from("purchase_orders")
      .select(
        "id, order_number, status, expected_delivery_date, subtotal, created_at, supplier_id",
      )
      .eq("pharmacy_id", context.pharmacy.id)
      .order("created_at", { ascending: false })
      .limit(5);

    if (ordersError) {
      throw new Error(`Unable to load recent purchase orders: ${ordersError.message}`);
    }

    const supplierIds = [...new Set((orders ?? []).map((order) => order.supplier_id))];
    const { data: suppliers, error: suppliersError } = supplierIds.length
      ? await context.supabase
          .from("suppliers")
          .select("id, name")
          .eq("pharmacy_id", context.pharmacy.id)
          .in("id", supplierIds)
      : { data: [], error: null };

    if (suppliersError) {
      throw new Error(`Unable to load purchase order suppliers: ${suppliersError.message}`);
    }

    const supplierNames = new Map(
      suppliers.map((supplier) => [supplier.id, supplier.name]),
    );
    recentPurchaseOrders = (orders ?? []).map((order) => {
      const supplierName = supplierNames.get(order.supplier_id);
      if (!supplierName) {
        throw new Error(
          `Purchase order ${order.order_number} references an unavailable supplier.`,
        );
      }
      return { ...order, supplier_name: supplierName };
    });
  }

  const userName = context.displayName;
  const currencyCode = summary.currency_code;

  const metrics: Metric[] = [
    {
      label: "Daily sales",
      value:
        summary.daily_sales === null
          ? "—"
          : formatCurrency(summary.daily_sales, currencyCode),
      note: "Completed sales before tax",
      icon: TrendingUp,
      tone: "green",
      adminOnly: true,
    },
    {
      label: "Monthly sales",
      value:
        summary.monthly_sales === null
          ? "—"
          : formatCurrency(summary.monthly_sales, currencyCode),
      note: "Month to date, before tax",
      icon: ReceiptText,
      tone: "blue",
      adminOnly: true,
    },
    {
      label: "Gross profit",
      value:
        summary.gross_profit === null
          ? "—"
          : formatCurrency(summary.gross_profit, currencyCode),
      note: "Month to date, before operating expenses",
      icon: TrendingUp,
      tone: "purple",
      adminOnly: true,
    },
    {
      label: "Stock valuation",
      value:
        summary.stock_valuation === null
          ? "—"
          : formatCurrency(summary.stock_valuation, currencyCode),
      note: "Unexpired stock at acquisition cost",
      icon: Boxes,
      tone: "blue",
      adminOnly: true,
    },
    {
      label: "Pending purchase orders",
      value: summary.pending_purchase_orders?.toLocaleString() ?? "—",
      note: "Draft, submitted, or partially received",
      icon: ShoppingBag,
      tone: "amber",
      adminOnly: true,
    },
    {
      label: "Total medicines",
      value: summary.total_medicines.toLocaleString(),
      note: "Catalog medicines visible to your role",
      icon: Pill,
      tone: "green",
    },
    {
      label: "Expired medicines",
      value: summary.expired_medicines.toLocaleString(),
      note: "With quantity remaining",
      icon: AlertTriangle,
      tone: summary.expired_medicines ? "red" : "green",
    },
    {
      label: "Expiring medicines",
      value: summary.expiring_medicines.toLocaleString(),
      note: "Within configured expiry windows",
      icon: Clock3,
      tone: summary.expiring_medicines ? "amber" : "green",
    },
    {
      label: "Low-stock medicines",
      value: summary.low_stock_medicines?.toLocaleString() ?? "Not set",
      note:
        summary.low_stock_medicines === null
          ? "Configure a low-stock threshold"
          : "Based on configured thresholds",
      icon: CircleAlert,
      tone:
        summary.low_stock_medicines === null
          ? "amber"
          : summary.low_stock_medicines > 0
            ? "red"
            : "green",
    },
  ];

  const visibleMetrics = metrics.filter(
    (metric) => context.role === "admin" || !metric.adminOnly,
  );
  const quickActions =
    context.role === "admin"
      ? [
          { label: "Add category", href: "/categories", icon: Plus },
          { label: "Manage medicines", href: "/medicines", icon: Pill },
          { label: "Review inventory", href: "/inventory", icon: PackageSearch },
          { label: "View purchase orders", href: "/purchase-orders", icon: ShoppingBag },
        ]
      : [
          { label: "Open point of sale", href: "/sales", icon: ShoppingBag },
          { label: "Look up medicines", href: "/medicines", icon: Pill },
          { label: "Find a receipt", href: "/receipts", icon: ReceiptText },
          { label: "Check inventory", href: "/inventory", icon: PackageSearch },
        ];

  return (
    <AppShell
      role={context.role}
      userName={userName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <main className="mx-auto max-w-[1500px] px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-[#89958e]">
            <span>Workspace</span>
            <span className="text-[#c0c9c4]">/</span>
            <span className="text-[#516158]">Dashboard</span>
          </div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] text-[#1d3026] sm:text-[30px]">
            Welcome to Pak Pharmacy
          </h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Live pharmacy activity for {context.pharmacy.name}.
          </p>
          <PharmacyClock timeZone={context.pharmacy.time_zone} />
        </div>

        <section
          aria-label="Pharmacy metrics"
          className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
        >
          {visibleMetrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <Card className="min-w-0" key={metric.label}>
                <CardContent className="p-5">
                  <span
                    className={`flex size-10 items-center justify-center rounded-xl ${iconStyles[metric.tone]}`}
                  >
                    <Icon className="size-[19px]" strokeWidth={1.8} />
                  </span>
                  <p className="mt-4 text-[12px] font-medium text-[#7f8c84]">
                    {metric.label}
                  </p>
                  <p className="mt-1 break-words text-[25px] font-semibold tracking-[-0.04em] text-[#24352b]">
                    {metric.value}
                  </p>
                  <p className="mt-1 text-[10px] text-[#9aa59f]">{metric.note}</p>
                </CardContent>
              </Card>
            );
          })}
        </section>

        <section className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.9fr)]">
          {context.role === "admin" && (
            <Card>
              <CardHeader>
                <CardTitle>Revenue</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">
                  Daily sales before tax over the last 30 days
                </p>
              </CardHeader>
              <CardContent>
                <RevenueChart
                  currencyCode={currencyCode}
                  data={summary.revenue_chart}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Alert summary</CardTitle>
              <p className="mt-1 text-xs text-[#8b9790]">
                Inventory that may need attention
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <Link
                className="flex items-center justify-between rounded-xl bg-[#fff4f2] px-3.5 py-3 hover:bg-[#ffefed]"
                href="/inventory"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#78514d]">
                  <AlertTriangle className="size-4 text-[#ce6359]" />
                  Expired medicines
                </span>
                <Badge tone={summary.expired_medicines ? "red" : "green"}>
                  {summary.expired_medicines.toLocaleString()}
                </Badge>
              </Link>
              <Link
                className="flex items-center justify-between rounded-xl bg-[#fff8e9] px-3.5 py-3 hover:bg-[#fff3db]"
                href="/inventory"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#785f36]">
                  <Clock3 className="size-4 text-[#c3861c]" />
                  Expiring medicines
                </span>
                <Badge tone={summary.expiring_medicines ? "amber" : "green"}>
                  {summary.expiring_medicines.toLocaleString()}
                </Badge>
              </Link>
              <Link
                className="flex items-center justify-between rounded-xl bg-[#f7faf8] px-3.5 py-3 hover:bg-[#f1f5f2]"
                href="/inventory"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium text-[#536159]">
                  <CircleAlert className="size-4 text-[#07875d]" />
                  Low-stock medicines
                </span>
                <Badge
                  tone={
                    summary.low_stock_medicines === null
                      ? "gray"
                      : summary.low_stock_medicines
                        ? "red"
                        : "green"
                  }
                >
                  {summary.low_stock_medicines?.toLocaleString() ?? "Not set"}
                </Badge>
              </Link>
            </CardContent>
          </Card>
        </section>

        <section className="mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Quick actions</CardTitle>
              <p className="mt-1 text-xs text-[#8b9790]">
                Shortcuts available for your role
              </p>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {quickActions.map(({ label, href, icon: Icon }) => (
                <Link
                  className="flex items-center justify-between rounded-xl border border-[#e8eeea] p-3.5 text-xs font-semibold text-[#405148] transition hover:border-[#c8dfd1] hover:bg-[#f7faf8]"
                  href={href}
                  key={href}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="size-4 text-[#07875d]" />
                    {label}
                  </span>
                  <ArrowRight className="size-4 text-[#96a39b]" />
                </Link>
              ))}
            </CardContent>
          </Card>
        </section>

        <section
          className={`mt-6 grid gap-5 ${
            context.role === "admin"
              ? "xl:grid-cols-2"
              : "xl:grid-cols-1"
          }`}
        >
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Recent sales</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">
                  Latest completed receipts visible to your account
                </p>
              </div>
              <Link
                className="flex items-center gap-1 text-xs font-semibold text-[#07875d]"
                href="/receipts"
              >
                All receipts <ArrowRight className="size-3.5" />
              </Link>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left">
                <thead>
                  <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                    <th className="pb-3 pr-4">Receipt</th>
                    <th className="pb-3 pr-4">Date</th>
                    <th className="pb-3 pr-4">Payment</th>
                    <th className="pb-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(recentSales ?? []).map((sale) => (
                    <tr
                      className="border-b border-[#f0f3f1] last:border-0"
                      key={sale.id}
                    >
                      <td className="py-3.5 pr-4 font-mono text-xs font-semibold text-[#33443a]">
                        {sale.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="py-3.5 pr-4 text-[11px] text-[#7e8b83]">
                        {formatPharmacyDate(
                          sale.created_at,
                          context.pharmacy.time_zone,
                        )}
                      </td>
                      <td className="py-3.5 pr-4 text-xs capitalize text-[#59675f]">
                        {sale.payment_method.replaceAll("_", " ")}
                      </td>
                      <td className="py-3.5 text-right text-xs font-semibold text-[#36473d]">
                        {formatCurrency(Number(sale.total_amount), sale.currency_code)}
                      </td>
                    </tr>
                  ))}
                  {!recentSales?.length && (
                    <tr>
                      <td className="py-8 text-center text-xs text-[#8b9790]" colSpan={4}>
                        No completed sales yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </CardContent>
          </Card>

          {context.role === "admin" && (
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent purchase orders</CardTitle>
                  <p className="mt-1 text-xs text-[#8b9790]">
                    Latest procurement activity
                  </p>
                </div>
                <Link
                  className="flex items-center gap-1 text-xs font-semibold text-[#07875d]"
                  href="/purchase-orders"
                >
                  All orders <ArrowRight className="size-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left">
                  <thead>
                    <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                      <th className="pb-3 pr-4">Order</th>
                      <th className="pb-3 pr-4">Supplier</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentPurchaseOrders.map((order) => (
                      <tr
                        className="border-b border-[#f0f3f1] last:border-0"
                        key={order.id}
                      >
                        <td className="py-3.5 pr-4">
                          <span className="block text-xs font-semibold text-[#33443a]">
                            {order.order_number}
                          </span>
                          <span className="mt-1 block text-[10px] text-[#98a39c]">
                            {formatPharmacyDate(
                              order.created_at,
                              context.pharmacy.time_zone,
                            )}
                          </span>
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                          {order.supplier_name}
                        </td>
                        <td className="py-3.5 pr-4">
                          <Badge tone={purchaseOrderTone(order.status)}>
                            {order.status.replaceAll("_", " ")}
                          </Badge>
                        </td>
                        <td className="py-3.5 text-right text-xs font-semibold text-[#36473d]">
                          {formatCurrency(Number(order.subtotal), currencyCode)}
                        </td>
                      </tr>
                    ))}
                    {!recentPurchaseOrders.length && (
                      <tr>
                        <td
                          className="py-8 text-center text-xs text-[#8b9790]"
                          colSpan={4}
                        >
                          No purchase orders yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </section>

        <footer className="py-6 text-[10px] text-[#9aa59f]">
          Pak Pharmacy · Live data from Supabase
        </footer>
      </main>
    </AppShell>
  );
}
