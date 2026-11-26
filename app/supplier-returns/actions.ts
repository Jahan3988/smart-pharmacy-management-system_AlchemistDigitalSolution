"use server";

import { z } from "zod";
import type { ReturnDocumentData } from "@/components/returns/return-document";
import { requireAdminContext } from "@/lib/auth";

const uuid = z.string().uuid();
const reasonSchema = z.enum(["expired", "near_expiry", "damaged"]);
const searchSchema = z.object({
  locationId: uuid,
  supplierId: uuid,
  reason: reasonSchema,
  search: z.string().trim().max(100),
  page: z.number().int().positive().max(10000),
});
const returnSchema = z.object({
  locationId: uuid,
  supplierId: uuid,
  reason: reasonSchema,
  idempotencyKey: uuid,
  items: z
    .array(
      z.object({
        batchId: uuid,
        quantity: z.number().int().positive().max(2147483647),
      }),
    )
    .min(1)
    .max(100),
});

export type SupplierReturnBatch = {
  id: string;
  medicine_id: string;
  medicine_name: string;
  generic_name: string | null;
  brand_name: string | null;
  strength: string | null;
  dosage_form: string | null;
  barcode: string | null;
  unit: string;
  batch_number: string;
  expiry_date: string;
  purchase_price: number;
  available_quantity: number;
};

const pageSize = 30;

function safeSearch(value: string) {
  return value
    .replace(/[,%()_*".\\]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 100);
}

function pharmacyDate(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: "year" | "month" | "day") =>
    parts.find((entry) => entry.type === type)?.value;
  const year = part("year");
  const month = part("month");
  const day = part("day");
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

export async function searchSupplierReturnBatchesAction(
  input: z.input<typeof searchSchema>,
): Promise<{ batches: SupplierReturnBatch[]; pageCount: number }> {
  const context = await requireAdminContext();
  const parsed = searchSchema.safeParse(input);
  if (!parsed.success) throw new Error("The supplier return search was invalid.");

  const [{ data: location, error: locationError }, { data: supplier, error: supplierError }] =
    await Promise.all([
      context.supabase
        .from("locations")
        .select("id")
        .eq("id", parsed.data.locationId)
        .eq("pharmacy_id", context.pharmacy.id)
        .eq("is_active", true)
        .maybeSingle(),
      context.supabase
        .from("suppliers")
        .select("id")
        .eq("id", parsed.data.supplierId)
        .eq("pharmacy_id", context.pharmacy.id)
        .eq("is_active", true)
        .maybeSingle(),
    ]);
  if (locationError) {
    throw new Error(`Unable to validate the return location: ${locationError.message}`);
  }
  if (supplierError) {
    throw new Error(`Unable to validate the return supplier: ${supplierError.message}`);
  }
  if (!location || !supplier) {
    throw new Error("Choose an active supplier and stock location.");
  }

  const today = pharmacyDate(context.pharmacy.time_zone);
  let query = context.supabase
    .from("medicine_batch_management")
    .select(
      "id, medicine_id, medicine_name, generic_name, brand_name, strength, dosage_form, barcode, unit, batch_number, expiry_date, purchase_price, available_quantity",
      { count: "exact" },
    )
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("location_id", parsed.data.locationId)
    .eq("supplier_id", parsed.data.supplierId)
    .gt("available_quantity", 0);

  if (parsed.data.reason === "expired") {
    query = query.lt("expiry_date", today);
  } else if (parsed.data.reason === "near_expiry") {
    query = query.gte("expiry_date", today).lte("expiry_date", addDays(today, 30));
  }

  const search = safeSearch(parsed.data.search);
  if (search) {
    const pattern = `%${search}%`;
    query = query.or(
      `medicine_name.ilike.${pattern},generic_name.ilike.${pattern},brand_name.ilike.${pattern},strength.ilike.${pattern},barcode.ilike.${pattern},batch_number.ilike.${pattern}`,
    );
  }

  const { data, count, error } = await query
    .order("expiry_date", { ascending: true })
    .order("medicine_name", { ascending: true })
    .range((parsed.data.page - 1) * pageSize, parsed.data.page * pageSize - 1);
  if (error) {
    throw new Error(`Unable to load supplier return batches: ${error.message}`);
  }

  return {
    batches: (data ?? []).map((batch) => ({
      ...batch,
      purchase_price: Number(batch.purchase_price),
    })),
    pageCount: Math.max(1, Math.ceil((count ?? 0) / pageSize)),
  };
}

export async function processSupplierReturnAction(
  input: z.input<typeof returnSchema>,
) {
  const context = await requireAdminContext();
  const parsed = returnSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: "invalid-return" };
  }
  const batchIds = new Set<string>();
  for (const item of parsed.data.items) {
    if (batchIds.has(item.batchId)) {
      return { success: false as const, error: "duplicate-return-line" };
    }
    batchIds.add(item.batchId);
  }

  const { data: returnId, error: returnError } = await context.supabase.rpc(
    "process_supplier_return",
    {
      p_pharmacy_id: context.pharmacy.id,
      p_location_id: parsed.data.locationId,
      p_supplier_id: parsed.data.supplierId,
      p_idempotency_key: parsed.data.idempotencyKey,
      p_items: parsed.data.items.map((item) => ({
        batch_id: item.batchId,
        quantity: item.quantity,
      })),
      p_reason: parsed.data.reason,
    },
  );
  if (returnError) {
    if (returnError.message.includes("quantity exceeds available batch stock")) {
      return { success: false as const, error: "quantity-exceeded" };
    }
    if (returnError.message.includes("Expired returns require")) {
      return { success: false as const, error: "reason-expiry-mismatch" };
    }
    if (returnError.message.includes("Near-expiry returns require")) {
      return { success: false as const, error: "reason-expiry-mismatch" };
    }
    if (returnError.message.includes("Batch supplier does not match")) {
      return { success: false as const, error: "supplier-mismatch" };
    }
    if (returnError.message.includes("Active location")) {
      return { success: false as const, error: "location-unavailable" };
    }
    if (returnError.message.includes("Active supplier")) {
      return { success: false as const, error: "supplier-unavailable" };
    }
    throw new Error(`Unable to process the supplier return: ${returnError.message}`);
  }
  if (!returnId) throw new Error("The supplier return completed without a debit note.");

  const { data: debit, error: debitError } = await context.supabase
    .from("supplier_returns")
    .select(
      "id, return_number, location_id, supplier_id, created_at, currency_code, return_total, reason",
    )
    .eq("id", returnId)
    .eq("pharmacy_id", context.pharmacy.id)
    .single();
  if (debitError) {
    throw new Error(`Unable to load the supplier debit note: ${debitError.message}`);
  }

  const [
    { data: supplier, error: supplierError },
    { data: location, error: locationError },
    { data: items, error: itemsError },
  ] = await Promise.all([
    context.supabase
      .from("suppliers")
      .select("name")
      .eq("id", debit.supplier_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .single(),
    context.supabase
      .from("locations")
      .select("name, address, phone")
      .eq("id", debit.location_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .single(),
    context.supabase
      .from("supplier_return_receipt_items")
      .select("medicine_name, batch_number, quantity, unit_cost, line_total")
      .eq("supplier_return_id", returnId)
      .eq("pharmacy_id", context.pharmacy.id),
  ]);
  if (supplierError) {
    throw new Error(`Unable to load the return supplier: ${supplierError.message}`);
  }
  if (locationError) {
    throw new Error(`Unable to load the return location: ${locationError.message}`);
  }
  if (itemsError) {
    throw new Error(`Unable to load debit note lines: ${itemsError.message}`);
  }

  const document: ReturnDocumentData = {
    pharmacyName: context.pharmacy.name,
    locationName: location.name,
    locationAddress: location.address,
    locationPhone: location.phone,
    returnNumber: debit.return_number,
    createdAt: debit.created_at,
    timeZone: context.pharmacy.time_zone,
    currencyCode: debit.currency_code,
    totalAmount: Number(debit.return_total),
    cashierName: context.displayName,
    partyLabel: "Supplier",
    partyName: supplier.name,
    reason: debit.reason,
    originalInvoice: null,
    paymentMethod: null,
    items: (items ?? []).map((item) => ({
      medicineName: item.medicine_name,
      batchNumber: item.batch_number,
      quantity: item.quantity,
      unitPrice: Number(item.unit_cost),
      discountAmount: 0,
      taxAmount: 0,
      lineTotal: Number(item.line_total),
    })),
  };

  return { success: true as const, document };
}
