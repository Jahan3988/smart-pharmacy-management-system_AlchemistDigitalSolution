"use client";

import { useState, useTransition } from "react";
import { addStockAction, searchStockMedicines } from "@/app/inventory/actions";

type Option = {
  id: string;
  name: string;
};

type MedicineOption = {
  id: string;
  name: string;
  generic_name: string | null;
  brand_name: string | null;
  strength: string | null;
  barcode: string | null;
  unit: string;
};

const fieldClassName =
  "h-10 w-full rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

export function ManualStockForm({
  categories,
  locations,
  suppliers,
  idempotencyKey,
  today,
}: {
  categories: Option[];
  locations: Option[];
  suppliers: Option[];
  idempotencyKey: string;
  today: string;
}) {
  const [categoryId, setCategoryId] = useState("");
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<MedicineOption[]>([]);
  const [medicine, setMedicine] = useState<MedicineOption | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function searchMedicines() {
    if (!categoryId) return;
    setSearchError(null);
    startTransition(async () => {
      try {
        const matches = await searchStockMedicines(categoryId, search);
        setResults(matches ?? []);
      } catch (error) {
        if (error instanceof Error) {
          setSearchError(error.message);
          return;
        }
        throw error;
      }
    });
  }

  return (
    <form action={addStockAction} className="space-y-4">
      <input name="category_id" type="hidden" value={categoryId} />
      <input name="medicine_id" type="hidden" value={medicine?.id ?? ""} />
      <input name="idempotency_key" type="hidden" value={idempotencyKey} />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Category
          </span>
          <select
            className={fieldClassName}
            onChange={(event) => {
              setCategoryId(event.target.value);
              setMedicine(null);
              setResults([]);
              setSearch("");
            }}
            required
            value={categoryId}
          >
            <option value="" disabled>
              Select category
            </option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>

        <div className="sm:col-span-2 xl:col-span-2">
          <label>
            <span className="mb-1.5 block text-xs font-medium text-[#405148]">
              Medicine
            </span>
            <span className="flex gap-2">
              <input
                className={fieldClassName}
                disabled={!categoryId || Boolean(medicine)}
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    searchMedicines();
                  }
                }}
                placeholder={
                  medicine
                    ? `${medicine.name}${medicine.strength ? ` · ${medicine.strength}` : ""}`
                    : "Search name, brand, or barcode"
                }
                value={search}
              />
              {medicine ? (
                <button
                  className="shrink-0 rounded-xl border border-[#e1e8e4] px-3 text-xs font-semibold text-[#34443b] hover:bg-[#f7faf8]"
                  onClick={() => {
                    setMedicine(null);
                    setResults([]);
                    setSearch("");
                  }}
                  type="button"
                >
                  Change
                </button>
              ) : (
                <button
                  className="shrink-0 rounded-xl border border-[#e1e8e4] px-3 text-xs font-semibold text-[#34443b] hover:bg-[#f7faf8] disabled:opacity-50"
                  disabled={!categoryId || isPending}
                  onClick={searchMedicines}
                  type="button"
                >
                  {isPending ? "Searching..." : "Search"}
                </button>
              )}
            </span>
          </label>
          {searchError && (
            <p className="mt-1.5 text-xs text-[#a6473d]" role="alert">
              {searchError}
            </p>
          )}
          {results.length > 0 && !medicine && (
            <ul
              aria-label="Medicine search results"
              className="mt-2 max-h-52 overflow-y-auto rounded-xl border border-[#e4ebe7] bg-white shadow-sm"
            >
              {results.map((result) => (
                <li key={result.id}>
                  <button
                    className="w-full border-b border-[#f0f3f1] px-3 py-2.5 text-left last:border-0 hover:bg-[#f7faf8]"
                    onClick={() => {
                      setMedicine(result);
                      setResults([]);
                    }}
                    type="button"
                  >
                    <span className="block text-xs font-semibold text-[#33443a]">
                      {result.name}
                      {result.strength ? ` · ${result.strength}` : ""}
                    </span>
                    <span className="mt-1 block text-[10px] text-[#8b9790]">
                      {[
                        result.brand_name,
                        result.generic_name,
                        result.strength,
                        result.barcode,
                        result.unit,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {medicine && (
            <p className="mt-1.5 text-[11px] text-[#07875d]" role="status">
              Selected: {medicine.name}
              {medicine.strength ? ` · ${medicine.strength}` : ""}
            </p>
          )}
          {results.length === 0 && !medicine && !isPending && categoryId && search && (
            <p className="mt-1.5 text-[11px] text-[#8b9790]">
              Search for a medicine in the selected category.
            </p>
          )}
        </div>

        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Batch number
          </span>
          <input
            className={fieldClassName}
            maxLength={100}
            name="batch_number"
            required
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Expiry date
          </span>
          <input
            className={fieldClassName}
            min={today}
            name="expiry_date"
            required
            type="date"
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Quantity received
          </span>
          <input
            className={fieldClassName}
            min={1}
            name="quantity"
            required
            step={1}
            type="number"
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Purchase price
          </span>
          <input
            className={fieldClassName}
            min={0}
            name="purchase_price"
            required
            step="0.01"
            type="number"
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Selling price / MRP
          </span>
          <input
            className={fieldClassName}
            min={0}
            name="selling_price"
            required
            step="0.01"
            type="number"
          />
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Supplier
          </span>
          <select
            className={fieldClassName}
            defaultValue=""
            name="supplier_id"
            required
          >
            <option value="" disabled>
              Select supplier
            </option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Location
          </span>
          <select
            className={fieldClassName}
            defaultValue=""
            name="location_id"
            required
          >
            <option value="" disabled>
              Select location
            </option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2 xl:col-span-3">
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">
            Entry reason <span className="font-normal text-[#9aa59f]">(optional)</span>
          </span>
          <input
            className={fieldClassName}
            maxLength={500}
            name="reason"
            placeholder="Defaults to Manual stock entry"
          />
        </label>
      </div>

      <button
        className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650] disabled:cursor-not-allowed disabled:opacity-50"
        disabled={!medicine || !locations.length || !suppliers.length}
        type="submit"
      >
        Add stock
      </button>
      {(!locations.length || !suppliers.length) && (
        <p className="text-xs text-[#a66b08]" role="status">
          Add an active location and supplier before entering stock.
        </p>
      )}
    </form>
  );
}
