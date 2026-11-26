"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";

const uuidSchema = z.string().uuid();

const createLineSchema = z.object({
  medicine_id: uuidSchema,
  ordered_quantity: z.number().int().positive().max(2147483647),
  unit_cost: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/)
    .transform(Number)
    .pipe(z.number().finite().min(0).max(9999999999.99)),
});

const createSchema = z.object({
  supplier_id: uuidSchema,
  location_id: uuidSchema,
  expected_delivery_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  notes: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || null : null),
    z.string().max(2000).nullable(),
  ),
  intent: z.enum(["draft", "submit"]),
  items: z.array(createLineSchema).min(1).max(100),
});

const receiptLineSchema = z.object({
  purchase_order_item_id: uuidSchema,
  batch_number: z.string().trim().min(1).max(100),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  selling_price: z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/)
    .transform(Number)
    .pipe(z.number().finite().min(0).max(9999999999.99)),
  quantity: z.number().int().positive().max(2147483647),
});

function redirectWithStatus(
  key: "error" | "success",
  value: string,
): never {
  redirect(`/purchase-orders?${new URLSearchParams({ [key]: value }).toString()}`);
}

function readJson(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || value.length > 50000) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

export async function createPurchaseOrderAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = createSchema.safeParse({
    supplier_id: formData.get("supplier_id"),
    location_id: formData.get("location_id"),
    expected_delivery_date: formData.get("expected_delivery_date"),
    notes: formData.get("notes"),
    intent: formData.get("intent"),
    items: readJson(formData.get("items")),
  });
  if (!parsed.success) redirectWithStatus("error", "invalid-order");

  const seenMedicines = new Set<string>();
  for (const item of parsed.data.items) {
    if (seenMedicines.has(item.medicine_id)) {
      redirectWithStatus("error", "duplicate-medicine");
    }
    seenMedicines.add(item.medicine_id);
  }

  const { error } = await context.supabase.rpc(
    "create_purchase_order",
    {
      p_pharmacy_id: context.pharmacy.id,
      p_location_id: parsed.data.location_id,
      p_supplier_id: parsed.data.supplier_id,
      p_expected_delivery_date: parsed.data.expected_delivery_date,
      p_notes: parsed.data.notes,
      p_items: parsed.data.items,
      p_submit: parsed.data.intent === "submit",
    },
  );

  if (error) {
    if (error.message.includes("Expected delivery date")) {
      redirectWithStatus("error", "invalid-delivery-date");
    }
    if (error.message.includes("Active supplier")) {
      redirectWithStatus("error", "supplier-unavailable");
    }
    if (error.message.includes("Active location")) {
      redirectWithStatus("error", "location-unavailable");
    }
    if (error.message.includes("active medicine")) {
      redirectWithStatus("error", "medicine-unavailable");
    }
    throw new Error(`Unable to create the purchase order: ${error.message}`);
  }

  revalidatePath("/purchase-orders");
  revalidatePath("/suppliers");
  redirectWithStatus("success", parsed.data.intent === "draft" ? "draft-saved" : "submitted");
}

export async function submitPurchaseOrderAction(formData: FormData) {
  const context = await requireAdminContext();
  const orderId = uuidSchema.safeParse(formData.get("purchase_order_id"));
  if (!orderId.success) redirectWithStatus("error", "invalid-order");

  const { data, error } = await context.supabase
    .from("purchase_orders")
    .update({ status: "submitted" })
    .eq("id", orderId.data)
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("status", "draft")
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to submit the purchase order: ${error.message}`);
  }
  if (!data) redirectWithStatus("error", "order-not-draft");

  revalidatePath("/purchase-orders");
  redirectWithStatus("success", "submitted");
}

export async function cancelPurchaseOrderAction(formData: FormData) {
  const context = await requireAdminContext();
  const orderId = uuidSchema.safeParse(formData.get("purchase_order_id"));
  if (!orderId.success) redirectWithStatus("error", "invalid-order");

  const { data, error } = await context.supabase
    .from("purchase_orders")
    .update({ status: "cancelled" })
    .eq("id", orderId.data)
    .eq("pharmacy_id", context.pharmacy.id)
    .in("status", ["draft", "submitted"])
    .select("id")
    .maybeSingle();

  if (error) {
    throw new Error(`Unable to cancel the purchase order: ${error.message}`);
  }
  if (!data) redirectWithStatus("error", "order-not-cancellable");

  revalidatePath("/purchase-orders");
  redirectWithStatus("success", "cancelled");
}

export async function receivePurchaseOrderAction(formData: FormData) {
  const context = await requireAdminContext();
  const orderId = uuidSchema.safeParse(formData.get("purchase_order_id"));
  const idempotencyKey = uuidSchema.safeParse(formData.get("idempotency_key"));
  const itemIds = formData.getAll("purchase_order_item_id");
  if (!orderId.success || !idempotencyKey.success || !itemIds.length) {
    redirectWithStatus("error", "invalid-receipt");
  }

  const items = [];
  for (const itemIdValue of itemIds) {
    if (typeof itemIdValue !== "string") {
      redirectWithStatus("error", "invalid-receipt");
    }
    const itemId = uuidSchema.safeParse(itemIdValue);
    if (!itemId.success) redirectWithStatus("error", "invalid-receipt");

    const quantityText = formData.get(`quantity_${itemId.data}`);
    const quantity =
      typeof quantityText === "string" && quantityText.trim()
        ? Number(quantityText)
        : 0;
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 2147483647) {
      redirectWithStatus("error", "invalid-receipt");
    }
    if (quantity === 0) continue;

    const line = receiptLineSchema.safeParse({
      purchase_order_item_id: itemId.data,
      batch_number: formData.get(`batch_number_${itemId.data}`),
      expiry_date: formData.get(`expiry_date_${itemId.data}`),
      selling_price: formData.get(`selling_price_${itemId.data}`),
      quantity,
    });
    if (!line.success) redirectWithStatus("error", "invalid-receipt");
    items.push(line.data);
  }

  if (!items.length) redirectWithStatus("error", "empty-receipt");

  const { error } = await context.supabase.rpc("receive_purchase_order", {
    p_pharmacy_id: context.pharmacy.id,
    p_purchase_order_id: orderId.data,
    p_idempotency_key: idempotencyKey.data,
    p_items: items,
  });

  if (error) {
    if (error.message.includes("exceeds the outstanding")) {
      redirectWithStatus("error", "over-receipt");
    }
    if (error.message.includes("unexpired batch")) {
      redirectWithStatus("error", "expired-batch");
    }
    if (error.message.includes("Existing batch metadata")) {
      redirectWithStatus("error", "batch-conflict");
    }
    if (error.message.includes("Only submitted")) {
      redirectWithStatus("error", "order-not-receivable");
    }
    throw new Error(`Unable to record the purchase order receipt: ${error.message}`);
  }

  revalidatePath("/purchase-orders");
  revalidatePath("/inventory");
  revalidatePath("/");
  redirectWithStatus("success", "received-items");
}
