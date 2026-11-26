"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";

const categorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || null : null),
    z.string().max(500).nullable(),
  ),
});

const categoryUpdateSchema = categorySchema.extend({
  category_id: z.string().uuid(),
  is_active: z.boolean(),
});

function redirectWithStatus(
  key: "error" | "success",
  value: string,
): never {
  const search = new URLSearchParams({ [key]: value });
  redirect(`/categories?${search.toString()}`);
}

function redirectForDatabaseError(error: { code?: string; message: string }) {
  if (error.code === "23505") {
    redirectWithStatus("error", "duplicate-name");
  }
  throw new Error(`Unable to save the category: ${error.message}`);
}

export async function createCategoryAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = categorySchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    redirectWithStatus("error", "invalid-category");
  }

  const { error } = await context.supabase.from("categories").insert({
    pharmacy_id: context.pharmacy.id,
    name: parsed.data.name,
    description: parsed.data.description,
    created_by: context.user.id,
  });

  if (error) redirectForDatabaseError(error);

  revalidatePath("/categories");
  redirectWithStatus("success", "created");
}

export async function updateCategoryAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = categoryUpdateSchema.safeParse({
    category_id: formData.get("category_id"),
    name: formData.get("name"),
    description: formData.get("description"),
    is_active: formData.get("is_active") === "on",
  });

  if (!parsed.success) {
    redirectWithStatus("error", "invalid-category");
  }

  const { data, error } = await context.supabase
    .from("categories")
    .update({
      name: parsed.data.name,
      description: parsed.data.description,
      is_active: parsed.data.is_active,
    })
    .eq("id", parsed.data.category_id)
    .eq("pharmacy_id", context.pharmacy.id)
    .select("id")
    .maybeSingle();

  if (error) redirectForDatabaseError(error);
  if (!data) redirectWithStatus("error", "category-not-found");

  revalidatePath("/categories");
  redirectWithStatus("success", "updated");
}
