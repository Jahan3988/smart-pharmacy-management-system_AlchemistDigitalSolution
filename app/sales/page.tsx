import { AppShell } from "@/components/app-shell";
import { requireAuthorizedModule } from "@/lib/auth";
import { PointOfSale } from "@/components/sales/point-of-sale";

export default async function SalesPage() {
  const context = await requireAuthorizedModule("/sales");
  const [{ data: categories, error: categoriesError }, { data: locations, error: locationsError }] =
    await Promise.all([
      context.supabase
        .from("categories")
        .select("id, name")
        .eq("pharmacy_id", context.pharmacy.id)
        .eq("is_active", true)
        .order("name"),
      context.supabase
        .from("locations")
        .select("id, name, address, phone")
        .eq("pharmacy_id", context.pharmacy.id)
        .eq("is_active", true)
        .order("name"),
    ]);

  if (categoriesError) {
    throw new Error(`Unable to load point-of-sale categories: ${categoriesError.message}`);
  }
  if (locationsError) {
    throw new Error(`Unable to load point-of-sale locations: ${locationsError.message}`);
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
          <span className="text-[#516158]">POS / Sales</span>
        </div>
        <PointOfSale
          categories={categories}
          currencyCode={context.pharmacy.currency_code}
          locations={locations}
        />
      </main>
    </AppShell>
  );
}
