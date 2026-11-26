import { redirect } from "next/navigation";
import { createPharmacyAction } from "@/app/setup-pharmacy/actions";
import { requireUserContext } from "@/lib/auth";

export default async function SetupPharmacyPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await requireUserContext();
  if (context.memberships.length) redirect("/");
  const params = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] px-4 py-10">
      <section className="w-full max-w-[520px] rounded-3xl border border-[#e7ece9] bg-white p-8 shadow-[0_12px_42px_rgba(27,48,37,0.08)]">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#07875d]">
          Initial setup
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-[-0.04em] text-[#1d3026]">
          Set up your pharmacy
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#7b8981]">
          This creates your pharmacy and assigns your authenticated account as
          its first Admin. Public account registration is disabled.
        </p>
        {params.error === "invalid" && (
          <p className="mt-4 rounded-xl bg-[#fff4f2] px-3 py-2 text-sm text-[#a3433c]">
            Check the pharmacy details and try again.
          </p>
        )}
        <form action={createPharmacyAction} className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-[#34443b]">
            Pharmacy name
            <input
              autoComplete="organization"
              className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe7e2] px-3 text-sm"
              maxLength={160}
              minLength={1}
              name="name"
              required
            />
          </label>
          <label className="block text-sm font-medium text-[#34443b]">
            Main location
            <input
              className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe7e2] px-3 text-sm"
              defaultValue="Main location"
              maxLength={120}
              minLength={1}
              name="locationName"
              required
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="text-sm font-medium text-[#34443b]">
              Currency
              <p className="mt-1.5 flex h-11 items-center rounded-xl border border-[#dfe7e2] bg-[#f7faf8] px-3 text-sm">
                Pakistani Rupee (PKR)
              </p>
              <input name="currencyCode" type="hidden" value="PKR" />
            </div>
            <label className="block text-sm font-medium text-[#34443b]">
              IANA time zone
              <input
                className="mt-1.5 h-11 w-full rounded-xl border border-[#dfe7e2] px-3 text-sm"
                defaultValue="Asia/Karachi"
                maxLength={100}
                name="timeZone"
                placeholder="Asia/Karachi"
                required
              />
            </label>
          </div>
          <button
            className="h-11 w-full rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]"
            type="submit"
          >
            Create pharmacy and continue
          </button>
        </form>
      </section>
    </main>
  );
}
