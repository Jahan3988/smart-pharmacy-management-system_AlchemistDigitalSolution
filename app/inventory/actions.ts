"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";

const stockEntrySchema = z.object({
  category_id: z.string().uuid(),
  medicine_id: z.string().uuid(),
  location_id: z.string().uuid(),
  supplier_id: z.string().uuid(),
  batch_number: z.string().trim().min(1).max(100),
  expiry_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return (
        !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value
      );
    }),
  quantity: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() ? Number(value) : Number.NaN,
    z.number().int().positive().max(2147483647),
  ),
  purchase_price: z.preprocess(
    (value) =>
      typeof value === "string" && /^\d+(\.\d{1,2})?$/.test(value.trim())
        ? Number(value)
        : Number.NaN,
    z.number().finite().min(0).max(9999999999.99),
  ),
  selling_price: z.preprocess(
    (value) =>
      typeof value === "string" && /^\d+(\.\d{1,2})?$/.test(value.trim())
        ? Number(value)
        : Number.NaN,
    z.number().finite().min(0).max(9999999999.99),
  ),
  reason: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : ""),
    z.string().min(1).max(500),
  ),
  idempotency_key: z.string().uuid(),
});

const searchSchema = z.object({
  categoryId: z.string().uuid(),
  search: z.string().trim().max(100),
});

function redirectWithStatus(
  key: "error" | "success",
  value: string,
): never {
  const search = new URLSearchParams({ [key]: value });
  redirect(`/inventory?${search.toString()}`);
}

function safeSearch(value: string) {
  return value
    .replace(/[,%()_*".\\]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 100);
}

export async function searchStockMedicines(
  categoryId: string,
  search: string,
) {
  const context = await requireAdminContext();
  const parsed = searchSchema.safeParse({ categoryId, search });
  if (!parsed.success) {
    throw new Error("The medicine search request was invalid.");
  }

  const { data: category, error: categoryError } = await context.supabase
    .from("categories")
    .select("id")
    .eq("id", parsed.data.categoryId)
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("is_active", true)
    .maybeSingle();

  if (categoryError) {
    throw new Error(`Unable to validate the selected category: ${categoryError.message}`);
  }
  if (!category) return [];

  const needle = safeSearch(parsed.data.search);
  let query = context.supabase
    .from("medicines")
    .select("id, name, generic_name, brand_name, strength, barcode, unit")
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("category_id", parsed.data.categoryId)
    .eq("is_active", true)
    .order("name")
    .limit(20);

  if (needle) {
    const pattern = `%${needle}%`;
    query = query.or(
      `name.ilike.${pattern},generic_name.ilike.${pattern},brand_name.ilike.${pattern},strength.ilike.${pattern},barcode.ilike.${pattern}`,
    );
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`Unable to search medicines: ${error.message}`);
  }

  return data;
}

export async function addStockAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = stockEntrySchema.safeParse({
    category_id: formData.get("category_id"),
    medicine_id: formData.get("medicine_id"),
    location_id: formData.get("location_id"),
    supplier_id: formData.get("supplier_id"),
    batch_number: formData.get("batch_number"),
    expiry_date: formData.get("expiry_date"),
    quantity: formData.get("quantity"),
    purchase_price: formData.get("purchase_price"),
    selling_price: formData.get("selling_price"),
    reason: formData.get("reason"),
    idempotency_key: formData.get("idempotency_key"),
  });

  if (!parsed.success) {
    redirectWithStatus("error", "invalid-stock-entry");
  }

  const [medicineResult, locationResult, supplierResult] = await Promise.all([
    context.supabase
      .from("medicines")
      .select("id, category_id, is_active")
      .eq("id", parsed.data.medicine_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .maybeSingle(),
    context.supabase
      .from("locations")
      .select("id")
      .eq("id", parsed.data.location_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .maybeSingle(),
    context.supabase
      .from("suppliers")
      .select("id")
      .eq("id", parsed.data.supplier_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .maybeSingle(),
  ]);

  if (medicineResult.error) {
    throw new Error(
      `Unable to validate the selected medicine: ${medicineResult.error.message}`,
    );
  }
  if (locationResult.error) {
    throw new Error(
      `Unable to validate the selected location: ${locationResult.error.message}`,
    );
  }
  if (supplierResult.error) {
    throw new Error(
      `Unable to validate the selected supplier: ${supplierResult.error.message}`,
    );
  }

  const medicine = medicineResult.data;
  if (!locationResult.data) {
    redirectWithStatus("error", "location-unavailable");
  }
  if (!supplierResult.data) {
    redirectWithStatus("error", "supplier-unavailable");
  }
  if (
    !medicine ||
    !medicine.is_active ||
    medicine.category_id !== parsed.data.category_id
  ) {
    redirectWithStatus("error", "medicine-unavailable");
  }

  const { error } = await context.supabase.rpc("add_stock", {
    p_pharmacy_id: context.pharmacy.id,
    p_location_id: parsed.data.location_id,
    p_medicine_id: parsed.data.medicine_id,
    p_supplier_id: parsed.data.supplier_id,
    p_batch_number: parsed.data.batch_number,
    p_expiry_date: parsed.data.expiry_date,
    p_purchase_price: parsed.data.purchase_price,
    p_selling_price: parsed.data.selling_price,
    p_quantity: parsed.data.quantity,
    p_reason: parsed.data.reason,
    p_idempotency_key: parsed.data.idempotency_key,
  });

  if (error) {
    if (error.message.includes("Existing batch metadata does not match")) {
      redirectWithStatus("error", "batch-conflict");
    }
    if (error.message.includes("New stock must not be expired")) {
      redirectWithStatus("error", "expired-batch");
    }
    throw new Error(`Unable to add stock: ${error.message}`);
  }

  revalidatePath("/inventory");
  revalidatePath("/medicines");
  revalidatePath("/");
  redirectWithStatus("success", "stock-added");
}
