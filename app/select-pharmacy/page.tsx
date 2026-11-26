import { redirect } from "next/navigation";
import { selectPharmacyAction } from "@/app/select-pharmacy/actions";
import { requireUserContext } from "@/lib/auth";

export default async function SelectPharmacyPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await requireUserContext();
  if (!context.memberships.length) redirect("/no-access");
  if (context.memberships.length === 1) redirect("/");

  const params = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] px-4 py-10">
      <section className="w-full max-w-[480px] rounded-3xl border border-[#e7ece9] bg-white p-7 shadow-[0_12px_42px_rgba(27,48,37,0.08)] sm:p-9">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#07875d]">Workspace access</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-[#1d3026]">Choose a pharmacy</h1>
        <p className="mt-2 text-sm text-[#7b8981]">Select the pharmacy workspace you want to open.</p>

        {params.error && (
          <p className="mt-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">
            That pharmacy is not available to your account. Choose one of your assigned workspaces.
          </p>
        )}

        <form action={selectPharmacyAction} className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-[#405148]">Pharmacy</span>
            <select
              className="h-11 w-full rounded-xl border border-[#dfe7e2] bg-white px-3.5 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15"
              name="pharmacy_id"
              required
            >
              <option value="">Select a pharmacy</option>
              {context.memberships.map((membership) => (
                <option key={membership.pharmacy_id} value={membership.pharmacy_id}>
                  {membership.pharmacy.name}
                </option>
              ))}
            </select>
          </label>
          <button className="h-11 w-full rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]" type="submit">
            Continue
          </button>
        </form>
      </section>
    </main>
  );
}
