import { z } from "zod";
import type { UserContext } from "@/lib/auth";

const dashboardSummarySchema = z.object({
  currency_code: z.string().length(3),
  daily_sales: z.number().nullable(),
  monthly_sales: z.number().nullable(),
  gross_profit: z.number().nullable(),
  stock_valuation: z.number().nullable(),
  pending_purchase_orders: z.number().nullable(),
  total_medicines: z.number(),
  expired_medicines: z.number(),
  expiring_medicines: z.number(),
  low_stock_medicines: z.number().nullable(),
  expiry_warning_days: z.number(),
  revenue_chart: z.array(
    z.object({
      date: z.string(),
      revenue: z.number(),
    }),
  ),
});

export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;

export async function getDashboardSummary(
  supabase: UserContext["supabase"],
  pharmacyId: string,
): Promise<DashboardSummary> {
  const { data, error } = await supabase.rpc(
    "get_pharmacy_dashboard_summary",
    { p_pharmacy_id: pharmacyId },
  );

  if (error) {
    throw new Error(`Unable to load dashboard metrics: ${error.message}`);
  }

  return dashboardSummarySchema.parse(data);
}
