"use server";

import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";
import { getPharmacyReports } from "@/lib/reports";

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
  });

const rangeSchema = z
  .object({ startDate: dateSchema, endDate: dateSchema })
  .refine(({ startDate, endDate }) => endDate >= startDate, {
    message: "End date must be on or after start date.",
  })
  .refine(
    ({ startDate, endDate }) =>
      (Date.parse(`${endDate}T00:00:00.000Z`) -
        Date.parse(`${startDate}T00:00:00.000Z`)) /
        86400000 <=
      365,
    { message: "Choose a reporting range of 366 days or less." },
  );

export async function loadPharmacyReportsAction(input: {
  startDate: string;
  endDate: string;
}) {
  const context = await requireAdminContext();
  const parsed = rangeSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Choose a valid reporting date range.",
    };
  }
  const data = await getPharmacyReports(
    context.supabase,
    context.pharmacy.id,
    parsed.data.startDate,
    parsed.data.endDate,
  );
  return { success: true as const, data };
}
