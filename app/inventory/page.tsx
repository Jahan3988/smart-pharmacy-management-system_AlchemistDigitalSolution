import { randomUUID } from "node:crypto";
import Link from "next/link";
import { z } from "zod";
import { AppShell } from "@/components/app-shell";
import { ManualStockForm } from "@/components/inventory/manual-stock-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAuthorizedModule } from "@/lib/auth";
import { formatCurrency } from "@/lib/format-currency";

const pageSize = 25;

const errorMessages: Record<string, string> = {
  "invalid-stock-entry": "Enter a valid medicine, location, supplier, batch, expiry, quantity, and prices.",
  "medicine-unavailable": "The selected medicine is no longer active in this category.",
  "location-unavailable": "Select an active location assigned to this pharmacy.",
  "supplier-unavailable": "Select an active supplier assigned to this pharmacy.",
  "batch-conflict": "This batch number already exists with different expiry or price details. Use a distinct batch number or match the existing batch.",
  "expired-batch": "Stock cannot be added to a batch that is already expired.",
};

const successMessages: Record<string, string> = {
  "stock-added": "Stock was added and the inventory movement was recorded.",
};

const managementRowsSchema = z.array(
  z.object({
    id: z.string().uuid(),
    batch_number: z.string(),
    expiry_date: z.string(),
    purchase_price: z.coerce.number(),
    selling_price: z.coerce.number(),
    quantity_received: z.coerce.number(),
    available_quantity: z.number().int(),
    received_at: z.string(),
    medicine_name: z.string(),
    barcode: z.string().nullable(),
    generic_name: z.string().nullable(),
    brand_name: z.string().nullable(),
    strength: z.string().nullable(),
    dosage_form: z.string().nullable(),
    unit: z.string(),
    category_id: z.string().uuid(),
    category_name: z.string(),
    supplier_name: z.string(),
    location_name: z.string(),
  }),
);

const lookupRowsSchema = z.array(
  z.object({
    id: z.string().uuid(),
    batch_number: z.string(),
    expiry_date: z.string(),
    selling_price: z.coerce.number(),
    available_quantity: z.number().int(),
    received_at: z.string(),
    medicine_name: z.string(),
    barcode: z.string().nullable(),
    generic_name: z.string().nullable(),
    brand_name: z.string().nullable(),
    strength: z.string().nullable(),
    dosage_form: z.string().nullable(),
    unit: z.string(),
    category_id: z.string().uuid(),
    category_name: z.string(),
    location_name: z.string(),
  }),
);

type InventoryRow = {
  id: string;
  batch_number: string;
  expiry_date: string;
  purchase_price: number | null;
  selling_price: number;
  quantity_received: number | null;
  available_quantity: number;
  received_at: string;
  medicine_name: string;
  generic_name: string | null;
  brand_name: string | null;
  strength: string | null;
  dosage_form: string | null;
  unit: string;
  category_id: string;
  category_name: string;
  supplier_name: string | null;
  location_name: string;
};

type InventoryExpiryFilter =
  | "all"
  | "expired"
  | "expiring"
  | "in-stock"
  | "out-of-stock";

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

function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function formatExpiryDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00.000Z`));
}

function formatPharmacyTimestamp(value: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone,
  }).format(new Date(value));
}

function expiryTone(date: string, today: string, expiringThrough: string) {
  if (date < today) return "red" as const;
  if (date <= expiringThrough) return "amber" as const;
  return "green" as const;
}

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    category?: string;
    expiry?: string;
    page?: string;
    error?: string;
    success?: string;
  }>;
}) {
  const context = await requireAuthorizedModule("/inventory");
  const params = await searchParams;
  const search = safeSearch(params.search ?? "");
  const categoryValue = z.string().uuid().safeParse(params.category);
  const categoryId = categoryValue.success ? categoryValue.data : null;
  const allowedExpiryFilters: InventoryExpiryFilter[] =
    context.role === "admin"
      ? ["all", "expired", "expiring", "in-stock", "out-of-stock"]
      : ["all", "expiring"];
  const expiryFilter = allowedExpiryFilters.includes(
    params.expiry as InventoryExpiryFilter,
  )
    ? (params.expiry as InventoryExpiryFilter)
    : "all";
  const requestedPage = pageNumber(params.page);
  const today = pharmacyDate(context.pharmacy.time_zone);
  const expiringThrough = addDays(today, 30);

  const [
    { data: categories, error: categoriesError },
    locationsResult,
    suppliersResult,
  ] = await Promise.all([
    context.supabase
      .from("categories")
      .select("id, name")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name"),
    context.role === "admin"
      ? context.supabase
          .from("locations")
          .select("id, name")
          .eq("pharmacy_id", context.pharmacy.id)
          .eq("is_active", true)
          .order("name")
      : Promise.resolve({ data: [], error: null }),
    context.role === "admin"
      ? context.supabase
          .from("suppliers")
          .select("id, name")
          .eq("pharmacy_id", context.pharmacy.id)
          .eq("is_active", true)
          .order("name")
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (categoriesError) {
    throw new Error(`Unable to load inventory categories: ${categoriesError.message}`);
  }
  if (locationsResult.error) {
    throw new Error(`Unable to load pharmacy locations: ${locationsResult.error.message}`);
  }
  if (suppliersResult.error) {
    throw new Error(`Unable to load suppliers: ${suppliersResult.error.message}`);
  }

  const buildManagementQuery = () => {
    let query = context.supabase
      .from("medicine_batch_management")
      .select("*", { count: "exact" })
      .eq("pharmacy_id", context.pharmacy.id);

    if (search) {
      const pattern = `%${search}%`;
      query = query.or(
        `medicine_name.ilike.${pattern},generic_name.ilike.${pattern},brand_name.ilike.${pattern},strength.ilike.${pattern},barcode.ilike.${pattern},batch_number.ilike.${pattern},supplier_name.ilike.${pattern}`,
      );
    }
    if (categoryId) query = query.eq("category_id", categoryId);
    if (expiryFilter === "expired") query = query.lt("expiry_date", today);
    if (expiryFilter === "expiring") {
      query = query.gte("expiry_date", today).lte("expiry_date", expiringThrough);
    }
    if (expiryFilter === "in-stock") query = query.gt("available_quantity", 0);
    if (expiryFilter === "out-of-stock") query = query.eq("available_quantity", 0);

    return query;
  };

  const buildLookupQuery = () => {
    let query = context.supabase
      .from("medicine_stock_lookup")
      .select("*", { count: "exact" })
      .eq("pharmacy_id", context.pharmacy.id);

    if (search) {
      const pattern = `%${search}%`;
      query = query.or(
        `medicine_name.ilike.${pattern},generic_name.ilike.${pattern},brand_name.ilike.${pattern},strength.ilike.${pattern},barcode.ilike.${pattern},batch_number.ilike.${pattern}`,
      );
    }
    if (categoryId) query = query.eq("category_id", categoryId);
    if (expiryFilter === "expiring") {
      query = query.gte("expiry_date", today).lte("expiry_date", expiringThrough);
    }

    return query;
  };

  let page = requestedPage;
  let rows: InventoryRow[] = [];
  let totalCount = 0;
  if (context.role === "admin") {
    let result = await buildManagementQuery()
      .order("expiry_date")
      .order("medicine_name")
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (result.error) {
      throw new Error(`Unable to load inventory batches: ${result.error.message}`);
    }

    totalCount = result.count ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    if (page > totalPages) {
      page = totalPages;
      result = await buildManagementQuery()
        .order("expiry_date")
        .order("medicine_name")
        .range((page - 1) * pageSize, page * pageSize - 1);
      if (result.error) {
        throw new Error(`Unable to load inventory batches: ${result.error.message}`);
      }
    }

    rows = managementRowsSchema.parse(result.data).map((row) => row);
  } else {
    let result = await buildLookupQuery()
      .order("expiry_date")
      .order("medicine_name")
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (result.error) {
      throw new Error(`Unable to load inventory batches: ${result.error.message}`);
    }

    totalCount = result.count ?? 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    if (page > totalPages) {
      page = totalPages;
      result = await buildLookupQuery()
        .order("expiry_date")
        .order("medicine_name")
        .range((page - 1) * pageSize, page * pageSize - 1);
      if (result.error) {
        throw new Error(`Unable to load inventory batches: ${result.error.message}`);
      }
    }

    rows = lookupRowsSchema.parse(result.data).map((row) => ({
      ...row,
      purchase_price: null,
      quantity_received: null,
      supplier_name: null,
    }));
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const userName = context.displayName;
  const paginationParams = new URLSearchParams();
  if (search) paginationParams.set("search", search);
  if (categoryId) paginationParams.set("category", categoryId);
  if (expiryFilter !== "all") paginationParams.set("expiry", expiryFilter);
  const pageHref = (nextPage: number) => {
    const query = new URLSearchParams(paginationParams);
    query.set("page", String(nextPage));
    return `/inventory?${query.toString()}`;
  };

  return (
    <AppShell
      role={context.role}
      userName={userName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <main className="mx-auto max-w-[1500px] px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6 text-xs font-medium text-[#89958e]">
          Workspace <span className="mx-2 text-[#c0c9c4]">/</span>
          <span className="text-[#516158]">Inventory</span>
        </div>
        <div className="mb-6">
          <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
            Inventory
          </h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Batch-level stock across {context.pharmacy.name}.
          </p>
        </div>

        {params.error && errorMessages[params.error] && (
          <p
            className="mb-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]"
            role="alert"
          >
            {errorMessages[params.error]}
          </p>
        )}
        {params.success && successMessages[params.success] && (
          <p
            className="mb-5 rounded-xl border border-[#d9eee2] bg-[#f0f8f3] px-3.5 py-3 text-xs text-[#276d4c]"
            role="status"
          >
            {successMessages[params.success]}
          </p>
        )}

        {context.role === "admin" && (
          <Card className="mb-5">
            <CardHeader>
              <CardTitle>Manual stock entry</CardTitle>
              <p className="text-xs text-[#8b9790]">
                Each entry is recorded through the atomic stock RPC and inventory movement trigger.
                Different batch numbers remain separate. The received date is recorded when the entry is saved.
              </p>
            </CardHeader>
            <CardContent>
              {!categories.length && (
                <p className="mb-4 text-xs text-[#a66b08]">
                  Create an active category and medicine before adding stock.{" "}
                  <Link className="font-semibold text-[#07875d]" href="/categories">
                    Manage categories
                  </Link>
                </p>
              )}
              <ManualStockForm
                categories={categories}
                locations={locationsResult.data ?? []}
                suppliers={suppliersResult.data ?? []}
                idempotencyKey={randomUUID()}
                today={today}
              />
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-center">
              <div>
                <CardTitle>Stock batches</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">
                  {totalCount.toLocaleString()} batch(es)
                </p>
              </div>
              <form
                action="/inventory"
                className="flex flex-col gap-2 sm:flex-row"
                method="get"
              >
                <label className="relative">
                  <span className="sr-only">
                    Search medicine, barcode, batch number, or supplier
                  </span>
                  <input
                    className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm outline-none focus:border-[#07875d] sm:w-60"
                    defaultValue={params.search ?? ""}
                    maxLength={100}
                    name="search"
                    placeholder="Search inventory"
                  />
                </label>
                <label>
                  <span className="sr-only">Filter by category</span>
                  <select
                    className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm sm:w-44"
                    defaultValue={categoryId ?? ""}
                    name="category"
                  >
                    <option value="">All categories</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Filter inventory status</span>
                  <select
                    className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm sm:w-44"
                    defaultValue={expiryFilter}
                    name="expiry"
                  >
                    <option value="all">All stock</option>
                    {context.role === "admin" && (
                      <>
                        <option value="expired">Expired</option>
                        <option value="in-stock">In stock</option>
                        <option value="out-of-stock">Out of stock</option>
                      </>
                    )}
                    <option value="expiring">Expiring within 30 days</option>
                  </select>
                </label>
                <button
                  className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]"
                  type="submit"
                >
                  Apply
                </button>
              </form>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table
              className={`w-full text-left ${
                context.role === "admin" ? "min-w-[1280px]" : "min-w-[900px]"
              }`}
            >
              <thead>
                <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                  <th className="pb-3 pr-4">Medicine / batch</th>
                  <th className="pb-3 pr-4">Category</th>
                  <th className="pb-3 pr-4">Expiry</th>
                  {context.role === "admin" && (
                    <>
                      <th className="pb-3 pr-4">Supplier</th>
                      <th className="pb-3 pr-4">Received</th>
                      <th className="pb-3 pr-4">Purchase price</th>
                    </>
                  )}
                  <th className="pb-3 pr-4">Available</th>
                  <th className="pb-3 pr-4">Selling price / MRP</th>
                  <th className="pb-3 pr-4">Location</th>
                  <th className="pb-3">Received date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    className="border-b border-[#f0f3f1] last:border-0"
                    key={row.id}
                  >
                    <td className="py-3.5 pr-4">
                      <span className="block text-xs font-semibold text-[#33443a]">
                        {row.medicine_name}
                      </span>
                      <span className="mt-1 block text-[10px] text-[#98a39c]">
                        {[
                          row.brand_name,
                          row.strength,
                          row.dosage_form,
                          `Batch ${row.batch_number}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      {row.category_name}
                    </td>
                    <td className="py-3.5 pr-4">
                      <span className="block text-xs text-[#59675f]">
                        {formatExpiryDate(row.expiry_date)}
                      </span>
                      <Badge
                        className="mt-1"
                        tone={expiryTone(row.expiry_date, today, expiringThrough)}
                      >
                        {row.expiry_date < today
                          ? "Expired"
                          : row.expiry_date <= expiringThrough
                            ? "Expiring"
                            : "In date"}
                      </Badge>
                    </td>
                    {context.role === "admin" && (
                      <>
                        <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                          {row.supplier_name}
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                          {row.quantity_received?.toLocaleString() ?? "—"} {row.unit}
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                          {row.purchase_price === null
                            ? "—"
                            : formatCurrency(
                                row.purchase_price,
                                context.pharmacy.currency_code,
                              )}
                        </td>
                      </>
                    )}
                    <td className="py-3.5 pr-4 text-xs font-semibold text-[#36473d]">
                      {row.available_quantity.toLocaleString()} {row.unit}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      {formatCurrency(
                        row.selling_price,
                        context.pharmacy.currency_code,
                      )}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      {row.location_name}
                    </td>
                    <td className="py-3.5 text-xs text-[#7e8b83]">
                      {formatPharmacyTimestamp(
                        row.received_at,
                        context.pharmacy.time_zone,
                      )}
                    </td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <td
                      className="py-12 text-center text-xs text-[#8b9790]"
                      colSpan={context.role === "admin" ? 10 : 7}
                    >
                      No inventory batches match these filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="mt-4 flex items-center justify-between border-t border-[#edf1ee] pt-4 text-xs text-[#7b8981]">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Link
                  aria-disabled={page <= 1}
                  className={`rounded-lg border border-[#e1e8e4] px-3 py-2 font-semibold ${page <= 1 ? "pointer-events-none opacity-40" : "hover:bg-[#f7faf8]"}`}
                  href={pageHref(Math.max(1, page - 1))}
                >
                  Previous
                </Link>
                <Link
                  aria-disabled={page >= totalPages}
                  className={`rounded-lg border border-[#e1e8e4] px-3 py-2 font-semibold ${page >= totalPages ? "pointer-events-none opacity-40" : "hover:bg-[#f7faf8]"}`}
                  href={pageHref(Math.min(totalPages, page + 1))}
                >
                  Next
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
