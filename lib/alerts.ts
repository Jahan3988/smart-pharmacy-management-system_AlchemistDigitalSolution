import { z } from "zod";

export const alertRowsSchema = z.array(
  z.object({
    alert_type: z.enum(["expired", "expiring_soon", "low_stock"]),
    medicine_id: z.string().uuid(),
    medicine_name: z.string(),
    category_name: z.string(),
    location_id: z.string().uuid(),
    location_name: z.string(),
    batch_id: z.string().uuid().nullable(),
    batch_number: z.string().nullable(),
    remaining_quantity: z.number().int(),
    location_stock_quantity: z.number().int().nullable(),
    expiry_date: z.string().nullable(),
    days_remaining: z.number().int().nullable(),
    threshold: z.number().int().nullable(),
  }),
);

export type AlertRow = z.infer<typeof alertRowsSchema>[number];

export type AlertSettingsRow = {
  id: string;
  medicine_id: string | null;
  expiry_warning_days: number | null;
  low_stock_threshold: number | null;
  is_enabled: boolean;
};
