import { AppShell } from "@/components/app-shell";
import { ReportsDashboard } from "@/components/reports/reports-dashboard";
import { requireAdminContext } from "@/lib/auth";
import { getPharmacyReports } from "@/lib/reports";

function pharmacyDate(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: "year" | "month" | "day") =>
    parts.find((part) => part.type === type)?.value;
  const year = value("year");
  const month = value("month");
  const day = value("day");
  if (!year || !month || !day) {
    throw new Error("Unable to determine the pharmacy's current date.");
  }
  return `${year}-${month}-${day}`;
}

export default async function ReportsPage() {
  const context = await requireAdminContext();
  const endDate = pharmacyDate(context.pharmacy.time_zone);
  const startDate = `${endDate.slice(0, 7)}-01`;
  const reports = await getPharmacyReports(
    context.supabase,
    context.pharmacy.id,
    startDate,
    endDate,
  );

  return (
    <AppShell
      role={context.role}
      userName={context.displayName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <main className="mx-auto max-w-375 px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6 text-xs font-medium text-[#89958e]">
          Workspace <span className="mx-2 text-[#c0c9c4]">/</span>
          <span className="text-[#516158]">Reports</span>
        </div>
        <div className="mb-6">
          <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">Reports</h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Financial and operational reporting based on recorded pharmacy transactions.
          </p>
        </div>
        <ReportsDashboard
          endDate={endDate}
          initialReports={reports}
          startDate={startDate}
        />
      </main>
    </AppShell>
  );
}
