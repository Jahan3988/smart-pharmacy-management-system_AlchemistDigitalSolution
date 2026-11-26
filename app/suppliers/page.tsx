import Link from "next/link";
import { Search, Truck } from "lucide-react";
import { z } from "zod";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  createSupplierAction,
  updateSupplierAction,
} from "@/app/suppliers/actions";
import { requireAdminContext } from "@/lib/auth";

const pageSize = 20;

const errors: Record<string, string> = {
  "invalid-supplier": "Enter a supplier name and valid contact details.",
  "supplier-not-found": "That supplier could not be found in this pharmacy.",
};

const successes: Record<string, string> = {
  created: "Supplier added.",
  updated: "Supplier updated.",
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

const inputClass =
  "h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    page?: string;
    edit?: string;
    error?: string;
    success?: string;
  }>;
}) {
  const context = await requireAdminContext();
  const params = await searchParams;
  const search = safeSearch(params.search ?? "");
  const requestedPage = pageNumber(params.page);

  const buildQuery = () => {
    let query = context.supabase
      .from("suppliers")
      .select(
        "id, name, company, contact_name, phone, email, address, notes, is_active, created_at",
        { count: "exact" },
      )
      .eq("pharmacy_id", context.pharmacy.id);

    if (search) {
      const pattern = `%${search}%`;
      query = query.or(
        `name.ilike.${pattern},company.ilike.${pattern},contact_name.ilike.${pattern},email.ilike.${pattern},phone.ilike.${pattern}`,
      );
    }

    return query;
  };

  let page = requestedPage;
  let result = await buildQuery()
    .order("name")
    .range((page - 1) * pageSize, page * pageSize - 1);
  if (result.error) {
    throw new Error(`Unable to load suppliers: ${result.error.message}`);
  }

  const totalCount = result.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (page > totalPages) {
    page = totalPages;
    result = await buildQuery()
      .order("name")
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (result.error) {
      throw new Error(`Unable to load suppliers: ${result.error.message}`);
    }
  }
  const suppliers = result.data ?? [];

  const editId = z.string().uuid().safeParse(params.edit);
  let editingSupplier: (typeof suppliers)[number] | null = null;
  if (editId.success) {
    const { data, error } = await context.supabase
      .from("suppliers")
      .select(
        "id, name, company, contact_name, phone, email, address, notes, is_active, created_at",
      )
      .eq("id", editId.data)
      .eq("pharmacy_id", context.pharmacy.id)
      .maybeSingle();
    if (error) {
      throw new Error(`Unable to load supplier details: ${error.message}`);
    }
    editingSupplier = data;
  }

  const pageHref = (nextPage: number) => {
    const query = new URLSearchParams();
    if (search) query.set("search", search);
    query.set("page", String(nextPage));
    return `/suppliers?${query.toString()}`;
  };
  const editHref = (id: string) => {
    const query = new URLSearchParams();
    if (search) query.set("search", search);
    query.set("page", String(page));
    query.set("edit", id);
    return `/suppliers?${query.toString()}#supplier-form`;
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
          <span className="text-[#516158]">Suppliers</span>
        </div>
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
              Suppliers
            </h1>
            <p className="mt-1.5 text-sm text-[#7b8981]">
              Maintain supplier contacts for {context.pharmacy.name}.
            </p>
          </div>
          <a
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#07875d] px-4 text-sm font-medium text-white hover:bg-[#067650]"
            href="#supplier-form"
          >
            <Truck className="size-4" />
            Add supplier
          </a>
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

        <Card className="mb-5" id="supplier-form">
          <CardHeader>
            <CardTitle>{editingSupplier ? "Edit supplier" : "Add a supplier"}</CardTitle>
            <p className="text-xs text-[#8b9790]">
              Save supplier details for purchase orders and inventory receipts.
            </p>
          </CardHeader>
          <CardContent>
            <form
              action={editingSupplier ? updateSupplierAction : createSupplierAction}
              className="space-y-4"
            >
              {editingSupplier && (
                <input
                  name="supplier_id"
                  type="hidden"
                  value={editingSupplier.id}
                />
              )}
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <label>
                  <span className="mb-1.5 block text-xs font-medium text-[#405148]">Supplier name</span>
                  <input className={inputClass} defaultValue={editingSupplier?.name ?? ""} maxLength={180} name="name" required />
                </label>
                <label>
                  <span className="mb-1.5 block text-xs font-medium text-[#405148]">Company</span>
                  <input className={inputClass} defaultValue={editingSupplier?.company ?? ""} maxLength={180} name="company" />
                </label>
                <label>
                  <span className="mb-1.5 block text-xs font-medium text-[#405148]">Contact person</span>
                  <input className={inputClass} defaultValue={editingSupplier?.contact_name ?? ""} maxLength={180} name="contact_name" />
                </label>
                <label>
                  <span className="mb-1.5 block text-xs font-medium text-[#405148]">Phone</span>
                  <input className={inputClass} defaultValue={editingSupplier?.phone ?? ""} maxLength={40} name="phone" type="tel" />
                </label>
                <label>
                  <span className="mb-1.5 block text-xs font-medium text-[#405148]">Email</span>
                  <input className={inputClass} defaultValue={editingSupplier?.email ?? ""} maxLength={254} name="email" type="email" />
                </label>
                <label>
                  <span className="mb-1.5 block text-xs font-medium text-[#405148]">Address</span>
                  <input className={inputClass} defaultValue={editingSupplier?.address ?? ""} maxLength={1000} name="address" />
                </label>
                <label className="sm:col-span-2 xl:col-span-3">
                  <span className="mb-1.5 block text-xs font-medium text-[#405148]">Notes</span>
                  <textarea className={`${inputClass} h-20 py-2`} defaultValue={editingSupplier?.notes ?? ""} maxLength={2000} name="notes" />
                </label>
                {editingSupplier && (
                  <label className="flex items-center gap-2 text-xs font-medium text-[#405148]">
                    <input className="size-4 accent-[#07875d]" defaultChecked={editingSupplier.is_active} name="is_active" type="checkbox" />
                    Active supplier
                  </label>
                )}
              </div>
              <div className="flex gap-2">
                <button className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]" type="submit">
                  {editingSupplier ? "Save changes" : "Save supplier"}
                </button>
                {editingSupplier && (
                  <Link className="inline-flex h-10 items-center rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]" href="/suppliers">
                    Cancel
                  </Link>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <CardTitle>Supplier directory</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">{totalCount.toLocaleString()} supplier(s)</p>
              </div>
              <form action="/suppliers" className="flex gap-2" method="get">
                <label className="relative">
                  <span className="sr-only">Search suppliers</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#97a39b]" />
                  <input className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#07875d] sm:w-64" defaultValue={params.search ?? ""} maxLength={100} name="search" placeholder="Search suppliers" />
                </label>
                <button className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]" type="submit">Search</button>
              </form>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left">
              <thead>
                <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                  <th className="pb-3 pr-4">Supplier / company</th>
                  <th className="pb-3 pr-4">Contact person</th>
                  <th className="pb-3 pr-4">Phone / email</th>
                  <th className="pb-3 pr-4">Address</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((supplier) => (
                  <tr className="border-b border-[#f0f3f1] last:border-0" key={supplier.id}>
                    <td className="py-3.5 pr-4">
                      <span className="block text-xs font-semibold text-[#33443a]">{supplier.name}</span>
                      <span className="mt-1 block text-[10px] text-[#98a39c]">{supplier.company ?? "No company listed"}</span>
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">{supplier.contact_name ?? "—"}</td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      <span className="block">{supplier.phone ?? "—"}</span>
                      <span className="mt-1 block text-[10px] text-[#98a39c]">{supplier.email ?? ""}</span>
                    </td>
                    <td className="max-w-56 truncate py-3.5 pr-4 text-xs text-[#59675f]">{supplier.address ?? "—"}</td>
                    <td className="py-3.5 pr-4">
                      <Badge tone={supplier.is_active ? "green" : "gray"}>{supplier.is_active ? "Active" : "Inactive"}</Badge>
                    </td>
                    <td className="py-3.5">
                      <Link className="text-xs font-semibold text-[#07875d] hover:underline" href={editHref(supplier.id)}>Edit</Link>
                    </td>
                  </tr>
                ))}
                {!suppliers.length && (
                  <tr><td className="py-12 text-center text-xs text-[#8b9790]" colSpan={6}>No suppliers match this search.</td></tr>
                )}
              </tbody>
            </table>
            <div className="mt-4 flex items-center justify-between border-t border-[#edf1ee] pt-4 text-xs text-[#7b8981]">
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
