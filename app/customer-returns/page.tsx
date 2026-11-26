import { AppShell } from "@/components/app-shell";
import { CustomerReturns } from "@/components/returns/customer-returns";
import { requireAuthorizedModule } from "@/lib/auth";

export default async function CustomerReturnsPage() {
  const context = await requireAuthorizedModule("/customer-returns");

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
          <span className="text-[#516158]">Customer returns</span>
        </div>
        <CustomerReturns currencyCode={context.pharmacy.currency_code} />
      </main>
    </AppShell>
  );
}
