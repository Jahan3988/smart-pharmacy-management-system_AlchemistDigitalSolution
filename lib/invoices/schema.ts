import { z } from "zod";

const nullableText = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() || null : null),
  z.string().max(500).nullable(),
);

const nullableNumber = z.preprocess(
  (value) => {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string") {
      const normalized = value.trim().replace(/,/g, "");
      if (/^\d+(\.\d+)?$/.test(normalized)) return Number(normalized);
    }
    return null;
  },
  z.number().finite().nullable(),
);

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
    ? value
    : null;
}

const nullableDate = z.preprocess(
  (value) => (typeof value === "string" ? validDate(value.trim()) : null),
  z.string().nullable(),
);

export const invoiceExtractionSchema = z.object({
  invoiceNumber: nullableText,
  invoiceDate: nullableDate,
  items: z
    .array(
      z.object({
        medicineName: nullableText,
        categorySuggestion: nullableText,
        genericName: nullableText,
        batchNumber: nullableText,
        expiryDate: nullableDate,
        quantity: nullableNumber,
        tradePrice: nullableNumber,
        mrp: nullableNumber,
      }),
    )
    .max(100),
});

export type InvoiceExtraction = z.infer<typeof invoiceExtractionSchema>;
