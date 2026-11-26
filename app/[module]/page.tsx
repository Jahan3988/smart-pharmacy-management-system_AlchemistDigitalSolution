import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { Card, CardContent } from "@/components/ui/card";
import { PackageSearch } from "lucide-react";
import { requireAuthorizedModule } from "@/lib/auth";

const modules: Record<string, { title: string; description: string }> = {
  receipts: { title: "Customer receipts", description: "Find and review receipts for completed sales." },
  sales: { title: "POS / Sales", description: "A workspace for point-of-sale and sales activity." },
  "customer-returns": { title: "Customer returns", description: "Review and manage customer return workflows." },
  "supplier-returns": { title: "Supplier returns", description: "Review and manage supplier return workflows." },
  alerts: { title: "Alerts center", description: "Review operational alerts and follow-up items." },
  reports: { title: "Reports", description: "Explore pharmacy performance and operational reporting." },
  settings: { title: "Settings", description: "Configure workspace preferences." },
  "user-management": { title: "User management", description: "Manage access to the pharmacy workspace." },
};

export default async function ModulePage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  const content = modules[module];
  if (!content) notFound();
  const context = await requireAuthorizedModule(`/${module}`);

  return (
    <AppShell
      role={context.role}
      userName={context.displayName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <main className="mx-auto max-w-[1500px] px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6 text-xs font-medium text-[#89958e]">
          Workspace <span className="mx-2 text-[#c0c9c4]">/</span>
          <span className="text-[#516158]">{content.title}</span>
        </div>
        <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">{content.title}</h1>
        <p className="mt-1.5 text-sm text-[#7b8981]">{content.description}</p>
        <Card className="mt-6">
          <CardContent className="flex min-h-[300px] flex-col items-center justify-center px-6 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-[#e9f6ef] text-[#07875d]">
              <PackageSearch className="size-6" strokeWidth={1.7} />
            </span>
            <h2 className="mt-4 text-sm font-semibold text-[#35463c]">Module workspace prepared</h2>
            <p className="mt-2 max-w-md text-xs leading-5 text-[#849189]">
              This area is a navigation-ready placeholder. No database, authentication, or simulated records are connected.
            </p>
          </CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
