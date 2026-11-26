import { AppShell } from "@/components/app-shell";
import { SupplierReturns } from "@/components/returns/supplier-returns";
import { requireAdminContext } from "@/lib/auth";

export default async function SupplierReturnsPage() {
  const context = await requireAdminContext();
  const [{ data: suppliers, error: suppliersError }, { data: locations, error: locationsError }] =
    await Promise.all([
      context.supabase
        .from("suppliers")
        .select("id, name")
        .eq("pharmacy_id", context.pharmacy.id)
        .eq("is_active", true)
        .order("name"),
      context.supabase
        .from("locations")
        .select("id, name")
        .eq("pharmacy_id", context.pharmacy.id)
        .eq("is_active", true)
        .order("name"),
    ]);

  if (suppliersError) {
    throw new Error(`Unable to load return suppliers: ${suppliersError.message}`);
  }
  if (locationsError) {
    throw new Error(`Unable to load return locations: ${locationsError.message}`);
  }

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
          <span className="text-[#516158]">Supplier returns</span>
        </div>
        <SupplierReturns
          currencyCode={context.pharmacy.currency_code}
          locations={locations}
          suppliers={suppliers}
        />
      </main>
    </AppShell>
  );
}
