"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUserContext } from "@/lib/auth";

const setupSchema = z.object({
  name: z.string().trim().min(1).max(160),
  locationName: z.string().trim().min(1).max(120),
  currencyCode: z.literal("PKR"),
  timeZone: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }),
});

export async function createPharmacyAction(formData: FormData) {
  const context = await requireUserContext();
  if (context.memberships.length) redirect("/");

  const parsed = setupSchema.safeParse({
    name: formData.get("name"),
    locationName: formData.get("locationName"),
    currencyCode: formData.get("currencyCode"),
    timeZone: formData.get("timeZone"),
  });
  if (!parsed.success) redirect("/setup-pharmacy?error=invalid");

  const { data: pharmacyId, error } = await context.supabase.rpc(
    "create_pharmacy",
    {
      p_name: parsed.data.name,
      p_location_name: parsed.data.locationName,
      p_currency_code: parsed.data.currencyCode,
      p_time_zone: parsed.data.timeZone,
    },
  );
  if (error) {
    const { data: memberships, error: membershipsError } = await context.supabase
      .from("pharmacy_memberships")
      .select("pharmacy_id")
      .eq("user_id", context.user.id)
      .eq("is_active", true)
      .limit(1);
    if (membershipsError) {
      throw new Error(
        `Unable to verify pharmacy setup status: ${membershipsError.message}`,
      );
    }
    if (memberships.length) redirect("/");
    throw new Error(`Unable to create the initial pharmacy: ${error.message}`);
  }
  if (!pharmacyId) {
    throw new Error("The initial pharmacy setup returned no pharmacy identifier.");
  }

  redirect("/");
}
