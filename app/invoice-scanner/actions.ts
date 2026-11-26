"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";
import { normalizeMedicineName } from "@/lib/invoices/reconciliation";
import type { InvoiceReconciliation } from "@/lib/invoices/reconciliation";

const uuidSchema = z.string().uuid();
const priceText = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/)
  .transform(Number)
  .pipe(z.number().finite().min(0).max(9999999999.99));

const invoiceItemSchema = z.object({
  medicineId: uuidSchema,
  medicineName: z.string().trim().min(1).max(180),
  genericName: z.string().trim().max(180),
  categorySuggestion: z.string().trim().max(100),
  batchNumber: z.string().trim().min(1).max(100),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  quantity: z.number().int().positive().max(2147483647),
  tradePrice: priceText,
  mrp: priceText,
});

const confirmationSchema = z.object({
  scanId: uuidSchema,
  supplierId: uuidSchema,
  locationId: uuidSchema,
  invoiceNumber: z.string().trim().min(1).max(100),
  invoiceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  items: z.array(invoiceItemSchema).min(1).max(100),
});

const reconcileInputSchema = z.object({
  supplierId: uuidSchema,
  locationId: uuidSchema,
  items: z.array(
    z.object({
      medicineId: z.string().uuid().nullable(),
      medicineName: z.string().max(180),
      genericName: z.string().max(180),
      quantity: z.number().int().nonnegative().max(2147483647),
    }),
  ).min(1).max(100),
});

const allocationSchema = z.object({
  purchaseOrderItemId: uuidSchema,
  quantity: z.number().int().positive().max(2147483647),
});

const reconciliationSchema = z.object({
  supplierId: uuidSchema,
  locationId: uuidSchema,
  approveUnmatched: z.boolean(),
  approveExcess: z.boolean(),
  items: z.array(
    z.object({
      allocations: z.array(allocationSchema),
      unmatchedQuantity: z.number().int().nonnegative().max(2147483647),
      excessQuantity: z.number().int().nonnegative().max(2147483647),
    }),
  ).min(1).max(100),
});

function redirectWithStatus(key: "error" | "success", value: string): never {
  redirect(`/invoice-scanner?${new URLSearchParams({ [key]: value }).toString()}`);
}

function readJson(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || value.length > 1048576) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

export async function reconcileSupplierInvoiceAction(input: unknown) {
  const context = await requireAdminContext();
  const parsed = reconcileInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error("The invoice reconciliation request is invalid.");
  }

  const { data: orders, error: ordersError } = await context.supabase
    .from("purchase_orders")
    .select("id, order_number, status, location_id, created_at")
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("supplier_id", parsed.data.supplierId)
    .eq("location_id", parsed.data.locationId)
    .in("status", ["submitted", "partially_received"])
    .order("created_at", { ascending: true })
    .limit(1000);
  if (ordersError) {
    throw new Error(`Unable to load active purchase orders: ${ordersError.message}`);
  }
  if ((orders ?? []).length === 1000) {
    throw new Error("Too many active purchase orders to reconcile at once.");
  }

  const orderIds = (orders ?? []).map((order) => order.id);
  const { data: orderItems, error: itemsError } = orderIds.length
    ? await context.supabase
        .from("purchase_order_items")
        .select("id, purchase_order_id, medicine_id, ordered_quantity, received_quantity")
        .eq("pharmacy_id", context.pharmacy.id)
        .in("purchase_order_id", orderIds)
        .order("purchase_order_id")
    : { data: [], error: null };
  if (itemsError) {
    throw new Error(`Unable to load purchase order lines: ${itemsError.message}`);
  }
  if ((orderItems ?? []).length === 1000) {
    throw new Error("Too many active purchase order lines to reconcile at once.");
  }

  const medicineIds = [...new Set((orderItems ?? []).map((item) => item.medicine_id))];
  const { data: medicines, error: medicinesError } = medicineIds.length
    ? await context.supabase
        .from("medicines")
        .select("id, name, generic_name")
        .eq("pharmacy_id", context.pharmacy.id)
        .in("id", medicineIds)
    : { data: [], error: null };
  if (medicinesError) {
    throw new Error(`Unable to load purchase order medicine names: ${medicinesError.message}`);
  }

  const medicineById = new Map((medicines ?? []).map((medicine) => [medicine.id, medicine]));
  const orderById = new Map((orders ?? []).map((order) => [order.id, order]));
  const remainingByItemId = new Map<string, number>();
  const openLines = (orderItems ?? []).flatMap((item) => {
    const remaining = item.ordered_quantity - item.received_quantity;
    const order = orderById.get(item.purchase_order_id);
    const medicine = medicineById.get(item.medicine_id);
    if (remaining <= 0 || !order || !medicine) return [];
    remainingByItemId.set(item.id, remaining);
    return [{
      itemId: item.id,
      orderId: order.id,
      orderNumber: order.order_number,
      orderStatus: order.status as "submitted" | "partially_received",
      createdAt: order.created_at,
      medicineId: medicine.id,
      medicineName: medicine.name,
      genericName: medicine.generic_name,
      orderedQuantity: item.ordered_quantity,
      previouslyReceivedQuantity: item.received_quantity,
      remainingQuantity: remaining,
    }];
  });

  const reconciledItems: InvoiceReconciliation["items"] = parsed.data.items.map((item) => {
    const quantity = item.quantity;
    if (quantity === 0) {
      return {
        resolvedMedicineId: item.medicineId,
        matchType: "no-quantity",
        allocations: [],
        candidates: [],
        availableQuantity: 0,
        allocatedQuantity: 0,
        unmatchedQuantity: 0,
        excessQuantity: 0,
        status: "no-quantity",
      };
    }

    const idMatches = openLines.filter(
      (line) => line.medicineId === item.medicineId,
    );
    const normalizedNames = new Set(
      [item.medicineName, item.genericName]
        .map(normalizeMedicineName)
        .filter(Boolean),
    );
    const nameMatches = openLines.filter((line) => {
      const lineNames = [line.medicineName, line.genericName]
        .map((value) => normalizeMedicineName(value ?? ""))
        .filter(Boolean);
      return lineNames.some((name) => normalizedNames.has(name));
    });
    const exactMatches = idMatches.length > 0;
    const matches = exactMatches ? idMatches : nameMatches;
    const medicineOptions = [...new Map(
      matches.map((line) => [line.medicineId, {
        medicineId: line.medicineId,
        medicineName: line.medicineName,
      }]),
    ).values()];

    if (!matches.length) {
      return {
        resolvedMedicineId: item.medicineId,
        matchType: "unmatched",
        allocations: [],
        candidates: [],
        availableQuantity: 0,
        allocatedQuantity: 0,
        unmatchedQuantity: quantity,
        excessQuantity: 0,
        status: "unmatched",
      };
    }

    if (!exactMatches && medicineOptions.length > 1) {
      return {
        resolvedMedicineId: null,
        matchType: "ambiguous",
        allocations: [],
        candidates: medicineOptions.flatMap((option) => {
          const line = matches.find((candidate) => candidate.medicineId === option.medicineId);
          return line
            ? [{
                medicineId: option.medicineId,
                medicineName: option.medicineName,
                orderNumber: line.orderNumber,
                purchaseOrderItemId: line.itemId,
              }]
            : [];
        }),
        availableQuantity: 0,
        allocatedQuantity: 0,
        unmatchedQuantity: quantity,
        excessQuantity: 0,
        status: "ambiguous",
      };
    }

    const resolvedMedicineId = exactMatches
      ? item.medicineId
      : medicineOptions[0].medicineId;
    const resolvedMatches = matches
      .filter((line) => line.medicineId === resolvedMedicineId)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
    const availableQuantity = resolvedMatches.reduce(
      (sum, line) => sum + (remainingByItemId.get(line.itemId) ?? 0),
      0,
    );
    let remainingToAllocate = quantity;
    let allocatedQuantity = 0;
    const allocations: InvoiceReconciliation["items"][number]["allocations"] = [];

    for (const line of resolvedMatches) {
      const remaining = remainingByItemId.get(line.itemId) ?? 0;
      if (!remaining || !remainingToAllocate) continue;
      const allocated = Math.min(remaining, remainingToAllocate);
      allocations.push({
        purchaseOrderId: line.orderId,
        orderNumber: line.orderNumber,
        orderStatus: line.orderStatus,
        purchaseOrderItemId: line.itemId,
        medicineId: line.medicineId,
        medicineName: line.medicineName,
        orderedQuantity: line.orderedQuantity,
        previouslyReceivedQuantity: line.orderedQuantity - remaining,
        remainingQuantity: remaining,
        allocatedQuantity: allocated,
        matchType: exactMatches ? "id" : "name",
      });
      remainingByItemId.set(line.itemId, remaining - allocated);
      remainingToAllocate -= allocated;
      allocatedQuantity += allocated;
    }

    const excessQuantity = Math.max(0, quantity - availableQuantity);
    const unmatchedQuantity = quantity - allocatedQuantity - excessQuantity;
    const completesAllocatedOrders = allocations.every(
      (allocation) => allocation.allocatedQuantity === allocation.remainingQuantity,
    );
    return {
      resolvedMedicineId,
      matchType: exactMatches ? "id" : "name",
      allocations,
      candidates: [],
      availableQuantity,
      allocatedQuantity,
      unmatchedQuantity,
      excessQuantity,
      status:
        excessQuantity > 0
          ? "excess"
          : completesAllocatedOrders
            ? "full"
            : "partial",
    };
  });

  if (
    reconciledItems.reduce((sum, item) => sum + item.allocations.length, 0) > 1000
  ) {
    throw new Error("This invoice spans too many purchase order lines to reconcile at once.");
  }

  const reconciliationSize = new TextEncoder().encode(JSON.stringify({
    supplierId: parsed.data.supplierId,
    locationId: parsed.data.locationId,
    items: reconciledItems.map((item) => ({
      allocations: item.allocations.map((allocation) => ({
        purchaseOrderItemId: allocation.purchaseOrderItemId,
        quantity: allocation.allocatedQuantity,
      })),
      unmatchedQuantity: item.unmatchedQuantity,
      excessQuantity: item.excessQuantity,
    })),
  })).length;
  if (reconciliationSize > 900000) {
    throw new Error("This invoice reconciliation is too large to confirm safely.");
  }

  return {
    supplierId: parsed.data.supplierId,
    locationId: parsed.data.locationId,
    items: reconciledItems,
  } satisfies InvoiceReconciliation;
}

export async function confirmInvoiceAction(formData: FormData) {
  const context = await requireAdminContext();
  const parsed = confirmationSchema.safeParse({
    scanId: formData.get("scan_id"),
    supplierId: formData.get("supplier_id"),
    locationId: formData.get("location_id"),
    invoiceNumber: formData.get("invoice_number"),
    invoiceDate: formData.get("invoice_date"),
    items: readJson(formData.get("items")),
  });
  if (!parsed.success) redirectWithStatus("error", "invalid-invoice");
  const reconciliation = reconciliationSchema.safeParse(
    readJson(formData.get("reconciliation")),
  );
  if (!reconciliation.success) redirectWithStatus("error", "reconcile-first");
  if (
    reconciliation.data.supplierId !== parsed.data.supplierId ||
    reconciliation.data.locationId !== parsed.data.locationId ||
    reconciliation.data.items.length !== parsed.data.items.length
  ) {
    redirectWithStatus("error", "reconcile-stale");
  }

  const batches = new Set<string>();
  for (const [index, item] of parsed.data.items.entries()) {
    if (item.mrp < item.tradePrice) {
      redirectWithStatus("error", "invalid-price");
    }
    const key = `${item.medicineId}:${item.batchNumber.trim().toLowerCase()}`;
    if (batches.has(key)) {
      redirectWithStatus("error", "duplicate-batch");
    }
    batches.add(key);

    const reconciliationItem = reconciliation.data.items[index];
    const allocatedQuantity = reconciliationItem.allocations.reduce(
      (sum, allocation) => sum + allocation.quantity,
      0,
    );
    if (
      allocatedQuantity +
        reconciliationItem.unmatchedQuantity +
        reconciliationItem.excessQuantity !==
      item.quantity
    ) {
      redirectWithStatus("error", "reconcile-stale");
    }
    if (
      reconciliationItem.unmatchedQuantity > 0 &&
      !reconciliation.data.approveUnmatched
    ) {
      redirectWithStatus("error", "approve-unmatched");
    }
    if (
      reconciliationItem.excessQuantity > 0 &&
      !reconciliation.data.approveExcess
    ) {
      redirectWithStatus("error", "approve-excess");
    }
  }

  const items = parsed.data.items.map((item) => ({
    medicine_id: item.medicineId,
    medicine_name: item.medicineName,
    generic_name: item.genericName || null,
    category_suggestion: item.categorySuggestion || null,
    batch_number: item.batchNumber,
    expiry_date: item.expiryDate,
    quantity: item.quantity,
    trade_price: item.tradePrice,
    mrp: item.mrp,
  }));
  const { data: invoiceId, error } = await context.supabase.rpc(
    "confirm_reconciled_supplier_invoice",
    {
      p_pharmacy_id: context.pharmacy.id,
      p_scan_id: parsed.data.scanId,
      p_supplier_id: parsed.data.supplierId,
      p_location_id: parsed.data.locationId,
      p_invoice_number: parsed.data.invoiceNumber,
      p_invoice_date: parsed.data.invoiceDate,
      p_currency_code: context.pharmacy.currency_code,
      p_items: items,
      p_reconciliation: {
        supplier_id: reconciliation.data.supplierId,
        location_id: reconciliation.data.locationId,
        approve_unmatched: reconciliation.data.approveUnmatched,
        approve_excess: reconciliation.data.approveExcess,
        items: reconciliation.data.items.map((item) => ({
          allocations: item.allocations.map((allocation) => ({
            purchase_order_item_id: allocation.purchaseOrderItemId,
            quantity: allocation.quantity,
          })),
          unmatched_quantity: item.unmatchedQuantity,
          excess_quantity: item.excessQuantity,
        })),
      },
    },
  );

  if (error) {
    if (error.message.includes("unmatched invoice quantity requires")) {
      redirectWithStatus("error", "approve-unmatched");
    }
    if (error.message.includes("excess quantity requires")) {
      redirectWithStatus("error", "approve-excess");
    }
    if (error.message.includes("Reconciliation is stale")) {
      redirectWithStatus("error", "reconcile-stale");
    }
    if (error.message.includes("already confirmed without reconciliation")) {
      redirectWithStatus("error", "already-confirmed");
    }
    if (
      error.message.includes("Duplicate batch") ||
      error.message.includes("Duplicate medicine batches")
    ) {
      redirectWithStatus("error", "duplicate-batch");
    }
    if (error.message.includes("unexpired date")) {
      redirectWithStatus("error", "invalid-expiry");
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
    if (error.code === "23505") {
      redirectWithStatus("error", "duplicate-invoice");
    }
    throw new Error(`Unable to confirm supplier invoice: ${error.message}`);
  }
  if (!invoiceId) {
    throw new Error("Invoice confirmation returned no saved invoice.");
  }

  revalidatePath("/invoice-scanner");
  revalidatePath("/purchase-orders");
  revalidatePath("/inventory");
  revalidatePath("/medicines");
  revalidatePath("/");
  redirectWithStatus("success", "confirmed");
}
