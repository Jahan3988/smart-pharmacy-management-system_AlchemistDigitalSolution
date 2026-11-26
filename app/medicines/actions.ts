"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";

const optionalText = (maxLength: number) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || null : null),
    z.string().max(maxLength).nullable(),
  );

const medicineSchema = z.object({
  name: z.string().trim().min(1).max(180),
  category_id: z.string().uuid(),
  generic_name: optionalText(180),
  brand_name: optionalText(180),
  strength: optionalText(100),
  dosage_form: optionalText(80),
  barcode: optionalText(120),
  unit: z.string().trim().min(1).max(40),
  minimum_stock: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() ? Number(value) : Number.NaN,
    z.number().int().min(0).max(2147483647),
  ),
});

const updateMedicineSchema = medicineSchema.extend({
  medicine_id: z.string().uuid(),
  is_active: z.boolean(),
});

function redirectWithStatus(
  key: "error" | "success",
  value: string,
): never {
  const search = new URLSearchParams({ [key]: value });
  redirect(`/medicines?${search.toString()}`);
}

async function requireActiveCategory(
  context: Awaited<ReturnType<typeof requireAdminContext>>,
  categoryId: string,
) {
  const { data, error } = await context.supabase
    .from("categories")
    .select("id")
    .eq("id", categoryId)
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to validate the medicine category: ${error.message}`);
  }
  if (!data) redirectWithStatus("error", "category-unavailable");
}

function redirectForMedicineError(error: { code?: string; message: string }) {
  if (error.code === "23505") {
    redirectWithStatus("error", "duplicate-barcode");
  }
  throw new Error(`Unable to save the medicine: ${error.message}`);
}

export async function createMedicineAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = medicineSchema.safeParse({
    name: formData.get("name"),
    category_id: formData.get("category_id"),
    generic_name: formData.get("generic_name"),
    brand_name: formData.get("brand_name"),
    strength: formData.get("strength"),
    dosage_form: formData.get("dosage_form"),
    barcode: formData.get("barcode"),
    unit: formData.get("unit"),
    minimum_stock: formData.get("minimum_stock"),
  });

  if (!parsed.success) redirectWithStatus("error", "invalid-medicine");
  await requireActiveCategory(context, parsed.data.category_id);

  const { error } = await context.supabase.from("medicines").insert({
    pharmacy_id: context.pharmacy.id,
    created_by: context.user.id,
    ...parsed.data,
  });

  if (error) redirectForMedicineError(error);

  revalidatePath("/medicines");
  revalidatePath("/inventory");
  revalidatePath("/");
  redirectWithStatus("success", "created");
}

export async function updateMedicineAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = updateMedicineSchema.safeParse({
    medicine_id: formData.get("medicine_id"),
    name: formData.get("name"),
    category_id: formData.get("category_id"),
    generic_name: formData.get("generic_name"),
    brand_name: formData.get("brand_name"),
    strength: formData.get("strength"),
    dosage_form: formData.get("dosage_form"),
    barcode: formData.get("barcode"),
    unit: formData.get("unit"),
    minimum_stock: formData.get("minimum_stock"),
    is_active: formData.get("is_active") === "on",
  });

  if (!parsed.success) redirectWithStatus("error", "invalid-medicine");
  await requireActiveCategory(context, parsed.data.category_id);

  const { data, error } = await context.supabase
    .from("medicines")
    .update({
      name: parsed.data.name,
      category_id: parsed.data.category_id,
      generic_name: parsed.data.generic_name,
      brand_name: parsed.data.brand_name,
      strength: parsed.data.strength,
      dosage_form: parsed.data.dosage_form,
      barcode: parsed.data.barcode,
      unit: parsed.data.unit,
      minimum_stock: parsed.data.minimum_stock,
      is_active: parsed.data.is_active,
    })
    .eq("id", parsed.data.medicine_id)
    .eq("pharmacy_id", context.pharmacy.id)
    .select("id")
    .maybeSingle();

  if (error) redirectForMedicineError(error);
  if (!data) redirectWithStatus("error", "medicine-not-found");

  revalidatePath("/medicines");
  revalidatePath("/inventory");
  revalidatePath("/");
  redirectWithStatus("success", "updated");
}
