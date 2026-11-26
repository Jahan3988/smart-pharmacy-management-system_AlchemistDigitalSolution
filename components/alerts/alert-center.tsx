"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  saveGlobalAlertSettingsAction,
  saveMedicineAlertSettingsAction,
} from "@/app/alerts/actions";
import type { AlertRow } from "@/lib/alerts";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type MedicineOption = { id: string; name: string; strength: string | null };
type Override = {
  id: string;
  medicine_id: string;
  medicine_name: string;
  expiry_warning_days: number | null;
  low_stock_threshold: number | null;
  is_enabled: boolean;
};
type GlobalSettings = {
  expiry_warning_days: number | null;
  low_stock_threshold: number | null;
} | null;

const fieldClass =
  "h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

const groups = [
  { key: "expired", title: "Expired", tone: "red" as const },
  { key: "expiring_soon", title: "Expiring soon", tone: "amber" as const },
  { key: "low_stock", title: "Low stock", tone: "gray" as const },
] as const;

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value.slice(0, 10)}T00:00:00.000Z`));
}

function daysLabel(value: number | null) {
  if (value === null) return "—";
  if (value < 0) return `${Math.abs(value)} day(s) past expiry`;
  if (value === 0) return "Expires today";
  return `${value} day(s)`;
}

function AlertGroup({
  alertType,
  title,
  tone,
  rows,
}: {
  alertType: AlertRow["alert_type"];
  title: string;
  tone: "red" | "amber" | "gray";
  rows: AlertRow[];
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>{title}</CardTitle>
        <Badge tone={tone}>{rows.length.toLocaleString()}</Badge>
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-225 text-left">
              <thead>
                <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                  <th className="pb-2 pr-3">Medicine</th>
                  <th className="pb-2 pr-3">Category / location</th>
                  <th className="pb-2 pr-3">Batch</th>
                  <th className="pb-2 pr-3">Remaining</th>
                  <th className="pb-2 pr-3">Expiry</th>
                  <th className="pb-2 pr-3">Days remaining</th>
                  {alertType === "low_stock" && <th className="pb-2 pr-3">Threshold</th>}
                  <th className="pb-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr
                    className="border-b border-[#f0f3f1] last:border-0"
                    key={`${row.location_id}:${row.batch_id ?? "none"}:${index}`}
                  >
                    <td className="py-3 pr-3 text-xs font-semibold text-[#33443a]">
                      {row.medicine_name}
                    </td>
                    <td className="py-3 pr-3 text-xs text-[#59675f]">
                      {row.category_name}
                      <span className="block text-[10px] text-[#8b9790]">{row.location_name}</span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-[#59675f]">{row.batch_number ?? "—"}</td>
                    <td className="py-3 pr-3 text-xs text-[#59675f]">
                      {alertType === "low_stock"
                        ? `${row.location_stock_quantity ?? 0} in location`
                        : row.remaining_quantity}
                    </td>
                    <td className="py-3 pr-3 text-xs text-[#59675f]">{formatDate(row.expiry_date)}</td>
                    <td className="py-3 pr-3 text-xs text-[#59675f]">
                      {daysLabel(row.days_remaining)}
                    </td>
                    {alertType === "low_stock" && (
                      <td className="py-3 pr-3 text-xs text-[#59675f]">{row.threshold ?? "—"}</td>
                    )}
                    <td className="py-3 text-xs">
                      <Link
                        className="font-semibold text-[#07875d] hover:underline"
                        href={`/purchase-orders?medicine=${encodeURIComponent(row.medicine_id)}`}
                      >
                        Create purchase order
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="py-3 text-sm text-[#7b8981]">No {title.toLowerCase()} alerts.</p>
        )}
      </CardContent>
    </Card>
  );
}

export function AlertCenter({
  alerts,
  medicines,
  overrides,
  globalSettings,
}: {
  alerts: AlertRow[];
  medicines: MedicineOption[];
  overrides: Override[];
  globalSettings: GlobalSettings;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<{ text: string; success: boolean } | null>(null);
  const [medicineMessage, setMedicineMessage] = useState<{ text: string; success: boolean } | null>(null);
  const [selectedMedicine, setSelectedMedicine] = useState("");
  const [saving, setSaving] = useState(false);

  async function submitGlobal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const result = await saveGlobalAlertSettingsAction(new FormData(event.currentTarget));
      if (!result.success) {
        setMessage({ text: result.error, success: false });
        return;
      }
      setMessage({ text: "Global alert settings saved.", success: true });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function submitMedicine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMedicineMessage(null);
    try {
      const result = await saveMedicineAlertSettingsAction(new FormData(event.currentTarget));
      if (!result.success) {
        setMedicineMessage({ text: result.error, success: false });
        return;
      }
      setMedicineMessage({ text: "Medicine override saved.", success: true });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  const count = (type: AlertRow["alert_type"]) =>
    alerts.filter((alert) => alert.alert_type === type).length;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {groups.map((group) => (
          <Card key={group.key}>
            <CardContent className="flex items-center justify-between py-4">
              <span className="text-sm font-medium text-[#526158]">{group.title}</span>
              <span className="text-xl font-semibold text-[#24352b]">{count(group.key)}</span>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="space-y-4">
        {groups.map((group) => (
          <AlertGroup
            alertType={group.key}
            key={group.key}
            rows={alerts.filter((alert) => alert.alert_type === group.key)}
            title={group.title}
            tone={group.tone}
          />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Global alert settings</CardTitle>
          <p className="text-xs text-[#8b9790]">
            Global thresholds apply when no medicine-specific threshold is set. Expiry defaults to 30 days.
          </p>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]" onSubmit={submitGlobal}>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Expiry lead time (days)</span>
              <input
                className={fieldClass}
                defaultValue={globalSettings?.expiry_warning_days ?? ""}
                max={3650}
                min={1}
                name="expiry_warning_days"
                placeholder="30-day default"
                type="number"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Low-stock threshold (units)</span>
              <input
                className={fieldClass}
                defaultValue={globalSettings?.low_stock_threshold ?? ""}
                min={1}
                name="low_stock_threshold"
                placeholder="Use medicine minimum"
                type="number"
              />
            </label>
            <button
              className="h-10 self-end rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white disabled:opacity-50"
              disabled={saving}
              type="submit"
            >
              Save global settings
            </button>
          </form>
          {message && (
            <p className={`mt-3 text-xs ${message.success ? "text-[#276d4c]" : "text-[#a6473d]"}`} role={message.success ? "status" : "alert"}>
              {message.text}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Per-medicine overrides</CardTitle>
          <p className="text-xs text-[#8b9790]">
            Leave either field blank to inherit its global or medicine minimum-stock setting.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {overrides.map((override) => (
            <form
              className="grid gap-3 rounded-xl border border-[#e8eeea] p-3 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_auto_auto]"
              key={override.id}
              onSubmit={submitMedicine}
            >
              <input name="medicine_id" type="hidden" value={override.medicine_id} />
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">Medicine</span>
                <input className={fieldClass} disabled value={override.medicine_name} />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">Expiry days</span>
                <input
                  className={fieldClass}
                  defaultValue={override.expiry_warning_days ?? ""}
                  max={3650}
                  min={1}
                  name="expiry_warning_days"
                  type="number"
                />
              </label>
              <label>
                <span className="mb-1.5 block text-xs font-medium text-[#405148]">Low-stock units</span>
                <input
                  className={fieldClass}
                  defaultValue={override.low_stock_threshold ?? ""}
                  min={1}
                  name="low_stock_threshold"
                  type="number"
                />
              </label>
              <label className="flex items-end gap-2 pb-2 text-xs text-[#526158]">
                <input defaultChecked={override.is_enabled} name="is_enabled" type="checkbox" />
                Enabled
              </label>
              <button
                className="h-10 self-end rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] disabled:opacity-50"
                disabled={saving}
                type="submit"
              >
                Save
              </button>
            </form>
          ))}
          <form className="grid gap-3 rounded-xl bg-[#f7faf8] p-3 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_auto_auto]" onSubmit={submitMedicine}>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Add medicine override</span>
              <select
                className={fieldClass}
                onChange={(event) => setSelectedMedicine(event.target.value)}
                required
                value={selectedMedicine}
              >
                <option value="">Select medicine</option>
                {medicines
                  .filter((medicine) => !overrides.some((override) => override.medicine_id === medicine.id))
                  .map((medicine) => (
                    <option key={medicine.id} value={medicine.id}>
                      {medicine.name}{medicine.strength ? ` · ${medicine.strength}` : ""}
                    </option>
                  ))}
              </select>
              <input name="medicine_id" type="hidden" value={selectedMedicine} />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Expiry days</span>
              <input className={fieldClass} max={3650} min={1} name="expiry_warning_days" placeholder="Inherit" type="number" />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Low-stock units</span>
              <input className={fieldClass} min={1} name="low_stock_threshold" placeholder="Inherit" type="number" />
            </label>
            <label className="flex items-end gap-2 pb-2 text-xs text-[#526158]">
              <input defaultChecked name="is_enabled" type="checkbox" />
              Enabled
            </label>
            <button className="h-10 self-end rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] disabled:opacity-50" disabled={saving} type="submit">
              Add override
            </button>
          </form>
          {medicineMessage && (
            <p className={`text-xs ${medicineMessage.success ? "text-[#276d4c]" : "text-[#a6473d]"}`} role={medicineMessage.success ? "status" : "alert"}>
              {medicineMessage.text}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
