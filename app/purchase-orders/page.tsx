import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PurchaseOrderForm } from "@/components/purchase-orders/purchase-order-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  cancelPurchaseOrderAction,
  createPurchaseOrderAction,
  receivePurchaseOrderAction,
  submitPurchaseOrderAction,
} from "@/app/purchase-orders/actions";
import { requireAdminContext } from "@/lib/auth";
import { formatCurrency } from "@/lib/format-currency";

const pageSize = 20;
const inputClass =
  "h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

const errors: Record<string, string> = {
  "invalid-order": "Check the supplier, location, delivery date, and medicine lines.",
  "duplicate-medicine": "Each medicine can only appear once in a purchase order.",
  "invalid-delivery-date": "Expected delivery date must be today or later.",
  "supplier-unavailable": "Choose an active supplier for this pharmacy.",
  "location-unavailable": "Choose an active delivery location for this pharmacy.",
  "medicine-unavailable": "One of the selected medicines is inactive or unavailable.",
  "order-not-draft": "That order is no longer a draft.",
  "order-not-cancellable": "Only draft or ordered purchase orders without receipts can be cancelled.",
  "invalid-receipt": "Enter valid batch details, expiry dates, quantities, and selling prices.",
  "empty-receipt": "Enter at least one quantity to confirm a delivery.",
  "over-receipt": "A received quantity cannot exceed the remaining ordered quantity.",
  "expired-batch": "A delivered batch must not already be expired.",
  "batch-conflict": "That batch number already exists with different expiry or price details.",
  "order-not-receivable": "Only ordered or partially received purchase orders can receive stock.",
};

const successes: Record<string, string> = {
  "draft-saved": "Purchase order saved as a draft.",
  submitted: "Purchase order submitted to the supplier.",
  cancelled: "Purchase order cancelled.",
  "received-items": "The confirmed delivery was received and inventory was updated.",
};

const statusNames: Record<string, string> = {
  draft: "Draft",
  submitted: "Ordered",
  partially_received: "Partially received",
  received: "Received",
  cancelled: "Cancelled",
};

const statusTones: Record<string, "green" | "amber" | "red" | "gray"> = {
  draft: "gray",
  submitted: "green",
  partially_received: "amber",
  received: "green",
  cancelled: "red",
};

const statuses = [
  "all",
  "draft",
  "submitted",
  "partially_received",
  "received",
  "cancelled",
] as const;

type PurchaseOrderSupplierRow = {
  id: string;
  name: string;
};

type PurchaseOrderItemRow = {
  id: string;
  purchase_order_id: string;
  medicine_id: string;
  ordered_quantity: number;
  received_quantity: number;
  unit_cost: number | string;
};

type PurchaseOrderReceiptRow = {
  id: string;
  purchase_order_id: string;
  created_at: string;
};

function safeSearch(value: string) {
  return value
    .replace(/[,%()_*".\\]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 100);
}

function pageNumber(value: string | undefined) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0
    ? Math.min(parsed, 100000)
    : 1;
}

function pharmacyDate(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: "year" | "month" | "day") =>
    parts.find((part) => part.type === type)?.value;
  const year = value("year");
  const month = value("month");
  const day = value("day");
  if (!year || !month || !day) {
    throw new Error("Unable to determine the pharmacy's current date.");
  }
  return `${year}-${month}-${day}`;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value.slice(0, 10)}T00:00:00.000Z`));
}

function formatTimestamp(value: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone,
  }).format(new Date(value));
}

export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    status?: string;
    page?: string;
    medicine?: string;
    error?: string;
    success?: string;
  }>;
}) {
  const context = await requireAdminContext();
  const params = await searchParams;
  const search = safeSearch(params.search ?? "");
  const status = statuses.includes(params.status as (typeof statuses)[number])
    ? params.status!
    : "all";
  const requestedPage = pageNumber(params.page);
  const today = pharmacyDate(context.pharmacy.time_zone);

  const [
    { data: suppliers, error: suppliersError },
    { data: locations, error: locationsError },
    { data: medicines, error: medicinesError },
  ] = await Promise.all([
    context.supabase
      .from("suppliers")
      .select("id, name")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name"),
    context.supabase
      .from("locations")
      .select("id, name")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name"),
    context.supabase
      .from("medicines")
      .select("id, name, strength")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name")
      .limit(1000),
  ]);
  if (suppliersError) {
    throw new Error(`Unable to load suppliers: ${suppliersError.message}`);
  }
  if (locationsError) {
    throw new Error(`Unable to load delivery locations: ${locationsError.message}`);
  }
  if (medicinesError) {
    throw new Error(`Unable to load medicines: ${medicinesError.message}`);
  }

  const buildOrdersQuery = () => {
    let query = context.supabase
      .from("purchase_orders")
      .select(
        "id, order_number, supplier_id, location_id, status, expected_delivery_date, subtotal, created_at, notes",
        { count: "exact" },
      )
      .eq("pharmacy_id", context.pharmacy.id);
    if (search) query = query.ilike("order_number", `%${search}%`);
    if (status !== "all") query = query.eq("status", status);
    return query;
  };

  let page = requestedPage;
  let result = await buildOrdersQuery()
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (result.error) {
    throw new Error(`Unable to load purchase orders: ${result.error.message}`);
  }
  const totalCount = result.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (page > totalPages) {
    page = totalPages;
    result = await buildOrdersQuery()
      .order("created_at", { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (result.error) {
      throw new Error(`Unable to load purchase orders: ${result.error.message}`);
    }
  }
  const orders = result.data ?? [];
  const orderIds = orders.map((order) => order.id);
  const supplierIds = [...new Set(orders.map((order) => order.supplier_id))];

  let supplierRows: PurchaseOrderSupplierRow[] = [];
  let orderItems: PurchaseOrderItemRow[] = [];
  let receipts: PurchaseOrderReceiptRow[] = [];
  if (orderIds.length) {
    const [supplierResult, orderItemsResult, receiptsResult] = await Promise.all([
      context.supabase
        .from("suppliers")
        .select("id, name")
        .eq("pharmacy_id", context.pharmacy.id)
        .in("id", supplierIds),
      context.supabase
        .from("purchase_order_items")
        .select("id, purchase_order_id, medicine_id, ordered_quantity, received_quantity, unit_cost")
        .eq("pharmacy_id", context.pharmacy.id)
        .in("purchase_order_id", orderIds),
      context.supabase
        .from("purchase_order_receipts")
        .select("id, purchase_order_id, created_at")
        .eq("pharmacy_id", context.pharmacy.id)
        .in("purchase_order_id", orderIds)
        .order("created_at"),
    ]);
    if (supplierResult.error) {
      throw new Error(`Unable to load purchase order suppliers: ${supplierResult.error.message}`);
    }
    if (orderItemsResult.error) {
      throw new Error(`Unable to load purchase order lines: ${orderItemsResult.error.message}`);
    }
    if (receiptsResult.error) {
      throw new Error(`Unable to load purchase order deliveries: ${receiptsResult.error.message}`);
    }
    supplierRows = supplierResult.data ?? [];
    orderItems = orderItemsResult.data ?? [];
    receipts = receiptsResult.data ?? [];
  }

  const medicineIds = [...new Set((orderItems ?? []).map((item) => item.medicine_id))];
  const initialMedicineId = medicines?.some((medicine) => medicine.id === params.medicine)
    ? params.medicine
    : "";
  const { data: medicineRows, error: medicineRowsError } = medicineIds.length
    ? await context.supabase
        .from("medicines")
        .select("id, name, strength, unit")
        .eq("pharmacy_id", context.pharmacy.id)
        .in("id", medicineIds)
    : { data: [], error: null };
  if (medicineRowsError) {
    throw new Error(`Unable to load purchase order medicine details: ${medicineRowsError.message}`);
  }

  const suppliersById = new Map((supplierRows ?? []).map((supplier) => [supplier.id, supplier.name]));
  const medicinesById = new Map((medicineRows ?? []).map((medicine) => [medicine.id, medicine]));
  const itemsByOrderId = new Map<string, PurchaseOrderItemRow[]>();
  for (const item of orderItems) {
    const current = itemsByOrderId.get(item.purchase_order_id) ?? [];
    current.push(item);
    itemsByOrderId.set(item.purchase_order_id, current);
  }
  const receiptsByOrderId = new Map<string, PurchaseOrderReceiptRow[]>();
  for (const receipt of receipts) {
    const current = receiptsByOrderId.get(receipt.purchase_order_id) ?? [];
    current.push(receipt);
    receiptsByOrderId.set(receipt.purchase_order_id, current);
  }

  const paginationParams = new URLSearchParams();
  if (search) paginationParams.set("search", search);
  if (status !== "all") paginationParams.set("status", status);
  const pageHref = (nextPage: number) => {
    const query = new URLSearchParams(paginationParams);
    query.set("page", String(nextPage));
    return `/purchase-orders?${query.toString()}`;
  };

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
          <span className="text-[#516158]">Purchase orders</span>
        </div>
        <div className="mb-6">
          <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">Purchase orders</h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Create orders, track deliveries, and confirm receipts into inventory.
          </p>
        </div>

        {params.error && errors[params.error] && (
          <p className="mb-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">
            {errors[params.error]}
          </p>
        )}
        {params.success && successes[params.success] && (
          <p className="mb-5 rounded-xl border border-[#d9eee2] bg-[#f0f8f3] px-3.5 py-3 text-xs text-[#276d4c]" role="status">
            {successes[params.success]}
          </p>
        )}

        <Card className="mb-5">
          <CardHeader>
            <CardTitle>Create purchase order</CardTitle>
            <p className="text-xs text-[#8b9790]">
              A unique PO number is generated when saved. Drafts and submitted orders do not add stock; only confirmed receipts do.
            </p>
          </CardHeader>
          <CardContent>
            {!suppliers?.length || !locations?.length || !medicines?.length ? (
              <p className="text-sm text-[#7b8981]">
                Add an active supplier, location, and medicine before creating a purchase order.{" "}
                {!suppliers?.length && <Link className="font-semibold text-[#07875d]" href="/suppliers">Manage suppliers</Link>}
                {!medicines?.length && <Link className="font-semibold text-[#07875d]" href="/medicines">Manage medicines</Link>}
              </p>
            ) : (
              <PurchaseOrderForm
                action={createPurchaseOrderAction}
                initialMedicineId={initialMedicineId}
                locations={locations}
                medicines={medicines}
                suppliers={suppliers}
                today={today}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
              <div>
                <CardTitle>Purchase order history</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">{totalCount.toLocaleString()} order(s)</p>
              </div>
              <form action="/purchase-orders" className="flex flex-col gap-2 sm:flex-row" method="get">
                <label className="relative">
                  <span className="sr-only">Search purchase order number</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#97a39b]" />
                  <input className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#07875d] sm:w-56" defaultValue={params.search ?? ""} maxLength={100} name="search" placeholder="Search PO number" />
                </label>
                <label>
                  <span className="sr-only">Filter purchase order status</span>
                  <select className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm sm:w-48" defaultValue={status} name="status">
                    <option value="all">All statuses</option>
                    <option value="draft">Draft</option>
                    <option value="submitted">Ordered</option>
                    <option value="partially_received">Partially received</option>
                    <option value="received">Received</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <button className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]" type="submit">Apply</button>
              </form>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {orders.map((order) => {
              const items = itemsByOrderId.get(order.id) ?? [];
              const orderReceipts = receiptsByOrderId.get(order.id) ?? [];
              const outstandingItems = items.filter((item) => item.received_quantity < item.ordered_quantity);
              const canReceive = order.status === "submitted" || order.status === "partially_received";
              return (
                <details className="rounded-xl border border-[#e8eeea] bg-white" key={order.id}>
                  <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3 p-4">
                    <span className="min-w-[180px]">
                      <span className="block text-sm font-semibold text-[#33443a]">{order.order_number}</span>
                      <span className="mt-1 block text-[11px] text-[#8b9790]">{suppliersById.get(order.supplier_id) ?? "Unavailable supplier"}</span>
                    </span>
                    <span className="text-xs text-[#59675f]">
                      Ordered {formatTimestamp(order.created_at, context.pharmacy.time_zone)}
                    </span>
                    <span className="text-xs text-[#59675f]">
                      Delivery {formatDate(order.expected_delivery_date)}
                    </span>
                    <Badge tone={statusTones[order.status] ?? "gray"}>{statusNames[order.status] ?? order.status}</Badge>
                    <span className="text-xs font-semibold text-[#36473d]">
                      {formatCurrency(Number(order.subtotal), context.pharmacy.currency_code)}
                    </span>
                  </summary>
                  <div className="border-t border-[#edf1ee] p-4">
                    {order.notes && <p className="mb-3 text-xs text-[#7b8981]">{order.notes}</p>}
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px] text-left">
                        <thead>
                          <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                            <th className="pb-2 pr-3">Medicine</th>
                            <th className="pb-2 pr-3">Ordered</th>
                            <th className="pb-2 pr-3">Received</th>
                            <th className="pb-2 pr-3">Remaining</th>
                            <th className="pb-2 pr-3">Unit cost</th>
                            <th className="pb-2">Line total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => {
                            const medicine = medicinesById.get(item.medicine_id);
                            return (
                              <tr className="border-b border-[#f0f3f1] last:border-0" key={item.id}>
                                <td className="py-2.5 pr-3 text-xs font-medium text-[#33443a]">
                                  {medicine?.name ?? "Unavailable medicine"}
                                  {medicine?.strength ? ` · ${medicine.strength}` : ""}
                                </td>
                                <td className="py-2.5 pr-3 text-xs text-[#59675f]">{item.ordered_quantity} {medicine?.unit ?? ""}</td>
                                <td className="py-2.5 pr-3 text-xs text-[#59675f]">{item.received_quantity} {medicine?.unit ?? ""}</td>
                                <td className="py-2.5 pr-3 text-xs font-semibold text-[#59675f]">{item.ordered_quantity - item.received_quantity} {medicine?.unit ?? ""}</td>
                                <td className="py-2.5 pr-3 text-xs text-[#59675f]">{formatCurrency(Number(item.unit_cost), context.pharmacy.currency_code)}</td>
                                <td className="py-2.5 text-xs text-[#59675f]">{formatCurrency(Number(item.unit_cost) * item.ordered_quantity, context.pharmacy.currency_code)}</td>
                              </tr>
                            );
                          })}
                          {!items.length && (
                            <tr><td className="py-6 text-center text-xs text-[#8b9790]" colSpan={6}>No order lines.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    {orderReceipts.length > 0 && (
                      <p className="mt-3 text-xs text-[#7b8981]">
                        Confirmed delivery dates:{" "}
                        {orderReceipts
                          .map((receipt) =>
                            formatTimestamp(receipt.created_at, context.pharmacy.time_zone),
                          )
                          .join(", ")}
                      </p>
                    )}

                    {order.status === "draft" && (
                      <div className="mt-4 flex gap-2">
                        <form action={submitPurchaseOrderAction}>
                          <input name="purchase_order_id" type="hidden" value={order.id} />
                          <button className="h-9 rounded-xl bg-[#07875d] px-3 text-xs font-semibold text-white hover:bg-[#067650]" type="submit">Submit order</button>
                        </form>
                        <form action={cancelPurchaseOrderAction}>
                          <input name="purchase_order_id" type="hidden" value={order.id} />
                          <button className="h-9 rounded-xl border border-[#e1e8e4] px-3 text-xs font-semibold text-[#a6473d] hover:bg-[#fff4f2]" type="submit">Cancel</button>
                        </form>
                      </div>
                    )}
                    {order.status === "submitted" && (
                      <form action={cancelPurchaseOrderAction} className="mt-4">
                        <input name="purchase_order_id" type="hidden" value={order.id} />
                        <button className="h-9 rounded-xl border border-[#e1e8e4] px-3 text-xs font-semibold text-[#a6473d] hover:bg-[#fff4f2]" type="submit">Cancel order</button>
                      </form>
                    )}

                    {canReceive && outstandingItems.length > 0 && (
                      <form action={receivePurchaseOrderAction} className="mt-5 border-t border-[#edf1ee] pt-4">
                        <input name="purchase_order_id" type="hidden" value={order.id} />
                        <input name="idempotency_key" type="hidden" value={randomUUID()} />
                        <h3 className="text-sm font-semibold text-[#33443a]">Confirm delivery</h3>
                        <p className="mb-3 mt-1 text-xs text-[#8b9790]">
                          Enter only quantities delivered now. Each receipt creates an inventory movement; unreceived lines stay outstanding.
                        </p>
                        <div className="space-y-3">
                          {outstandingItems.map((item) => {
                            const medicine = medicinesById.get(item.medicine_id);
                            return (
                              <div className="grid gap-2 rounded-xl bg-[#f7faf8] p-3 sm:grid-cols-2 xl:grid-cols-5" key={item.id}>
                                <input name="purchase_order_item_id" type="hidden" value={item.id} />
                                <div className="sm:col-span-2 xl:col-span-1">
                                  <span className="block text-[10px] font-semibold uppercase text-[#98a39c]">Medicine</span>
                                  <span className="mt-1 block text-xs font-medium text-[#33443a]">{medicine?.name ?? "Unavailable medicine"}</span>
                                  <span className="mt-1 block text-[10px] text-[#8b9790]">Remaining {item.ordered_quantity - item.received_quantity} {medicine?.unit ?? ""}</span>
                                </div>
                                <label>
                                  <span className="mb-1 block text-[10px] font-medium text-[#59675f]">Quantity received</span>
                                  <input className={`${inputClass} h-9`} max={item.ordered_quantity - item.received_quantity} min={0} name={`quantity_${item.id}`} step={1} type="number" defaultValue={0} />
                                </label>
                                <label>
                                  <span className="mb-1 block text-[10px] font-medium text-[#59675f]">Batch number</span>
                                  <input className={`${inputClass} h-9`} maxLength={100} name={`batch_number_${item.id}`} />
                                </label>
                                <label>
                                  <span className="mb-1 block text-[10px] font-medium text-[#59675f]">Expiry date</span>
                                  <input className={`${inputClass} h-9`} min={today} name={`expiry_date_${item.id}`} type="date" />
                                </label>
                                <label>
                                  <span className="mb-1 block text-[10px] font-medium text-[#59675f]">Selling price / MRP</span>
                                  <input className={`${inputClass} h-9`} min={0} name={`selling_price_${item.id}`} step="0.01" type="number" />
                                </label>
                              </div>
                            );
                          })}
                        </div>
                        <button className="mt-3 h-9 rounded-xl bg-[#07875d] px-4 text-xs font-semibold text-white hover:bg-[#067650]" type="submit">Confirm receipt</button>
                      </form>
                    )}
                  </div>
                </details>
              );
            })}
            {!orders.length && (
              <p className="py-12 text-center text-xs text-[#8b9790]">No purchase orders match these filters.</p>
            )}
            <div className="flex items-center justify-between border-t border-[#edf1ee] pt-4 text-xs text-[#7b8981]">
              <span>Page {page} of {totalPages}</span>
              <div className="flex gap-2">
                <Link aria-disabled={page <= 1} className={`rounded-lg border border-[#e1e8e4] px-3 py-2 font-semibold ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-[#f7faf8]"}`} href={pageHref(Math.max(1, page - 1))}>Previous</Link>
                <Link aria-disabled={page >= totalPages} className={`rounded-lg border border-[#e1e8e4] px-3 py-2 font-semibold ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-[#f7faf8]"}`} href={pageHref(Math.min(totalPages, page + 1))}>Next</Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
