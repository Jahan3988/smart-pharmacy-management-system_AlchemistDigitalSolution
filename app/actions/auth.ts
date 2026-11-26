"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase/server";
import { z } from "zod";

function safeNextPath(value: FormDataEntryValue | null) {
  if (
    typeof value === "string" &&
    value.startsWith("/") &&
    value !== "/login"
  ) {
    const base = new URL("https://local.invalid");
    const target = new URL(value, base);
    if (target.origin === base.origin) {
      return `${target.pathname}${target.search}${target.hash}`;
    }
  }
  return "/";
}

export async function signInAction(formData: FormData) {
  if (!hasSupabaseConfiguration()) {
    redirect("/login?error=configuration");
  }

  const email = formData.get("email");
  const password = formData.get("password");
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password
  ) {
    redirect("/login?error=invalid-form");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    redirect("/login?error=invalid-credentials");
  }

  redirect(safeNextPath(formData.get("next")));
}

export async function signOutAction() {
  if (!hasSupabaseConfiguration()) {
    redirect("/login?error=configuration");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(`Unable to sign out: ${error.message}`);
  }

  const cookieStore = await cookies();
  cookieStore.delete("active_pharmacy_id");
  redirect("/login?message=signed-out");
}

export async function requestPasswordResetAction(formData: FormData) {
  if (!hasSupabaseConfiguration()) {
    redirect("/forgot-password?error=configuration");
  }

  const email = formData.get("email");
  const parsedEmail =
    typeof email === "string" ? z.string().email().safeParse(email.trim()) : null;
  if (!parsedEmail?.success) {
    redirect("/forgot-password?error=invalid-form");
  }

  const requestHeaders = await headers();
  const origin = requestHeaders.get("origin");
  if (!origin) {
    throw new Error("Unable to determine the request origin for password recovery.");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsedEmail.data, {
    redirectTo: new URL(
      "/auth/callback?next=/reset-password",
      origin,
    ).toString(),
  });

  if (error) {
    throw new Error(`Unable to request a password reset: ${error.message}`);
  }

  redirect("/forgot-password?message=sent");
}

export async function updatePasswordAction(formData: FormData) {
  if (!hasSupabaseConfiguration()) {
    redirect("/login?error=configuration");
  }

  const password = formData.get("password");
  const confirmPassword = formData.get("confirm_password");
  if (
    typeof password !== "string" ||
    typeof confirmPassword !== "string" ||
    password.length < 8 ||
    password !== confirmPassword
  ) {
    redirect("/reset-password?error=invalid-password");
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError && userError.name !== "AuthSessionMissingError") {
    throw new Error(`Unable to validate the recovery session: ${userError.message}`);
  }
  if (!user) redirect("/forgot-password?error=session-expired");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    throw new Error(`Unable to update the password: ${error.message}`);
  }

  redirect("/");
}
