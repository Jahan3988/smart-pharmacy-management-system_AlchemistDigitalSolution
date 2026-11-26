import Link from "next/link";

export default function UnauthorizedPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f7f6] px-4 py-10">
      <section className="w-full max-w-[460px] rounded-3xl border border-[#e7ece9] bg-white p-8 text-center shadow-[0_12px_42px_rgba(27,48,37,0.08)]">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#fff0ef] text-lg font-semibold text-[#c7524b]">403</span>
        <h1 className="mt-5 text-2xl font-semibold tracking-[-0.04em] text-[#1d3026]">Access not permitted</h1>
        <p className="mt-2 text-sm leading-6 text-[#7b8981]">
          Your pharmacy role does not allow access to this page.
        </p>
        <Link className="mt-6 inline-flex h-10 items-center rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]" href="/">
          Return to dashboard
        </Link>
      </section>
    </main>
  );
}
