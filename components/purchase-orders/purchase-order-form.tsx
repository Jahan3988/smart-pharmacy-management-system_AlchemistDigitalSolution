"use client";

import { useState } from "react";

type Option = {
  id: string;
  name: string;
};

type MedicineOption = {
  id: string;
  name: string;
  strength: string | null;
};

type Line = {
  key: string;
  medicineId: string;
  quantity: string;
  unitCost: string;
};

const fieldClass =
  "h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

export function PurchaseOrderForm({
  suppliers,
  locations,
  medicines,
  today,
  action,
  initialMedicineId = "",
}: {
  suppliers: Option[];
  locations: Option[];
  medicines: MedicineOption[];
  today: string;
  action: (formData: FormData) => void | Promise<void>;
  initialMedicineId?: string;
}) {
  const [lines, setLines] = useState<Line[]>([
    { key: "line-1", medicineId: initialMedicineId, quantity: "1", unitCost: "0.00" },
  ]);
  const items = JSON.stringify(
    lines.map((line) => ({
      medicine_id: line.medicineId,
      ordered_quantity: Number(line.quantity),
      unit_cost: line.unitCost,
    })),
  );

  function updateLine(key: string, update: Partial<Line>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...update } : line)),
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input name="items" type="hidden" value={items} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">Supplier</span>
          <select className={fieldClass} defaultValue="" name="supplier_id" required>
            <option disabled value="">Select supplier</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>{supplier.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">Delivery location</span>
          <select className={fieldClass} defaultValue="" name="location_id" required>
            <option disabled value="">Select location</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>{location.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">Expected delivery date</span>
          <input className={fieldClass} min={today} name="expected_delivery_date" required type="date" />
        </label>
        <label className="sm:col-span-2 xl:col-span-3">
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">Notes (optional)</span>
          <textarea className={`${fieldClass} h-20 py-2`} maxLength={2000} name="notes" />
        </label>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#e8eeea]">
        <table className="w-full min-w-[700px] text-left">
          <thead className="bg-[#f7faf8] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#829087]">
            <tr>
              <th className="px-3 py-2.5">Medicine</th>
              <th className="px-3 py-2.5">Ordered quantity</th>
              <th className="px-3 py-2.5">Unit purchase cost</th>
              <th className="px-3 py-2.5"><span className="sr-only">Remove line</span></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr className="border-t border-[#edf1ee]" key={line.key}>
                <td className="px-3 py-2.5">
                  <select
                    className={fieldClass}
                    onChange={(event) => updateLine(line.key, { medicineId: event.target.value })}
                    required
                    value={line.medicineId}
                  >
                    <option disabled value="">Select medicine</option>
                    {medicines.map((medicine) => (
                      <option key={medicine.id} value={medicine.id}>
                        {medicine.name}{medicine.strength ? ` · ${medicine.strength}` : ""}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-3 py-2.5">
                  <input
                    className={fieldClass}
                    min={1}
                    onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                    required
                    step={1}
                    type="number"
                    value={line.quantity}
                  />
                </td>
                <td className="px-3 py-2.5">
                  <input
                    className={fieldClass}
                    min={0}
                    onChange={(event) => updateLine(line.key, { unitCost: event.target.value })}
                    required
                    step="0.01"
                    type="number"
                    value={line.unitCost}
                  />
                </td>
                <td className="px-3 py-2.5">
                  <button
                    className="text-xs font-semibold text-[#a6473d] disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={lines.length === 1}
                    onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}
                    type="button"
                  >
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]"
          onClick={() => setLines((current) => [
            ...current,
            { key: crypto.randomUUID(), medicineId: "", quantity: "1", unitCost: "0.00" },
          ])}
          type="button"
        >
          Add medicine
        </button>
        <button
          className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]"
          name="intent"
          type="submit"
          value="draft"
        >
          Save draft
        </button>
        <button
          className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650]"
          name="intent"
          type="submit"
          value="submit"
        >
          Submit purchase order
        </button>
      </div>
    </form>
  );
}
