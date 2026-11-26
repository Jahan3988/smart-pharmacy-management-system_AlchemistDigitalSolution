import { signOutAction } from "@/app/actions/auth";

export default async function NoAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const params = await searchParams;
  const inactive = params.reason === "inactive";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] px-4 py-10">
      <section className="w-full max-w-[460px] rounded-3xl border border-[#e7ece9] bg-white p-8 text-center shadow-[0_12px_42px_rgba(27,48,37,0.08)]">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#fff4e4] text-lg font-semibold text-[#b97812]">!</span>
        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.04em] text-[#1d3026]">
          {inactive ? "Account access is disabled" : "No pharmacy assigned"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#7b8981]">
          {inactive
            ? "Your profile is inactive. Contact a pharmacy administrator to restore access."
            : "Your account is signed in, but it is not a member of an active pharmacy. Ask an administrator to invite you."}
        </p>
        <form action={signOutAction} className="mt-6">
          <button className="h-10 rounded-xl border border-[#e1e8e4] bg-white px-4 text-sm font-medium text-[#34443b] hover:bg-[#f7faf8]" type="submit">
            Sign out
          </button>
        </form>
      </section>
    </main>
  );
}
