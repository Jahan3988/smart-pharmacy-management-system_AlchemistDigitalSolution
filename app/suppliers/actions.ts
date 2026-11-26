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

const supplierSchema = z.object({
  name: z.string().trim().min(1).max(180),
  company: optionalText(180),
  contact_name: optionalText(180),
  phone: optionalText(40),
  email: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || null : null),
    z.string().email().max(254).nullable(),
  ),
  address: optionalText(1000),
  notes: optionalText(2000),
});

const updateSupplierSchema = supplierSchema.extend({
  supplier_id: z.string().uuid(),
  is_active: z.boolean(),
});

function redirectWithStatus(key: "error" | "success", value: string): never {
  redirect(`/suppliers?${new URLSearchParams({ [key]: value }).toString()}`);
}

function readSupplier(formData: FormData) {
  return {
    name: formData.get("name"),
    company: formData.get("company"),
    contact_name: formData.get("contact_name"),
    phone: formData.get("phone"),
    email: formData.get("email"),
    address: formData.get("address"),
    notes: formData.get("notes"),
  };
}

export async function createSupplierAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = supplierSchema.safeParse(readSupplier(formData));
  if (!parsed.success) redirectWithStatus("error", "invalid-supplier");

  const { error } = await context.supabase.from("suppliers").insert({
    pharmacy_id: context.pharmacy.id,
    created_by: context.user.id,
    is_active: true,
    ...parsed.data,
  });

  if (error) {
    throw new Error(`Unable to create supplier: ${error.message}`);
  }

  revalidatePath("/suppliers");
  revalidatePath("/inventory");
  revalidatePath("/purchase-orders");
  redirectWithStatus("success", "created");
}

export async function updateSupplierAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = updateSupplierSchema.safeParse({
    ...readSupplier(formData),
    supplier_id: formData.get("supplier_id"),
    is_active: formData.get("is_active") === "on",
  });
  if (!parsed.success) redirectWithStatus("error", "invalid-supplier");

  const { data, error } = await context.supabase
    .from("suppliers")
    .update({
      name: parsed.data.name,
      company: parsed.data.company,
      contact_name: parsed.data.contact_name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      address: parsed.data.address,
      notes: parsed.data.notes,
      is_active: parsed.data.is_active,
    })
    .eq("id", parsed.data.supplier_id)
    .eq("pharmacy_id", context.pharmacy.id)
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to update supplier: ${error.message}`);
  }
  if (!data) redirectWithStatus("error", "supplier-not-found");

  revalidatePath("/suppliers");
  revalidatePath("/inventory");
  revalidatePath("/purchase-orders");
  redirectWithStatus("success", "updated");
}
