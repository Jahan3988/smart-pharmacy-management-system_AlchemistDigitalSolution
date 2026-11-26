"use server";

import { z } from "zod";
import { requireAuthorizedModule } from "@/lib/auth";

const uuid = z.string().uuid();
const searchSchema = z.object({
  search: z.string().trim().max(100),
  categoryId: z.union([uuid, z.literal("")]),
  locationId: uuid,
  page: z.number().int().positive().max(10000),
});

const saleSchema = z.object({
  locationId: uuid,
  paymentMethod: z.enum(["cash", "card", "bank_transfer", "mobile", "other"]),
  discountRate: z.number().finite().min(0).max(100),
  idempotencyKey: uuid,
  items: z
    .array(
      z.object({
        medicineId: uuid,
        quantity: z.number().int().positive().max(2147483647),
      }),
    )
    .min(1)
    .max(100),
});

export type PosBatch = {
  id: string;
  batch_number: string;
  expiry_date: string;
  selling_price: number;
  available_quantity: number;
};

export type PosProduct = {
  id: string;
  name: string;
  generic_name: string | null;
  brand_name: string | null;
  strength: string | null;
  dosage_form: string | null;
  barcode: string | null;
  unit: string;
  tax_rate: number;
  category_id: string;
  category_name: string;
  batches: PosBatch[];
};

export type PosSearchResult = {
  products: PosProduct[];
  page: number;
  pageCount: number;
};

export type SaleReceipt = {
  pharmacyName: string;
  locationName: string;
  locationAddress: string | null;
  locationPhone: string | null;
  cashierName: string;
  invoiceNumber: string;
  createdAt: string;
  timeZone: string;
  paymentMethod: string;
  currencyCode: string;
  subtotal: number;
  discountAmount: number;
  discountRate: number;
  taxAmount: number;
  totalAmount: number;
  items: {
    medicineName: string;
    batchNumber: string;
    quantity: number;
    unitPrice: number;
    discountAmount: number;
    taxAmount: number;
    lineTotal: number;
  }[];
};

const pageSize = 30;

function safeSearch(value: string) {
  return value
    .replace(/[,%()_*".\\]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 100);
}

export async function searchPosMedicinesAction(
  input: z.input<typeof searchSchema>,
): Promise<PosSearchResult> {
  const context = await requireAuthorizedModule("/sales");
  const parsed = searchSchema.safeParse(input);
  if (!parsed.success) throw new Error("The medicine search request was invalid.");

  const { data: location, error: locationError } = await context.supabase
    .from("locations")
    .select("id")
    .eq("id", parsed.data.locationId)
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("is_active", true)
    .maybeSingle();
  if (locationError) {
    throw new Error(`Unable to validate the stock location: ${locationError.message}`);
  }
  if (!location) throw new Error("Select an active stock location.");

  const search = safeSearch(parsed.data.search);
  let medicineQuery = context.supabase
    .from("medicines")
    .select(
      "id, name, generic_name, brand_name, strength, dosage_form, barcode, unit, tax_rate, category_id",
      { count: "exact" },
    )
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("is_active", true);

  if (parsed.data.categoryId) {
    medicineQuery = medicineQuery.eq("category_id", parsed.data.categoryId);
  }
  if (search) {
    const pattern = `%${search}%`;
    medicineQuery = medicineQuery.or(
      `name.ilike.${pattern},generic_name.ilike.${pattern},brand_name.ilike.${pattern},barcode.ilike.${pattern}`,
    );
  }

  const { data: medicines, count, error: medicineError } = await medicineQuery
    .order("name")
    .range((parsed.data.page - 1) * pageSize, parsed.data.page * pageSize - 1);
  if (medicineError) {
    throw new Error(`Unable to search medicines: ${medicineError.message}`);
  }

  const pageCount = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  if (!medicines?.length) {
    return { products: [], page: parsed.data.page, pageCount };
  }

  const medicineIds = medicines.map((medicine) => medicine.id);
  const { data: batches, error: batchesError } = await context.supabase
    .from("medicine_stock_lookup")
    .select(
      "id, medicine_id, batch_number, expiry_date, selling_price, available_quantity, category_name",
    )
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("location_id", parsed.data.locationId)
    .in("medicine_id", medicineIds)
    .order("expiry_date", { ascending: true })
    .order("received_at", { ascending: true })
    .order("id", { ascending: true });

  if (batchesError) {
    throw new Error(`Unable to load eligible stock: ${batchesError.message}`);
  }

  const batchesByMedicine = new Map<string, PosBatch[]>();
  const categoryNames = new Map<string, string>();
  for (const batch of batches ?? []) {
    const list = batchesByMedicine.get(batch.medicine_id) ?? [];
    categoryNames.set(batch.medicine_id, batch.category_name);
    list.push({
      id: batch.id,
      batch_number: batch.batch_number,
      expiry_date: batch.expiry_date,
      selling_price: Number(batch.selling_price),
      available_quantity: batch.available_quantity,
    });
    batchesByMedicine.set(batch.medicine_id, list);
  }
  const products = medicines.flatMap((medicine) => {
    const eligibleBatches = batchesByMedicine.get(medicine.id);
    const categoryName = categoryNames.get(medicine.id);
    if (!eligibleBatches?.length || !categoryName) return [];
    return [
      {
        ...medicine,
        tax_rate: Number(medicine.tax_rate),
        category_name: categoryName,
        batches: eligibleBatches,
      },
    ];
  });

  return { products, page: parsed.data.page, pageCount };
}

export async function completeSaleAction(input: z.input<typeof saleSchema>) {
  const context = await requireAuthorizedModule("/sales");
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: "invalid-sale" };
  }

  const { data: saleId, error: saleError } = await context.supabase.rpc(
    "post_sale",
    {
      p_pharmacy_id: context.pharmacy.id,
      p_location_id: parsed.data.locationId,
      p_customer_id: null,
      p_payment_method: parsed.data.paymentMethod,
      p_idempotency_key: parsed.data.idempotencyKey,
      p_items: parsed.data.items.map((item) => ({
        medicine_id: item.medicineId,
        quantity: item.quantity,
      })),
      p_discount_rate: parsed.data.discountRate,
    },
  );

  if (saleError) {
    if (saleError.message.includes("Insufficient unexpired stock")) {
      return { success: false as const, error: "insufficient-stock" };
    }
    if (saleError.message.includes("Active medicine")) {
      return { success: false as const, error: "medicine-unavailable" };
    }
    if (saleError.message.includes("Active location")) {
      return { success: false as const, error: "location-unavailable" };
    }
    throw new Error(`Unable to complete the sale: ${saleError.message}`);
  }
  if (!saleId) throw new Error("The sale completed without returning an invoice.");

  const { data: sale, error: receiptError } = await context.supabase
    .from("sales")
    .select(
      "invoice_number, created_at, payment_method, currency_code, subtotal, discount_amount, discount_rate, tax_amount, total_amount, location_id",
    )
    .eq("id", saleId)
    .eq("pharmacy_id", context.pharmacy.id)
    .single();
  if (receiptError) {
    throw new Error(`Unable to load the completed sale: ${receiptError.message}`);
  }

  const [
    { data: saleItems, error: itemsError },
    { data: location, error: receiptLocationError },
  ] = await Promise.all([
    context.supabase
    .from("sale_receipt_items")
    .select(
      "medicine_name, batch_number, quantity, unit_price, line_discount_amount, line_tax, line_total",
    )
    .eq("sale_id", saleId)
    .eq("pharmacy_id", context.pharmacy.id),
    context.supabase
      .from("locations")
      .select("name, address, phone")
      .eq("id", sale.location_id)
      .eq("pharmacy_id", context.pharmacy.id)
      .single(),
  ]);
  if (itemsError) {
    throw new Error(`Unable to load the sale items: ${itemsError.message}`);
  }
  if (receiptLocationError) {
    throw new Error(`Unable to load receipt location: ${receiptLocationError.message}`);
  }
  const receipt: SaleReceipt = {
    pharmacyName: context.pharmacy.name,
    locationName: location.name,
    locationAddress: location.address,
    locationPhone: location.phone,
    cashierName:
      context.displayName,
    invoiceNumber: sale.invoice_number,
    createdAt: sale.created_at,
    timeZone: context.pharmacy.time_zone,
    paymentMethod: sale.payment_method,
    currencyCode: sale.currency_code,
    subtotal: Number(sale.subtotal) + Number(sale.discount_amount),
    discountAmount: Number(sale.discount_amount),
    discountRate: Number(sale.discount_rate),
    taxAmount: Number(sale.tax_amount),
    totalAmount: Number(sale.total_amount),
    items: (saleItems ?? []).map((item) => ({
        medicineName: item.medicine_name,
        batchNumber: item.batch_number,
        quantity: item.quantity,
        unitPrice: Number(item.unit_price),
        discountAmount: Number(item.line_discount_amount),
        taxAmount: Number(item.line_tax),
        lineTotal: Number(item.line_total),
      })),
  };

  return { success: true as const, receipt };
}
