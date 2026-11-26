import { redirect } from "next/navigation";
import Link from "next/link";
import { Activity, ShieldCheck } from "lucide-react";
import { signInAction } from "@/app/actions/auth";
import { createSupabaseServerClient, hasSupabaseConfiguration } from "@/lib/supabase/server";

const errors: Record<string, string> = {
  configuration: "Supabase is not configured. Add the public Supabase URL and publishable key to .env.local.",
  "invalid-form": "Enter a valid email address and password.",
  "invalid-credentials": "Email or password is incorrect.",
  "auth-callback": "That sign-in or recovery link is invalid or has expired.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string }>;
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
      throw new Error(`Unable to validate the Supabase session: ${error.message}`);
    }
    if (user) redirect("/");
  }

  const errorMessage = params.error ? errors[params.error] : undefined;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] px-4 py-10">
      <section className="w-full max-w-[420px] rounded-3xl border border-[#e7ece9] bg-white p-7 shadow-[0_12px_42px_rgba(27,48,37,0.08)] sm:p-9">
        <div className="mb-8 flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-[#07875d]">
            <Activity aria-hidden="true" className="size-5 text-white" strokeWidth={2.5} />
          </span>
          <span>
            <span className="block text-base font-semibold tracking-[-0.03em] text-[#21332a]">Pak Pharmacy</span>
            <span className="mt-0.5 block text-[10px] font-medium tracking-[0.16em] text-[#829087]">
              PHARMACY OS
            </span>
          </span>
        </div>

        <div className="mb-7">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-[#07875d]">
            <ShieldCheck className="size-4" />
            Secure pharmacy access
          </div>
          <h1 className="text-[26px] font-semibold tracking-[-0.04em] text-[#1d3026]">Welcome back</h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">Sign in with your pharmacy account.</p>
        </div>

        {errorMessage && (
          <p className="mb-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs leading-5 text-[#a6473d]" role="alert">
            {errorMessage}
          </p>
        )}
        {params.message === "signed-out" && (
          <p className="mb-5 rounded-xl border border-[#d9eee2] bg-[#f0f8f3] px-3.5 py-3 text-xs text-[#276d4c]" role="status">
            You have been signed out.
          </p>
        )}
        {!configured && !errorMessage && (
          <p className="mb-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs leading-5 text-[#a6473d]" role="alert">
            Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.local before signing in.
          </p>
        )}

        <form action={signInAction} className="space-y-4">
          <input name="next" type="hidden" value={params.next ?? "/"} />
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#405148]">Email address</span>
            <input
              autoComplete="email"
              className="h-11 w-full rounded-xl border border-[#dfe7e2] bg-white px-3.5 text-sm text-[#24352b] outline-none transition focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
              name="email"
              placeholder="you@pharmacy.com"
              required
              type="email"
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#405148]">Password</span>
            <input
              autoComplete="current-password"
              className="h-11 w-full rounded-xl border border-[#dfe7e2] bg-white px-3.5 text-sm text-[#24352b] outline-none transition focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
              name="password"
              required
              type="password"
            />
          </label>
          <button
            className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white transition hover:bg-[#067650] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!configured}
            type="submit"
          >
            Sign in
          </button>
        </form>

        <p className="mt-4 text-center text-xs">
          <Link className="font-medium text-[#07875d] hover:underline" href="/forgot-password">
            Forgot your password?
          </Link>
        </p>

        <p className="mt-6 text-center text-[11px] leading-5 text-[#8b9790]">
          Access is managed by your pharmacy administrator. Contact them if you need an account.
        </p>
      </section>
    </main>
  );
}
