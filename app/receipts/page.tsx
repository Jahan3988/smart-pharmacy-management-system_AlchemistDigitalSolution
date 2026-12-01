import Link from "next/link";
import { ReceiptText, Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format-currency";
import { requireAuthorizedModule } from "@/lib/auth";
import { PrintReceiptButton } from "@/components/receipts/print-receipt-button";

function safeSearch(value: string) {
  return value
    .replace(/[,%()_*".\\]/g, " ")
    .trim()
    .slice(0, 100);
}

function pageNumber(value: string | undefined) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, 100000)
    : 1;
}

export default async function ReceiptsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    page?: string;
    sale?: string;
  }>;
}) {
  const context = await requireAuthorizedModule("/receipts");
  const params = await searchParams;
  const search = safeSearch(params.q ?? "");
  const page = pageNumber(params.page);
  const pageSize = 20;

  let salesQuery = context.supabase
    .from("sales")
    .select(
      "id, invoice_number, created_at, payment_method, subtotal, discount_amount, tax_amount, total_amount, currency_code, location_id, cashier_id",
      { count: "exact" },
    )
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("status", "completed");

  if (search) {
    salesQuery = salesQuery.ilike("invoice_number", `%${search}%`);
  }

  const { data: sales, count, error: salesError } = await salesQuery
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (salesError) {
    throw new Error(`Unable to load customer receipts: ${salesError.message}`);
  }

  const locationIds = [...new Set((sales ?? []).map((sale) => sale.location_id))];
  const cashierIds = [...new Set((sales ?? []).map((sale) => sale.cashier_id))];

  const [
    { data: locations, error: locationsError },
    { data: cashiers, error: cashiersError },
  ] = await Promise.all([
    locationIds.length
      ? context.supabase
          .from("locations")
          .select("id, name")
          .eq("pharmacy_id", context.pharmacy.id)
          .in("id", locationIds)
      : Promise.resolve({ data: [], error: null }),
    cashierIds.length
      ? context.supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", cashierIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (locationsError) {
    throw new Error(`Unable to load receipt locations: ${locationsError.message}`);
  }
  if (cashiersError) {
    throw new Error(`Unable to load receipt cashiers: ${cashiersError.message}`);
  }

  const locationNames = new Map(
    (locations ?? []).map((location) => [location.id, location.name]),
  );
  const cashierNames = new Map(
    (cashiers ?? []).map((cashier) => [cashier.id, cashier.full_name]),
  );

  let selectedSale =
    params.sale
      ? (sales ?? []).find((sale) => sale.id === params.sale) ?? null
      : null;
  if (params.sale && !selectedSale) {
    const { data: directSale, error: directSaleError } = await context.supabase
      .from("sales")
      .select(
        "id, invoice_number, created_at, payment_method, subtotal, discount_amount, tax_amount, total_amount, currency_code, location_id, cashier_id",
      )
      .eq("id", params.sale)
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("status", "completed")
      .maybeSingle();
    if (directSaleError) {
      throw new Error(`Unable to load the selected receipt: ${directSaleError.message}`);
    }
    selectedSale = directSale;
  }

  let selectedItems:
    | {
        medicine_name: string;
        batch_number: string;
        quantity: number;
        unit_price: number;
        line_discount_amount: number;
        line_tax: number;
        line_total: number;
      }[]
    | null = null;
  let selectedLocation:
    | { name: string; address: string | null; phone: string | null }
    | null = null;

  if (selectedSale) {
    const [{ data: itemRows, error: itemError }, { data: location, error: locationError }] =
      await Promise.all([
        context.supabase
          .from("sale_receipt_items")
          .select(
            "medicine_name, batch_number, quantity, unit_price, line_discount_amount, line_tax, line_total",
          )
          .eq("sale_id", selectedSale.id)
          .eq("pharmacy_id", context.pharmacy.id),
        context.supabase
          .from("locations")
          .select("name, address, phone")
          .eq("id", selectedSale.location_id)
          .eq("pharmacy_id", context.pharmacy.id)
          .single(),
      ]);
    if (itemError) {
      throw new Error(`Unable to load receipt items: ${itemError.message}`);
    }
    if (locationError) {
      throw new Error(`Unable to load receipt location: ${locationError.message}`);
    }
    selectedItems = (itemRows ?? []).map((item) => ({
      ...item,
      unit_price: Number(item.unit_price),
      line_discount_amount: Number(item.line_discount_amount),
      line_tax: Number(item.line_tax),
      line_total: Number(item.line_total),
    }));
    selectedLocation = location;
  }

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));

  return (
    <AppShell
      role={context.role}
      userName={context.displayName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <main className="mx-auto max-w-[1500px] px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6 text-xs font-medium text-[#89958e]">
          Workspace <span className="mx-2 text-[#c0c9c4]">/</span>
          <span className="text-[#516158]">Customer receipts</span>
        </div>
        <div className="mb-6">
          <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
            Customer receipts
          </h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Find completed invoices and reprint them.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Receipt lookup</CardTitle>
            <p className="text-xs text-[#8b9790]">
              Search by invoice number. You can only view receipts permitted by your account role.
            </p>
          </CardHeader>
          <CardContent>
            <form className="mb-5 flex gap-2" method="get">
              <label className="relative min-w-0 flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#94a198]" />
                <span className="sr-only">Invoice number</span>
                <input
                  className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#07875d]"
                  defaultValue={search}
                  name="q"
                  placeholder="Search invoice number"
                />
              </label>
              <button
                className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white"
                type="submit"
              >
                Search
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                    <th className="pb-3 pr-4">Invoice</th>
                    <th className="pb-3 pr-4">Date</th>
                    <th className="pb-3 pr-4">Location / cashier</th>
                    <th className="pb-3 pr-4">Payment</th>
                    <th className="pb-3 pr-4 text-right">Total</th>
                    <th className="pb-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(sales ?? []).map((sale) => {
                    const query = new URLSearchParams();
                    if (search) query.set("q", search);
                    query.set("sale", sale.id);
                    return (
                      <tr className="border-b border-[#f0f3f1] last:border-0" key={sale.id}>
                        <td className="py-3.5 pr-4">
                          <span className="text-xs font-semibold text-[#33443a]">
                            {sale.invoice_number}
                          </span>
                          <Badge tone="green">Completed</Badge>
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                          {new Intl.DateTimeFormat(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: context.pharmacy.time_zone,
                          }).format(new Date(sale.created_at))}
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                          {locationNames.get(sale.location_id) ?? "Unknown location"}
                          <span className="block text-[10px] text-[#8b9790]">
                            {cashierNames.get(sale.cashier_id) || "Cashier"}
                          </span>
                        </td>
                        <td className="py-3.5 pr-4 text-xs capitalize text-[#59675f]">
                          {sale.payment_method.replaceAll("_", " ")}
                        </td>
                        <td className="py-3.5 pr-4 text-right text-xs font-semibold text-[#36473d]">
                          {formatCurrency(Number(sale.total_amount), sale.currency_code)}
                        </td>
                        <td className="py-3.5 text-right">
                          <Link
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#07875d]"
                            href={`/receipts?${query.toString()}`}
                          >
                            <ReceiptText className="size-3.5" />
                            View
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                  {!sales?.length && (
                    <tr>
                      <td className="py-8 text-center text-xs text-[#8b9790]" colSpan={6}>
                        No completed receipts found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between text-xs">
                <Link
                  aria-disabled={page <= 1}
                  className={`font-semibold ${page <= 1 ? "pointer-events-none text-[#aab3ad]" : "text-[#07875d]"}`}
                  href={`/receipts?${new URLSearchParams({ q: search, page: String(Math.max(1, page - 1)) }).toString()}`}
                >
                  Previous
                </Link>
                <span className="text-[#7b8981]">
                  Page {page} of {totalPages}
                </span>
                <Link
                  aria-disabled={page >= totalPages}
                  className={`font-semibold ${page >= totalPages ? "pointer-events-none text-[#aab3ad]" : "text-[#07875d]"}`}
                  href={`/receipts?${new URLSearchParams({ q: search, page: String(Math.min(totalPages, page + 1)) }).toString()}`}
                >
                  Next
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        {selectedSale && selectedItems && selectedLocation && (
          <Card className="mt-5">
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Receipt {selectedSale.invoice_number}</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">Printable customer receipt</p>
              </div>
              <PrintReceiptButton />
            </CardHeader>
            <CardContent>
              <div className="receipt-print-root receipt-a4">
                <div className="text-center">
                  <h3 className="text-xl font-bold text-black">{context.pharmacy.name}</h3>
                  <p className="mt-1 text-sm font-semibold text-black">SALES INVOICE</p>
                  <p className="mt-3 text-xs text-black">
                    <strong>Invoice:</strong> {selectedSale.invoice_number}
                  </p>
                  <p className="mt-1 text-xs text-black">{selectedLocation.name}</p>
                  {selectedLocation.address && (
                    <p className="mt-1 text-xs text-black">{selectedLocation.address}</p>
                  )}
                  {selectedLocation.phone && (
                    <p className="mt-1 text-xs text-black">{selectedLocation.phone}</p>
                  )}
                  <p className="mt-1 text-xs capitalize text-black">
                    <strong>Payment:</strong> {selectedSale.payment_method.replaceAll("_", " ")}
                  </p>
                </div>
                <div className="my-4 border-t border-dashed border-black" />
                <table className="w-full text-left text-xs text-black">
                  <thead>
                    <tr className="border-b border-black">
                      <th className="py-2">Medicine / batch</th>
                      <th className="py-2 text-right">Qty</th>
                      <th className="py-2 text-right">Price</th>
                      <th className="py-2 text-right">Discount</th>
                      <th className="py-2 text-right">Tax</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedItems.map((item) => (
                      <tr className="border-b border-[#444]" key={`${item.medicine_name}:${item.batch_number}`}>
                        <td className="py-2 pr-2">
                          {item.medicine_name}
                          <span className="block text-[10px]">{item.batch_number}</span>
                        </td>
                        <td className="py-2 text-right">{item.quantity}</td>
                        <td className="py-2 text-right">
                          {formatCurrency(item.unit_price, selectedSale.currency_code)}
                        </td>
                        <td className="py-2 text-right">
                          {formatCurrency(item.line_discount_amount, selectedSale.currency_code)}
                        </td>
                        <td className="py-2 text-right">
                          {formatCurrency(item.line_tax, selectedSale.currency_code)}
                        </td>
                        <td className="py-2 text-right">
                          {formatCurrency(item.line_total, selectedSale.currency_code)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-4 ml-auto w-full max-w-[260px] space-y-2 text-xs text-black">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <strong>{formatCurrency(Number(selectedSale.subtotal) + Number(selectedSale.discount_amount), selectedSale.currency_code)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <strong>{formatCurrency(Number(selectedSale.discount_amount), selectedSale.currency_code)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tax</span>
                    <strong>{formatCurrency(Number(selectedSale.tax_amount), selectedSale.currency_code)}</strong>
                  </div>
                  <div className="flex justify-between border-t border-black pt-2 text-sm">
                    <strong>Net total</strong>
                    <strong>{formatCurrency(Number(selectedSale.total_amount), selectedSale.currency_code)}</strong>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </AppShell>
  );
}
