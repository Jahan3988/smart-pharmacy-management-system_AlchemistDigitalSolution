"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUserContext } from "@/lib/auth";

const ACTIVE_PHARMACY_COOKIE = "active_pharmacy_id";

export async function selectPharmacyAction(formData: FormData) {
  const pharmacyId = formData.get("pharmacy_id");
  if (typeof pharmacyId !== "string") {
    redirect("/select-pharmacy?error=invalid-selection");
  }

  const context = await requireUserContext();
  const membership = context.memberships.find(
    (entry) => entry.pharmacy_id === pharmacyId,
  );
  if (!membership) {
    redirect("/select-pharmacy?error=invalid-selection");
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_PHARMACY_COOKIE, pharmacyId, {
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  redirect("/");
}
