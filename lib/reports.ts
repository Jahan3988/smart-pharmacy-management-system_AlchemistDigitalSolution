import { z } from "zod";
import type { UserContext } from "@/lib/auth";

export const pharmacyReportsSchema = z.object({
  currency_code: z.string().length(3),
  start_date: z.string(),
  end_date: z.string(),
  daily_sales: z.array(
    z.object({
      date: z.string(),
      sales: z.number(),
      refunds: z.number(),
      net_revenue: z.number(),
    }),
  ),
  monthly_sales: z.array(
    z.object({
      month: z.string(),
      sales: z.number(),
      refunds: z.number(),
      net_revenue: z.number(),
    }),
  ),
  profit_loss: z.object({
    sales_count: z.number(),
    sales_revenue: z.number(),
    discounts: z.number(),
    customer_refunds: z.number(),
    net_revenue: z.number(),
    tax_collected: z.number(),
    net_collections: z.number(),
    customer_return_count: z.number(),
    cost_of_goods_sold: z.number(),
    restocked_cost_reversal: z.number(),
    net_cost_of_goods_sold: z.number(),
    gross_profit: z.number(),
    operating_expenses: z.null(),
    net_profit: z.null(),
  }),
  stock_valuation: z.object({
    unexpired_quantity: z.number(),
    unexpired_value: z.number(),
    expired_quantity: z.number(),
    expired_value: z.number(),
  }),
  expiry_report: z.object({
    expired_batches: z.number(),
    expired_quantity: z.number(),
    expired_value: z.number(),
    expiring_batches: z.number(),
    expiring_quantity: z.number(),
    expiring_value: z.number(),
    batches: z.array(
      z.object({
        alert_type: z.enum(["expired", "expiring_soon"]),
        medicine_name: z.string(),
        category_name: z.string(),
        location_name: z.string(),
        batch_number: z.string(),
        remaining_quantity: z.number(),
        expiry_date: z.string(),
        days_remaining: z.number(),
        stock_value: z.number(),
      }),
    ),
  }),
  purchase_report: z.object({
    purchase_order_count: z.number(),
    ordered_value: z.number(),
    received_quantity: z.number(),
    received_value: z.number(),
    supplier_return_value: z.number(),
  }),
  supplier_returns: z.array(
    z.object({
      return_number: z.string(),
      supplier_name: z.string(),
      reason: z.string(),
      created_at: z.string(),
      return_total: z.number(),
      items: z.array(
        z.object({
          medicine_name: z.string(),
          batch_number: z.string(),
          quantity: z.number(),
          unit_cost: z.number(),
          line_total: z.number(),
        }),
      ),
    }),
  ),
  customer_returns: z.array(
    z.object({
      return_number: z.string(),
      invoice_number: z.string(),
      cashier_name: z.string(),
      created_at: z.string(),
      refund_total: z.number(),
      items: z.array(
        z.object({
          medicine_name: z.string(),
          batch_number: z.string(),
          quantity: z.number(),
          line_total: z.number(),
          restocked: z.boolean(),
        }),
      ),
    }),
  ),
  cashier_performance: z.array(
    z.object({
      cashier_id: z.string().uuid(),
      cashier_name: z.string(),
      sales_count: z.number(),
      sales_revenue: z.number(),
      collections: z.number(),
      refunds_for_sales: z.number(),
      net_sales_revenue: z.number(),
      returns_processed: z.number(),
      refunds_processed: z.number(),
    }),
  ),
});

export type PharmacyReports = z.infer<typeof pharmacyReportsSchema>;

export async function getPharmacyReports(
  supabase: UserContext["supabase"],
  pharmacyId: string,
  startDate: string,
  endDate: string,
): Promise<PharmacyReports> {
  const { data, error } = await supabase.rpc("get_pharmacy_reports", {
    p_pharmacy_id: pharmacyId,
    p_start_date: startDate,
    p_end_date: endDate,
  });
  if (error) {
    throw new Error(`Unable to load pharmacy reports: ${error.message}`);
  }
  return pharmacyReportsSchema.parse(data);
}
