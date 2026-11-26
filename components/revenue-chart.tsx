"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCurrency } from "@/lib/format-currency";

type RevenuePoint = {
  date: string;
  revenue: number;
};

export function RevenueChart({
  data,
  currencyCode,
}: {
  data: RevenuePoint[];
  currencyCode: string;
}) {
  return (
    <div
      className="h-[260px] w-full"
      role="img"
      aria-label="Revenue over the last 30 days"
    >
      <ResponsiveContainer height="100%" width="100%">
        <AreaChart data={data} margin={{ top: 12, right: 4, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="revenueFill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#0b9668" stopOpacity={0.18} />
              <stop offset="95%" stopColor="#0b9668" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#eef2ef" strokeDasharray="4 5" vertical={false} />
          <XAxis
            axisLine={false}
            dataKey="date"
            tick={{ fill: "#87948c", fontSize: 10 }}
            tickFormatter={(value: string) => value.slice(5)}
            tickLine={false}
            tickMargin={12}
          />
          <YAxis
            axisLine={false}
            tick={{ fill: "#87948c", fontSize: 10 }}
            tickFormatter={(value: number) => formatCurrency(value, currencyCode)}
            tickLine={false}
            tickMargin={8}
          />
          <Tooltip
            contentStyle={{
              border: "1px solid #e8eeea",
              borderRadius: 12,
              boxShadow: "0 8px 24px rgba(27,48,37,.08)",
              fontSize: 12,
            }}
            formatter={(value) => [
              formatCurrency(Number(value), currencyCode),
              "Revenue",
            ]}
            labelFormatter={(value) => `Date: ${value}`}
          />
          <Area
            dataKey="revenue"
            fill="url(#revenueFill)"
            name="Revenue"
            stroke="#07875d"
            strokeWidth={2.5}
            type="monotone"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
