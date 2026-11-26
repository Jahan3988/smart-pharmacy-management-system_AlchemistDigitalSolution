import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { z } from "zod";
import { createMedicineAction, updateMedicineAction } from "@/app/medicines/actions";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  MedicineFields,
  type MedicineFormValues,
} from "@/components/medicines/medicine-fields";
import { requireAuthorizedModule } from "@/lib/auth";

const pageSize = 20;

const errorMessages: Record<string, string> = {
  "invalid-medicine": "Check the medicine fields and enter a valid name, category, unit, and minimum stock.",
  "duplicate-barcode": "That barcode is already assigned to another medicine in this pharmacy.",
  "category-unavailable": "Choose an active category in this pharmacy.",
  "medicine-not-found": "That medicine could not be found in this pharmacy.",
};

const successMessages: Record<string, string> = {
  created: "Medicine added.",
  updated: "Medicine updated.",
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

export default async function MedicinesPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    category?: string;
    status?: string;
    page?: string;
    edit?: string;
    error?: string;
    success?: string;
  }>;
}) {
  const context = await requireAuthorizedModule("/medicines");
  const params = await searchParams;
  const search = safeSearch(params.search ?? "");
  const categoryId = z.string().uuid().safeParse(params.category);
  const selectedCategory = categoryId.success ? categoryId.data : null;
  const status =
    context.role === "admin" &&
    (params.status === "active" || params.status === "inactive")
      ? params.status
      : "all";
  const requestedPage = pageNumber(params.page);

  const { data: categories, error: categoriesError } = await context.supabase
    .from("categories")
    .select("id, name, is_active")
    .eq("pharmacy_id", context.pharmacy.id)
    .order("name");

  if (categoriesError) {
    throw new Error(`Unable to load medicine categories: ${categoriesError.message}`);
  }

  const buildMedicineQuery = () => {
    let query = context.supabase
      .from("medicines")
      .select(
        "id, name, generic_name, brand_name, category_id, strength, dosage_form, barcode, unit, minimum_stock, is_active",
        { count: "exact" },
      )
      .eq("pharmacy_id", context.pharmacy.id);

    if (search) {
      const pattern = `%${search}%`;
      query = query.or(
        `name.ilike.${pattern},generic_name.ilike.${pattern},brand_name.ilike.${pattern},strength.ilike.${pattern},barcode.ilike.${pattern}`,
      );
    }
    if (selectedCategory) query = query.eq("category_id", selectedCategory);
    if (status === "active") query = query.eq("is_active", true);
    if (status === "inactive") query = query.eq("is_active", false);

    return query;
  };

  let page = requestedPage;
  const firstPageResult = await buildMedicineQuery()
    .order("name")
    .range((page - 1) * pageSize, page * pageSize - 1);
  let medicines = firstPageResult.data;
  const count = firstPageResult.count;
  let error = firstPageResult.error;

  if (error) {
    throw new Error(`Unable to load medicines: ${error.message}`);
  }

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (page > totalPages) {
    page = totalPages;
    const result = await buildMedicineQuery()
      .order("name")
      .range((page - 1) * pageSize, page * pageSize - 1);
    medicines = result.data;
    error = result.error;
    if (error) {
      throw new Error(`Unable to load medicines: ${error.message}`);
    }
  }

  const editId = z.string().uuid().safeParse(params.edit);
  let editingMedicine: (MedicineFormValues & { id: string }) | null = null;
  if (context.role === "admin" && editId.success) {
    const { data, error: editError } = await context.supabase
      .from("medicines")
      .select(
        "id, name, generic_name, brand_name, category_id, strength, dosage_form, barcode, unit, minimum_stock, is_active",
      )
      .eq("id", editId.data)
      .eq("pharmacy_id", context.pharmacy.id)
      .maybeSingle();

    if (editError) {
      throw new Error(`Unable to load medicine details: ${editError.message}`);
    }
    if (data) editingMedicine = data;
  }

  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );
  const activeCategories = categories.filter((category) => category.is_active);
  const editCategories = editingMedicine
    ? categories.filter(
        (category) =>
          category.is_active || category.id === editingMedicine?.category_id,
      )
    : [];
  const userName = context.displayName;

  const paginationParams = new URLSearchParams();
  if (search) paginationParams.set("search", search);
  if (selectedCategory) paginationParams.set("category", selectedCategory);
  if (status !== "all") paginationParams.set("status", status);
  const pageHref = (nextPage: number) => {
    const query = new URLSearchParams(paginationParams);
    query.set("page", String(nextPage));
    return `/medicines?${query.toString()}`;
  };
  const editHref = (medicineId: string) => {
    const query = new URLSearchParams(paginationParams);
    query.set("page", String(page));
    query.set("edit", medicineId);
    return `/medicines?${query.toString()}`;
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
          <span className="text-[#516158]">Medicines</span>
        </div>
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
              Medicines
            </h1>
            <p className="mt-1.5 text-sm text-[#7b8981]">
              Search the medicine catalog for {context.pharmacy.name}.
            </p>
          </div>
          {context.role === "admin" && (
            <Link
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#07875d] px-4 text-sm font-medium text-white hover:bg-[#067650]"
              href="/medicines#medicine-form"
            >
              <Plus className="size-4" />
              Add medicine
            </Link>
          )}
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
          <Card className="mb-5" id="medicine-form">
            <CardHeader>
              <CardTitle>
                {editingMedicine ? "Edit medicine" : "Add a medicine"}
              </CardTitle>
              <p className="text-xs text-[#8b9790]">
                {editingMedicine
                  ? "Update catalog details and activation status."
                  : "Set catalog, barcode, unit, and minimum-stock details."}
              </p>
            </CardHeader>
            <CardContent>
              {editingMedicine ? (
                <form action={updateMedicineAction} className="space-y-4">
                  <input
                    name="medicine_id"
                    type="hidden"
                    value={editingMedicine.id}
                  />
                  <MedicineFields
                    categories={editCategories}
                    values={editingMedicine}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]"
                      type="submit"
                    >
                      Save changes
                    </button>
                    <Link
                      className="inline-flex h-10 items-center rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]"
                      href="/medicines"
                    >
                      Cancel
                    </Link>
                  </div>
                </form>
              ) : (
                <form action={createMedicineAction} className="space-y-4">
                  {activeCategories.length ? (
                    <>
                      <MedicineFields categories={activeCategories} />
                      <button
                        className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]"
                        type="submit"
                      >
                        Save medicine
                      </button>
                    </>
                  ) : (
                    <p className="text-sm text-[#7b8981]">
                      Add an active category before creating a medicine.{" "}
                      <Link
                        className="font-semibold text-[#07875d]"
                        href="/categories"
                      >
                        Manage categories
                      </Link>
                    </p>
                  )}
                </form>
              )}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
              <div>
                <CardTitle>Medicine catalog</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">
                  {totalCount.toLocaleString()} medicine(s)
                </p>
              </div>
              <form
                action="/medicines"
                className="flex flex-col gap-2 sm:flex-row"
                method="get"
              >
                <label className="relative">
                  <span className="sr-only">
                    Search medicine names, brands, or barcode
                  </span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#97a39b]" />
                  <input
                    className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#07875d] sm:w-64"
                    defaultValue={params.search ?? ""}
                    maxLength={100}
                    name="search"
                    placeholder="Search medicines"
                  />
                </label>
                <label>
                  <span className="sr-only">Filter by category</span>
                  <select
                    className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm sm:w-44"
                    defaultValue={selectedCategory ?? ""}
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
                {context.role === "admin" && (
                  <label>
                    <span className="sr-only">Filter by status</span>
                    <select
                      className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm sm:w-36"
                      defaultValue={status}
                      name="status"
                    >
                      <option value="all">All statuses</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </label>
                )}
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
            <table className="w-full min-w-[980px] text-left">
              <thead>
                <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                  <th className="pb-3 pr-4">Medicine</th>
                  <th className="pb-3 pr-4">Category</th>
                  <th className="pb-3 pr-4">Strength / form</th>
                  <th className="pb-3 pr-4">Barcode</th>
                  <th className="pb-3 pr-4">Unit</th>
                  <th className="pb-3 pr-4">Min. stock</th>
                  <th className="pb-3 pr-4">Status</th>
                  {context.role === "admin" && <th className="pb-3">Action</th>}
                </tr>
              </thead>
              <tbody>
                {(medicines ?? []).map((medicine) => (
                  <tr
                    className="border-b border-[#f0f3f1] last:border-0"
                    key={medicine.id}
                  >
                    <td className="py-3.5 pr-4">
                      <span className="block text-xs font-semibold text-[#33443a]">
                        {medicine.name}
                      </span>
                      <span className="mt-1 block text-[10px] text-[#98a39c]">
                        {[medicine.brand_name, medicine.generic_name]
                          .filter(Boolean)
                          .join(" · ") || "No brand or generic name"}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      {categoryNames.get(medicine.category_id) ?? "Unavailable"}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      {[medicine.strength, medicine.dosage_form]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="py-3.5 pr-4 font-mono text-[11px] text-[#7e8b83]">
                      {medicine.barcode ?? "—"}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      {medicine.unit}
                    </td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">
                      {medicine.minimum_stock.toLocaleString()}
                    </td>
                    <td className="py-3.5 pr-4">
                      <Badge tone={medicine.is_active ? "green" : "gray"}>
                        {medicine.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    {context.role === "admin" && (
                      <td className="py-3.5">
                        <Link
                          className="text-xs font-semibold text-[#07875d] hover:underline"
                          href={editHref(medicine.id)}
                        >
                          Edit
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
                {!medicines?.length && (
                  <tr>
                    <td
                      className="py-12 text-center text-xs text-[#8b9790]"
                      colSpan={context.role === "admin" ? 8 : 7}
                    >
                      No medicines match these filters.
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
