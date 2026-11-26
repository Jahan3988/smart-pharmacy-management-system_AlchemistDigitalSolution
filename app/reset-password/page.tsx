import Link from "next/link";
import { redirect } from "next/navigation";
import { updatePasswordAction } from "@/app/actions/auth";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase/server";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const configured = hasSupabaseConfiguration();

  if (configured) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error && error.name !== "AuthSessionMissingError") {
      throw new Error(`Unable to validate the recovery session: ${error.message}`);
    }
    if (!user) redirect("/forgot-password?error=session-expired");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] px-4 py-10">
      <section className="w-full max-w-[420px] rounded-3xl border border-[#e7ece9] bg-white p-7 shadow-[0_12px_42px_rgba(27,48,37,0.08)] sm:p-9">
        <h1 className="text-[26px] font-semibold tracking-[-0.04em] text-[#1d3026]">
          Choose a new password
        </h1>
        <p className="mt-2 text-sm text-[#7b8981]">
          Use at least 8 characters for your account password.
        </p>
        {params.error && (
          <p className="mt-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">
            Passwords must match and contain at least 8 characters.
          </p>
        )}
        {!configured && (
          <p className="mt-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">
            Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local.
          </p>
        )}
        <form action={updatePasswordAction} className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#405148]">New password</span>
            <input
              autoComplete="new-password"
              className="h-11 w-full rounded-xl border border-[#dfe7e2] bg-white px-3.5 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
              minLength={8}
              name="password"
              required
              type="password"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#405148]">Confirm password</span>
            <input
              autoComplete="new-password"
              className="h-11 w-full rounded-xl border border-[#dfe7e2] bg-white px-3.5 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
              minLength={8}
              name="confirm_password"
              required
              type="password"
            />
          </label>
          <button
            className="h-11 w-full rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650] disabled:opacity-50"
            disabled={!configured}
            type="submit"
          >
            Update password
          </button>
        </form>
        <p className="mt-5 text-center text-xs">
          <Link className="font-medium text-[#07875d] hover:underline" href="/login">
            Return to sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
