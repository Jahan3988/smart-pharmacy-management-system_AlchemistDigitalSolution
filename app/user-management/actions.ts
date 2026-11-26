"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminContext } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AppRole } from "@/lib/authorization.mjs";
import { z } from "zod";

function isAppRole(value: string): value is AppRole {
  return value === "admin" || value === "cashier";
}

function redirectWithStatus(key: "error" | "success", value: string): never {
  const search = new URLSearchParams({ [key]: value });
  redirect(`/user-management?${search.toString()}`);
}

export async function inviteMemberAction(formData: FormData) {
  const context = await requireAdminContext();
  const emailValue = formData.get("email");
  const fullNameValue = formData.get("full_name");
  const roleValue = formData.get("role");

  if (
    typeof emailValue !== "string" ||
    typeof fullNameValue !== "string" ||
    typeof roleValue !== "string"
  ) {
    redirectWithStatus("error", "invalid-invite");
  }
  const email = emailValue.trim();
  const fullName = fullNameValue.trim();
  if (
    !z.string().email().safeParse(email).success ||
    !z.string().min(1).max(180).safeParse(fullName).success ||
    !isAppRole(roleValue)
  ) {
    redirectWithStatus("error", "invalid-invite");
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    redirectWithStatus("error", "invite-configuration");
  }

  const adminClient = createSupabaseAdminClient();
  const { data, error } = await adminClient.auth.admin.inviteUserByEmail(
    email,
    { data: { full_name: fullName } },
  );
  if (error || !data.user) {
    redirectWithStatus("error", "invite-failed");
  }

  const { error: membershipError } = await context.supabase.rpc(
    "set_pharmacy_membership",
    {
      p_pharmacy_id: context.pharmacy.id,
      p_user_id: data.user.id,
      p_role: roleValue,
      p_is_active: true,
    },
  );

  if (membershipError) {
    redirectWithStatus("error", "invite-membership-failed");
  }

  revalidatePath("/user-management");
  redirectWithStatus("success", "invited");
}

export async function updateMemberNameAction(formData: FormData) {
  const context = await requireAdminContext();
  const userId = formData.get("user_id");
  const fullNameValue = formData.get("full_name");

  if (
    typeof userId !== "string" ||
    !userId ||
    typeof fullNameValue !== "string"
  ) {
    redirectWithStatus("error", "invalid-profile");
  }

  const fullName = fullNameValue.trim();
  if (!z.string().min(1).max(180).safeParse(fullName).success) {
    redirectWithStatus("error", "invalid-profile");
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    redirectWithStatus("error", "profile-configuration");
  }

  const { data: membership, error: membershipError } = await context.supabase
    .from("pharmacy_memberships")
    .select("user_id")
    .eq("pharmacy_id", context.pharmacy.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (membershipError) {
    throw new Error(`Unable to verify pharmacy membership: ${membershipError.message}`);
  }
  if (!membership) {
    redirectWithStatus("error", "invalid-membership");
  }

  const adminClient = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .update({ full_name: fullName })
    .eq("id", userId)
    .select("id")
    .maybeSingle();

  if (profileError) {
    throw new Error(`Unable to update member profile: ${profileError.message}`);
  }
  if (!profile) {
    redirectWithStatus("error", "profile-not-found");
  }

  revalidatePath("/user-management");
  revalidatePath("/");
  redirectWithStatus("success", "profile-updated");
}

export async function updateMemberAction(formData: FormData) {
  const context = await requireAdminContext();
  const userId = formData.get("user_id");
  const roleValue = formData.get("role");
  const isActive = formData.get("is_active") === "on";

  if (
    typeof userId !== "string" ||
    !userId ||
    typeof roleValue !== "string" ||
    !isAppRole(roleValue)
  ) {
    redirectWithStatus("error", "invalid-membership");
  }

  const { error } = await context.supabase.rpc("set_pharmacy_membership", {
    p_pharmacy_id: context.pharmacy.id,
    p_user_id: userId,
    p_role: roleValue,
    p_is_active: isActive,
  });

  if (error) {
    redirectWithStatus(
      "error",
      error.message.includes("at least one active administrator")
        ? "last-admin"
        : "membership-update-failed",
    );
  }

  revalidatePath("/user-management");
  redirectWithStatus("success", "updated");
}
