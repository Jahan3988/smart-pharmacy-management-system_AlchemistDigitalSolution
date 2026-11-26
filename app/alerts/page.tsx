import { AlertCenter } from "@/components/alerts/alert-center";
import { AppShell } from "@/components/app-shell";
import { requireAdminContext } from "@/lib/auth";
import { alertRowsSchema } from "@/lib/alerts";

export default async function AlertsPage() {
  const context = await requireAdminContext();
  const [
    { data: settings, error: settingsError },
    { data: medicineRows, error: medicinesError },
    { data: alertData, error: alertsError },
  ] = await Promise.all([
    context.supabase
      .from("alert_settings")
      .select("id, medicine_id, expiry_warning_days, low_stock_threshold, is_enabled")
      .eq("pharmacy_id", context.pharmacy.id)
      .is("location_id", null)
      .is("category_id", null),
    context.supabase
      .from("medicines")
      .select("id, name, strength, is_active")
      .eq("pharmacy_id", context.pharmacy.id)
      .order("name")
      .limit(1000),
    context.supabase.rpc("get_pharmacy_alerts", {
      p_pharmacy_id: context.pharmacy.id,
    }),
  ]);
  if (settingsError) {
    throw new Error(`Unable to load alert settings: ${settingsError.message}`);
  }
  if (medicinesError) {
    throw new Error(`Unable to load medicines for alert settings: ${medicinesError.message}`);
  }
  if (alertsError) {
    throw new Error(`Unable to load pharmacy alerts: ${alertsError.message}`);
  }

  const medicines = medicineRows ?? [];
  const medicineById = new Map(medicines.map((medicine) => [medicine.id, medicine]));
  const global = (settings ?? []).find((setting) => setting.medicine_id === null);
  const overrides = (settings ?? [])
    .filter((setting) => setting.medicine_id !== null)
    .map((setting) => {
      const medicine = medicineById.get(setting.medicine_id!);
      return {
        id: setting.id,
        medicine_id: setting.medicine_id!,
        medicine_name: medicine
          ? `${medicine.name}${medicine.strength ? ` · ${medicine.strength}` : ""}`
          : "Inactive medicine",
        expiry_warning_days: setting.expiry_warning_days,
        low_stock_threshold: setting.low_stock_threshold,
        is_enabled: setting.is_enabled,
      };
    });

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
          <span className="text-[#516158]">Alerts center</span>
        </div>
        <div className="mb-6">
          <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">Alerts center</h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Monitor expiry and stock risks, then create purchase orders for replenishment.
          </p>
        </div>
        <AlertCenter
          alerts={alertRowsSchema.parse(alertData)}
          globalSettings={global
            ? {
                expiry_warning_days: global.expiry_warning_days,
                low_stock_threshold: global.low_stock_threshold,
              }
            : null}
          medicines={medicines
            .filter((medicine) => medicine.is_active)
            .map(({ id, name, strength }) => ({ id, name, strength }))}
          overrides={overrides}
        />
      </main>
    </AppShell>
  );
}
