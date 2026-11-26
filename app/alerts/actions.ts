"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";

const uuid = z.string().uuid();
const optionalPositiveInteger = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : Number(value)),
  z.number().int().positive().max(3650).nullable(),
);
const optionalStockThreshold = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : Number(value)),
  z.number().int().positive().max(2147483647).nullable(),
);

function readFormData(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

async function saveSetting(
  context: Awaited<ReturnType<typeof requireAdminContext>>,
  match: { medicineId: string | null },
  values: {
    expiry_warning_days: number | null;
    low_stock_threshold: number | null;
    is_enabled: boolean;
  },
) {
  let query = context.supabase
    .from("alert_settings")
    .select("id")
    .eq("pharmacy_id", context.pharmacy.id)
    .is("location_id", null)
    .is("category_id", null);
  query = match.medicineId
    ? query.eq("medicine_id", match.medicineId)
    : query.is("medicine_id", null);

  const { data: existing, error: lookupError } = await query.maybeSingle();
  if (lookupError) {
    throw new Error(`Unable to load alert settings: ${lookupError.message}`);
  }

  const record = {
    ...values,
    pharmacy_id: context.pharmacy.id,
    location_id: null,
    medicine_id: match.medicineId,
    category_id: null,
    created_by: context.user.id,
  };
  const { error } = existing
    ? await context.supabase
        .from("alert_settings")
        .update(values)
        .eq("id", existing.id)
        .eq("pharmacy_id", context.pharmacy.id)
    : await context.supabase.from("alert_settings").insert(record);
  if (error) {
    throw new Error(`Unable to save alert settings: ${error.message}`);
  }
}

export async function saveGlobalAlertSettingsAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = z
    .object({
      expiry_warning_days: optionalPositiveInteger,
      low_stock_threshold: optionalStockThreshold,
    })
    .safeParse(readFormData(formData));
  if (!parsed.success) {
    return { success: false as const, error: "Enter valid positive alert thresholds." };
  }
  if (
    parsed.data.expiry_warning_days === null &&
    parsed.data.low_stock_threshold === null
  ) {
    return {
      success: false as const,
      error: "Set at least one global expiry or low-stock threshold.",
    };
  }

  await saveSetting(
    context,
    { medicineId: null },
    { ...parsed.data, is_enabled: true },
  );
  revalidatePath("/alerts");
  revalidatePath("/");
  return { success: true as const };
}

export async function saveMedicineAlertSettingsAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = z
    .object({
      medicine_id: uuid,
      expiry_warning_days: optionalPositiveInteger,
      low_stock_threshold: optionalStockThreshold,
      is_enabled: z.preprocess((value) => value === "on", z.boolean()),
    })
    .safeParse(readFormData(formData));
  if (!parsed.success) {
    return { success: false as const, error: "Enter valid medicine alert thresholds." };
  }
  if (
    parsed.data.expiry_warning_days === null &&
    parsed.data.low_stock_threshold === null
  ) {
    return {
      success: false as const,
      error: "Set at least one override threshold for this medicine.",
    };
  }

  await saveSetting(
    context,
    { medicineId: parsed.data.medicine_id },
    {
      expiry_warning_days: parsed.data.expiry_warning_days,
      low_stock_threshold: parsed.data.low_stock_threshold,
      is_enabled: parsed.data.is_enabled,
    },
  );
  revalidatePath("/alerts");
  revalidatePath("/");
  return { success: true as const };
}
