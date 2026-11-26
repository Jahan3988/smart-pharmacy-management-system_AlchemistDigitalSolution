import Link from "next/link";
import { Plus, Search, Tags } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  createCategoryAction,
  updateCategoryAction,
} from "@/app/categories/actions";
import { requireAdminContext } from "@/lib/auth";
import { z } from "zod";

const errorMessages: Record<string, string> = {
  "invalid-category": "Enter a category name up to 100 characters and a description up to 500 characters.",
  "duplicate-name": "A category with that name already exists in this pharmacy.",
  "category-not-found": "That category could not be found in this pharmacy.",
};

const successMessages: Record<string, string> = {
  created: "Category added.",
  updated: "Category updated.",
};

type CategoryStatus = "all" | "active" | "inactive";

const categoryRowsSchema = z.array(
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    description: z.string().nullable(),
    is_active: z.boolean(),
    created_at: z.string(),
    medicine_count: z.coerce.number().int().nonnegative(),
  }),
);

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    status?: string;
    error?: string;
    success?: string;
  }>;
}) {
  const context = await requireAdminContext();
  const params = await searchParams;
  const search = (params.search ?? "").trim().slice(0, 100);
  const status: CategoryStatus =
    params.status === "active" || params.status === "inactive"
      ? params.status
      : "all";

  const { data: categories, error } = await context.supabase.rpc(
    "get_pharmacy_categories",
    {
      p_pharmacy_id: context.pharmacy.id,
      p_search: search || null,
      p_status: status,
    },
  );

  if (error) {
    throw new Error(`Unable to load categories: ${error.message}`);
  }
  const categoryRows = categoryRowsSchema.parse(categories);

  const userName = context.displayName;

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
          <span className="text-[#516158]">Categories</span>
        </div>

        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
              Categories
            </h1>
            <p className="mt-1.5 text-sm text-[#7b8981]">
              Organize medicines for {context.pharmacy.name}.
            </p>
          </div>
          <Link
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#07875d] px-4 text-sm font-medium text-white transition-colors hover:bg-[#067650]"
            href="#add-category"
          >
            <Plus className="size-4" />
            Add category
          </Link>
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

        <Card id="add-category" className="mb-5">
          <CardHeader>
            <CardTitle>Add a category</CardTitle>
            <p className="text-xs text-[#8b9790]">
              Category names are unique within this pharmacy.
            </p>
          </CardHeader>
          <CardContent>
            <form
              action={createCategoryAction}
              className="grid gap-3 md:grid-cols-[minmax(180px,0.8fr)_minmax(240px,1.4fr)_auto]"
            >
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">
                  Name
                </span>
                <input
                  autoComplete="off"
                  className="h-10 w-full rounded-xl border border-[#dfe7e2] px-3 text-sm outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
                  maxLength={100}
                  name="name"
                  required
                />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">
                  Description <span className="font-normal text-[#9aa59f]">(optional)</span>
                </span>
                <input
                  className="h-10 w-full rounded-xl border border-[#dfe7e2] px-3 text-sm outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
                  maxLength={500}
                  name="description"
                />
              </label>
              <button
                className="h-10 self-end rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]"
                type="submit"
              >
                Add category
              </button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <CardTitle>Medicine categories</CardTitle>
                <p className="mt-1 text-xs text-[#8b9790]">
                  {categoryRows.length} categor{categoryRows.length === 1 ? "y" : "ies"}
                </p>
              </div>
              <form
                action="/categories"
                className="flex flex-col gap-2 sm:flex-row"
                method="get"
              >
                <label className="relative">
                  <span className="sr-only">Search category names</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#97a39b]" />
                  <input
                    className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#07875d] sm:w-56"
                    maxLength={100}
                    name="search"
                    placeholder="Search categories"
                    defaultValue={search}
                  />
                </label>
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
                <button
                  className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]"
                  type="submit"
                >
                  Apply
                </button>
                {(search || status !== "all") && (
                  <Link
                    className="inline-flex h-10 items-center justify-center px-2 text-xs font-semibold text-[#07875d]"
                    href="/categories"
                  >
                    Clear
                  </Link>
                )}
              </form>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left">
              <thead>
                <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                  <th className="pb-3 pr-4">Category</th>
                  <th className="pb-3 pr-4">Description</th>
                  <th className="pb-3 pr-4">Medicines</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {categoryRows.map((category) => {
                  const formId = `update-category-${category.id}`;
                  return (
                    <tr
                      className="border-b border-[#f0f3f1] last:border-0"
                      key={category.id}
                    >
                      <td className="py-3 pr-4">
                        <form
                          action={updateCategoryAction}
                          id={formId}
                        />
                        <input
                          form={formId}
                          name="category_id"
                          type="hidden"
                          value={category.id}
                        />
                        <label className="sr-only" htmlFor={`${formId}-name`}>
                          Category name
                        </label>
                        <input
                          className="h-9 w-full rounded-lg border border-[#e3eae6] px-2.5 text-xs font-semibold text-[#33443a] outline-none focus:border-[#07875d]"
                          defaultValue={category.name}
                          form={formId}
                          id={`${formId}-name`}
                          maxLength={100}
                          name="name"
                          required
                        />
                      </td>
                      <td className="py-3 pr-4">
                        <label
                          className="sr-only"
                          htmlFor={`${formId}-description`}
                        >
                          Category description
                        </label>
                        <input
                          className="h-9 w-full rounded-lg border border-[#e3eae6] px-2.5 text-xs text-[#59675f] outline-none focus:border-[#07875d]"
                          defaultValue={category.description ?? ""}
                          form={formId}
                          id={`${formId}-description`}
                          maxLength={500}
                          name="description"
                        />
                      </td>
                      <td className="py-3 pr-4 text-xs text-[#59675f]">
                        {category.medicine_count.toLocaleString()}
                      </td>
                      <td className="py-3 pr-4">
                        <label className="flex items-center gap-2 text-xs text-[#59675f]">
                          <input
                            className="size-4 accent-[#07875d]"
                            defaultChecked={category.is_active}
                            form={formId}
                            name="is_active"
                            type="checkbox"
                          />
                          <Badge tone={category.is_active ? "green" : "gray"}>
                            {category.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </label>
                      </td>
                      <td className="py-3">
                        <button
                          className="h-9 rounded-lg border border-[#e1e8e4] px-3 text-xs font-semibold text-[#34443b] hover:bg-[#f7faf8]"
                          form={formId}
                          type="submit"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!categoryRows.length && (
                  <tr>
                    <td className="py-12 text-center" colSpan={5}>
                      <span className="mx-auto flex size-10 items-center justify-center rounded-xl bg-[#f0f8f3] text-[#07875d]">
                        <Tags className="size-5" />
                      </span>
                      <p className="mt-3 text-sm font-semibold text-[#35463c]">
                        No categories found
                      </p>
                      <p className="mt-1 text-xs text-[#8b9790]">
                        Try another search or add a new category.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
