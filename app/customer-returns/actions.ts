"use server";

import { z } from "zod";
import type { ReturnDocumentData } from "@/components/returns/return-document";
import { requireAuthorizedModule } from "@/lib/auth";

const uuid = z.string().uuid();
const paymentMethod = z.enum([
  "cash",
  "card",
  "bank_transfer",
  "mobile",
  "other",
]);

export type PaymentMethod = z.infer<typeof paymentMethod>;

const searchSchema = z.object({ invoice: z.string().trim().max(100) });
const returnSchema = z.object({
  saleId: uuid,
  refundMethod: paymentMethod,
  idempotencyKey: uuid,
  reason: z.string().trim().max(500),
  items: z
    .array(
      z.object({
        saleItemId: uuid,
        quantity: z.number().int().positive().max(2147483647),
        restock: z.boolean(),
      }),
    )
    .min(1)
    .max(100),
});

export type ReturnableSaleItem = {
  saleItemId: string;
  medicineId: string;
  batchId: string;
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  soldQuantity: number;
  returnedQuantity: number;
  returnableQuantity: number;
  unitPrice: number;
  taxRate: number;
  lineDiscountAmount: number;
  lineTaxAmount: number;
  restockAllowed: boolean;
};

export type ReturnableSale = {
  id: string;
  invoiceNumber: string;
  createdAt: string;
  paymentMethod: PaymentMethod;
  currencyCode: string;
  totalAmount: number;
  items: ReturnableSaleItem[];
};

const invoiceSearchLimit = 12;

function safeInvoiceSearch(value: string) {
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

export async function searchCustomerReturnInvoicesAction(
  input: z.input<typeof searchSchema>,
): Promise<ReturnableSale[]> {
  const context = await requireAuthorizedModule("/customer-returns");
  const parsed = searchSchema.safeParse(input);
  if (!parsed.success) throw new Error("The invoice search request was invalid.");
  const invoice = safeInvoiceSearch(parsed.data.invoice);
  if (!invoice) return [];

  const { data: sales, error: salesError } = await context.supabase
    .from("sales")
    .select(
      "id, invoice_number, created_at, payment_method, currency_code, total_amount",
    )
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("status", "completed")
    .ilike("invoice_number", `%${invoice}%`)
    .order("created_at", { ascending: false })
    .limit(invoiceSearchLimit);
  if (salesError) {
    throw new Error(`Unable to search completed invoices: ${salesError.message}`);
  }
  if (!sales?.length) return [];

  const { data: items, error: itemsError } = await context.supabase
    .from("customer_return_lookup")
    .select(
      "sale_id, sale_item_id, medicine_id, batch_id, medicine_name, unit, batch_number, expiry_date, sold_quantity, quantity_returned, returnable_quantity, unit_price, tax_rate, line_discount_amount, line_tax, line_total",
    )
    .eq("pharmacy_id", context.pharmacy.id)
    .in(
      "sale_id",
      sales.map((sale) => sale.id),
    )
    .gt("returnable_quantity", 0);
  if (itemsError) {
    throw new Error(`Unable to load purchased medicines: ${itemsError.message}`);
  }

  const itemsBySale = new Map<string, ReturnableSaleItem[]>();
  const today = pharmacyDate(context.pharmacy.time_zone);
  for (const item of items ?? []) {
    const list = itemsBySale.get(item.sale_id) ?? [];
    list.push({
      saleItemId: item.sale_item_id,
      medicineId: item.medicine_id,
      batchId: item.batch_id,
      medicineName: item.medicine_name,
      batchNumber: item.batch_number,
      expiryDate: item.expiry_date,
      soldQuantity: item.sold_quantity,
      returnedQuantity: item.quantity_returned,
      returnableQuantity: item.returnable_quantity,
      unitPrice: Number(item.unit_price),
      taxRate: Number(item.tax_rate),
      lineDiscountAmount: Number(item.line_discount_amount),
      lineTaxAmount: Number(item.line_tax),
      restockAllowed: item.expiry_date >= today,
    });
    itemsBySale.set(item.sale_id, list);
  }

  return sales.flatMap((sale) => {
    const saleItems = itemsBySale.get(sale.id);
    if (!saleItems?.length) return [];
    return [
      {
        id: sale.id,
        invoiceNumber: sale.invoice_number,
        createdAt: sale.created_at,
        paymentMethod: paymentMethod.parse(sale.payment_method),
        currencyCode: sale.currency_code,
        totalAmount: Number(sale.total_amount),
        items: saleItems,
      },
    ];
  });
}

export async function processCustomerReturnAction(
  input: z.input<typeof returnSchema>,
) {
  const context = await requireAuthorizedModule("/customer-returns");
  const parsed = returnSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: "invalid-return" };
  }
  const saleItemIds = new Set<string>();
  for (const item of parsed.data.items) {
    if (saleItemIds.has(item.saleItemId)) {
      return { success: false as const, error: "duplicate-return-line" };
    }
    saleItemIds.add(item.saleItemId);
  }

  const { data: returnId, error: returnError } = await context.supabase.rpc(
    "process_customer_return",
    {
      p_pharmacy_id: context.pharmacy.id,
      p_sale_id: parsed.data.saleId,
      p_refund_method: parsed.data.refundMethod,
      p_idempotency_key: parsed.data.idempotencyKey,
      p_items: parsed.data.items.map((item) => ({
        sale_item_id: item.saleItemId,
        quantity: item.quantity,
        restock: item.restock,
      })),
      p_reason: parsed.data.reason || null,
    },
  );
  if (returnError) {
    if (returnError.message.includes("Return quantity exceeds")) {
      return { success: false as const, error: "quantity-exceeded" };
    }
    if (returnError.message.includes("Expired items cannot")) {
      return { success: false as const, error: "expired-restock" };
    }
    if (returnError.message.includes("Completed sale not found")) {
      return { success: false as const, error: "sale-unavailable" };
    }
    if (returnError.message.includes("Cashiers can only process returns")) {
      return { success: false as const, error: "sale-unavailable" };
    }
    if (returnError.message.includes("Sale item does not belong")) {
      return { success: false as const, error: "sale-item-unavailable" };
    }
    throw new Error(`Unable to process the customer return: ${returnError.message}`);
  }
  if (!returnId) throw new Error("The return completed without a credit receipt.");

  const { data: credit, error: creditError } = await context.supabase
    .from("customer_returns")
    .select(
      "id, return_number, sale_id, location_id, created_at, refund_method, currency_code, refund_total, reason",
    )
    .eq("id", returnId)
    .eq("pharmacy_id", context.pharmacy.id)
    .single();
  if (creditError) {
    throw new Error(`Unable to load the customer credit receipt: ${creditError.message}`);
  }

  const [
    { data: originalSale, error: saleError },
    { data: location, error: locationError },
    { data: returnItems, error: returnItemsError },
  ] = await Promise.all([
    context.supabase
      .from("sales")
      .select("invoice_number")
      .eq("id", credit.sale_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .single(),
    context.supabase
      .from("locations")
      .select("name, address, phone")
      .eq("id", credit.location_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .single(),
    context.supabase
      .from("customer_return_receipt_items")
      .select(
        "medicine_name, batch_number, quantity, unit_price, line_discount_amount, line_tax_amount, line_total",
      )
      .eq("customer_return_id", returnId)
      .eq("pharmacy_id", context.pharmacy.id),
  ]);
  if (saleError) throw new Error(`Unable to load the original invoice: ${saleError.message}`);
  if (locationError) {
    throw new Error(`Unable to load the return location: ${locationError.message}`);
  }
  if (returnItemsError) {
    throw new Error(`Unable to load credit receipt lines: ${returnItemsError.message}`);
  }

  const document: ReturnDocumentData = {
    pharmacyName: context.pharmacy.name,
    locationName: location.name,
    locationAddress: location.address,
    locationPhone: location.phone,
    returnNumber: credit.return_number,
    createdAt: credit.created_at,
    timeZone: context.pharmacy.time_zone,
    currencyCode: credit.currency_code,
    totalAmount: Number(credit.refund_total),
    cashierName: context.displayName,
    partyLabel: "Customer invoice",
    partyName: originalSale.invoice_number,
    reason: credit.reason,
    originalInvoice: originalSale.invoice_number,
    paymentMethod: credit.refund_method,
    items: (returnItems ?? []).map((item) => ({
      medicineName: item.medicine_name,
      batchNumber: item.batch_number,
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
      discountAmount: Number(item.line_discount_amount),
      taxAmount: Number(item.line_tax_amount),
      lineTotal: Number(item.line_total),
    })),
  };

  return { success: true as const, document };
}
