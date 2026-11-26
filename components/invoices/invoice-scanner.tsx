"use client";

import { type FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  confirmInvoiceAction,
  reconcileSupplierInvoiceAction,
} from "@/app/invoice-scanner/actions";
import {
  invoiceExtractionSchema,
  type InvoiceExtraction,
} from "@/lib/invoices/schema";
import type { InvoiceReconciliation } from "@/lib/invoices/reconciliation";

type Option = {
  id: string;
  name: string;
};

type MedicineOption = {
  id: string;
  name: string;
  generic_name: string | null;
};

type ReviewRow = {
  key: string;
  medicineId: string;
  medicineName: string;
  categorySuggestion: string;
  genericName: string;
  batchNumber: string;
  expiryDate: string;
  quantity: string;
  tradePrice: string;
  mrp: string;
};

const inputClass =
  "h-9 w-full rounded-lg border border-[#dfe7e2] bg-white px-2.5 text-xs text-[#24352b] outline-none focus:border-[#07875d] focus:ring-2 focus:ring-[#07875d]/15";

function initialRows(extraction: InvoiceExtraction, medicines: MedicineOption[]): ReviewRow[] {
  return extraction.items.map((item, index) => {
    const medicineName = item.medicineName ?? "";
    const genericName = item.genericName ?? "";
    const match =
      medicines.find(
        (medicine) =>
          medicine.name.trim().toLowerCase() === medicineName.trim().toLowerCase(),
      ) ??
      medicines.find(
        (medicine) =>
          genericName &&
          medicine.generic_name?.trim().toLowerCase() === genericName.trim().toLowerCase(),
      );
    return {
      key: `line-${index}`,
      medicineId: match?.id ?? "",
      medicineName,
      categorySuggestion: item.categorySuggestion ?? "",
      genericName,
      batchNumber: item.batchNumber ?? "",
      expiryDate: item.expiryDate ?? "",
      quantity: item.quantity === null ? "" : String(item.quantity),
      tradePrice: item.tradePrice === null ? "" : String(item.tradePrice),
      mrp: item.mrp === null ? "" : String(item.mrp),
    };
  });
}

function decimalPrice(value: string) {
  return /^\d+(\.\d{1,2})?$/.test(value.trim()) && Number.isFinite(Number(value));
}

function isValidDate(value: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value < today) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function InvoiceScanner({
  scanId: initialScanId,
  extraction: initialExtraction,
  suppliers,
  locations,
  categories,
  medicines,
  today,
  currencyCode,
}: {
  scanId: string | null;
  extraction: InvoiceExtraction | null;
  suppliers: Option[];
  locations: Option[];
  categories: Option[];
  medicines: MedicineOption[];
  today: string;
  currencyCode: string;
}) {
  const [scanId, setScanId] = useState(initialScanId);
  const [extraction, setExtraction] = useState(initialExtraction);
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [reconcileError, setReconcileError] = useState<string | null>(null);
  const [isReconciling, setIsReconciling] = useState(false);
  const [reconciliation, setReconciliation] =
    useState<InvoiceReconciliation | null>(null);
  const [approveUnmatched, setApproveUnmatched] = useState(false);
  const [approveExcess, setApproveExcess] = useState(false);
  const [supplierId, setSupplierId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState(initialExtraction?.invoiceNumber ?? "");
  const [invoiceDate, setInvoiceDate] = useState(initialExtraction?.invoiceDate ?? "");
  const [rows, setRows] = useState<ReviewRow[]>(
    initialExtraction ? initialRows(initialExtraction, medicines) : [],
  );

  const items = rows.map((row) => ({
    medicineId: row.medicineId,
    medicineName: row.medicineName,
    categorySuggestion: row.categorySuggestion,
    genericName: row.genericName,
    batchNumber: row.batchNumber,
    expiryDate: row.expiryDate,
    quantity: Number(row.quantity),
    tradePrice: row.tradePrice,
    mrp: row.mrp,
  }));

  const rowIssues = useMemo(() => {
    const batchCounts = new Map<string, number>();
    for (const row of rows) {
      if (row.medicineId && row.batchNumber.trim()) {
        const key = `${row.medicineId}:${row.batchNumber.trim().toLowerCase()}`;
        batchCounts.set(key, (batchCounts.get(key) ?? 0) + 1);
      }
    }

    return rows.map((row) => {
      const issues: string[] = [];
      if (!row.medicineId) issues.push("Select a medicine from the catalog.");
      if (!row.medicineName.trim()) issues.push("Medicine name is missing.");
      if (!row.batchNumber.trim()) issues.push("Batch number is missing.");
      if (!isValidDate(row.expiryDate, today)) issues.push("Enter a valid future expiry date.");
      const quantity = Number(row.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) issues.push("Quantity must be a positive whole number.");
      if (!decimalPrice(row.tradePrice)) issues.push("Enter a valid trade price (up to 2 decimals).");
      if (!decimalPrice(row.mrp)) issues.push("Enter a valid MRP (up to 2 decimals).");
      if (
        decimalPrice(row.tradePrice) &&
        decimalPrice(row.mrp) &&
        Number(row.mrp) < Number(row.tradePrice)
      ) {
        issues.push("MRP must be equal to or higher than the trade price.");
      }
      const key = `${row.medicineId}:${row.batchNumber.trim().toLowerCase()}`;
      if (row.medicineId && row.batchNumber.trim() && (batchCounts.get(key) ?? 0) > 1) {
        issues.push("This medicine and batch appear more than once.");
      }
      return issues;
    });
  }, [rows, today]);

  function updateRow(key: string, update: Partial<ReviewRow>) {
    setReconciliation(null);
    setReconcileError(null);
    setApproveUnmatched(false);
    setApproveExcess(false);
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...update } : row)),
    );
  }

  async function reconcileInvoice() {
    if (!supplierId || !locationId) {
      setReconcileError("Select a supplier and stock location before reconciling.");
      return;
    }

    setReconcileError(null);
    setReconciliation(null);
    setIsReconciling(true);
    try {
      const result = await reconcileSupplierInvoiceAction({
        supplierId,
        locationId,
        items: rows.map((row) => ({
          medicineId: row.medicineId || null,
          medicineName: row.medicineName,
          genericName: row.genericName,
          quantity: Number(row.quantity) || 0,
        })),
      });

      setRows((current) =>
        current.map((row, index) => {
          const resolvedMedicineId = result.items[index]?.resolvedMedicineId;
          return resolvedMedicineId && resolvedMedicineId !== row.medicineId
            ? { ...row, medicineId: resolvedMedicineId }
            : row;
        }),
      );
      setReconciliation(result);
      setApproveUnmatched(false);
      setApproveExcess(false);
    } catch (error) {
      setReconcileError(
        error instanceof Error
          ? error.message
          : "Unable to reconcile this invoice with purchase orders.",
      );
    } finally {
      setIsReconciling(false);
    }
  }

  const hasUnmatchedItems = Boolean(
    reconciliation?.items.some((item) => item.unmatchedQuantity > 0),
  );
  const hasExcessItems = Boolean(
    reconciliation?.items.some((item) => item.excessQuantity > 0),
  );

  async function uploadInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setUploadError("Choose a JPG, JPEG, PNG, or PDF invoice.");
      return;
    }
    setUploadError(null);
    setIsUploading(true);
    const form = event.currentTarget;
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/invoice-scanner", {
        method: "POST",
        body,
      });
      const result: unknown = await response.json();
      if (!response.ok || !result || typeof result !== "object") {
        const message =
          result && typeof result === "object" && "error" in result &&
          typeof result.error === "string"
            ? result.error
            : "Unable to process this invoice.";
        setUploadError(message);
        return;
      }
      const payload = result as { scanId?: unknown; extracted?: unknown };
      const parsed = invoiceExtractionSchema.safeParse(payload.extracted);
      if (typeof payload.scanId !== "string" || !parsed.success) {
        setUploadError("The scanner returned incomplete structured data. Try uploading again.");
        return;
      }

      setScanId(payload.scanId);
      setExtraction(parsed.data);
      setInvoiceNumber(parsed.data.invoiceNumber ?? "");
      setInvoiceDate(parsed.data.invoiceDate ?? "");
      setRows(initialRows(parsed.data, medicines));
      setSupplierId("");
      setLocationId("");
      setReconciliation(null);
      setApproveUnmatched(false);
      setApproveExcess(false);
      setFile(null);
      form.reset();
    } catch {
      setUploadError("Unable to reach the invoice scanner. Try again.");
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="space-y-5">
      <form className="flex flex-col gap-3 rounded-xl bg-[#f7faf8] p-4 sm:flex-row sm:items-end" onSubmit={uploadInvoice}>
        <label className="min-w-0 flex-1">
          <span className="mb-1.5 block text-xs font-medium text-[#405148]">Supplier invoice file</span>
          <input
            accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
            className="block w-full text-sm text-[#59675f] file:mr-3 file:rounded-lg file:border-0 file:bg-white file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#34443b]"
            disabled={isReconciling}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            type="file"
          />
          <span className="mt-1 block text-[10px] text-[#8b9790]">JPG, JPEG, PNG, or PDF; maximum 12 MB.</span>
        </label>
        <button
          className="h-10 shrink-0 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650] disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isUploading || isReconciling}
          type="submit"
        >
          {isUploading ? "Scanning invoice..." : "Upload and scan"}
        </button>
      </form>
      {uploadError && <p className="rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">{uploadError}</p>}

      {scanId && extraction && (
        <form action={confirmInvoiceAction} className="space-y-4">
          <input name="scan_id" type="hidden" value={scanId} />
          <input name="items" type="hidden" value={JSON.stringify(items)} />
          <input
            name="reconciliation"
            type="hidden"
            value={JSON.stringify(
              reconciliation
                ? {
                    supplierId: reconciliation.supplierId,
                    locationId: reconciliation.locationId,
                    approveUnmatched,
                    approveExcess,
                    items: reconciliation.items.map((item) => ({
                      allocations: item.allocations.map((allocation) => ({
                        purchaseOrderItemId: allocation.purchaseOrderItemId,
                        quantity: allocation.allocatedQuantity,
                      })),
                      unmatchedQuantity: item.unmatchedQuantity,
                      excessQuantity: item.excessQuantity,
                    })),
                  }
                : null,
            )}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#33443a]">Verify extracted invoice</h3>
              <p className="mt-1 text-xs text-[#8b9790]">
                AI results are suggestions only. Review every field; inventory changes only after confirmation.
              </p>
            </div>
            <Link className="text-xs font-semibold text-[#07875d] hover:underline" href={`/api/invoice-scanner/${scanId}/file`} target="_blank">
              View uploaded invoice
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Supplier</span>
              <select className={inputClass} disabled={isReconciling} name="supplier_id" onChange={(event) => {
                setSupplierId(event.target.value);
                setReconciliation(null);
              }} required value={supplierId}>
                <option disabled value="">Select supplier</option>
                {suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
              </select>
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Stock location</span>
              <select className={inputClass} disabled={isReconciling} name="location_id" onChange={(event) => {
                setLocationId(event.target.value);
                setReconciliation(null);
              }} required value={locationId}>
                <option disabled value="">Select location</option>
                {locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
              </select>
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Invoice number</span>
              <input className={inputClass} maxLength={100} onChange={(event) => setInvoiceNumber(event.target.value)} name="invoice_number" required value={invoiceNumber} />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-medium text-[#405148]">Invoice date</span>
              <input className={inputClass} onChange={(event) => setInvoiceDate(event.target.value)} name="invoice_date" required type="date" value={invoiceDate} />
            </label>
          </div>
          <p className="text-[11px] text-[#8b9790]">Invoice currency: {currencyCode}</p>

          <datalist id="invoice-categories">
            {categories.map((category) => <option key={category.id} value={category.name} />)}
          </datalist>
          <div className="overflow-x-auto rounded-xl border border-[#e8eeea]">
            <table className="w-full min-w-[1450px] text-left">
              <thead className="bg-[#f7faf8] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#829087]">
                <tr>
                  <th className="px-2.5 py-2.5">Catalog medicine</th>
                  <th className="px-2.5 py-2.5">Invoice medicine name</th>
                  <th className="px-2.5 py-2.5">Category suggestion</th>
                  <th className="px-2.5 py-2.5">Generic name</th>
                  <th className="px-2.5 py-2.5">Batch</th>
                  <th className="px-2.5 py-2.5">Expiry</th>
                  <th className="px-2.5 py-2.5">Quantity</th>
                  <th className="px-2.5 py-2.5">Trade price</th>
                  <th className="px-2.5 py-2.5">MRP</th>
                  <th className="px-2.5 py-2.5"><span className="sr-only">Remove line</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr className="border-t border-[#edf1ee] align-top" key={row.key}>
                    <td className="px-2.5 py-2.5">
                      <select
                        aria-label="Catalog medicine"
                        className={inputClass}
                        disabled={isReconciling}
                        onChange={(event) => updateRow(row.key, { medicineId: event.target.value })}
                        value={row.medicineId}
                      >
                        <option value="">Select match</option>
                        {medicines.map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name}{medicine.generic_name ? ` · ${medicine.generic_name}` : ""}</option>)}
                      </select>
                    </td>
                    <td className="px-2.5 py-2.5"><input aria-label="Invoice medicine name" className={inputClass} disabled={isReconciling} maxLength={180} onChange={(event) => updateRow(row.key, { medicineName: event.target.value })} value={row.medicineName} /></td>
                    <td className="px-2.5 py-2.5"><input aria-label="Category suggestion" className={inputClass} disabled={isReconciling} list="invoice-categories" maxLength={100} onChange={(event) => updateRow(row.key, { categorySuggestion: event.target.value })} value={row.categorySuggestion} /></td>
                    <td className="px-2.5 py-2.5"><input aria-label="Generic name" className={inputClass} disabled={isReconciling} maxLength={180} onChange={(event) => updateRow(row.key, { genericName: event.target.value })} value={row.genericName} /></td>
                    <td className="px-2.5 py-2.5"><input aria-label="Batch number" className={inputClass} disabled={isReconciling} maxLength={100} onChange={(event) => updateRow(row.key, { batchNumber: event.target.value })} value={row.batchNumber} /></td>
                    <td className="px-2.5 py-2.5"><input aria-label="Expiry date" className={inputClass} disabled={isReconciling} min={today} onChange={(event) => updateRow(row.key, { expiryDate: event.target.value })} type="date" value={row.expiryDate} /></td>
                    <td className="px-2.5 py-2.5"><input aria-label="Quantity" className={inputClass} disabled={isReconciling} min={1} onChange={(event) => updateRow(row.key, { quantity: event.target.value })} step={1} type="number" value={row.quantity} /></td>
                    <td className="px-2.5 py-2.5"><input aria-label="Trade price" className={inputClass} disabled={isReconciling} inputMode="decimal" onChange={(event) => updateRow(row.key, { tradePrice: event.target.value })} value={row.tradePrice} /></td>
                    <td className="px-2.5 py-2.5"><input aria-label="MRP" className={inputClass} disabled={isReconciling} inputMode="decimal" onChange={(event) => updateRow(row.key, { mrp: event.target.value })} value={row.mrp} /></td>
                    <td className="px-2.5 py-2.5">
                      <button className="text-xs font-semibold text-[#a6473d]" onClick={() => {
                        setReconciliation(null);
                        setRows((current) => current.filter((entry) => entry.key !== row.key));
                      }} disabled={isReconciling} type="button">Remove</button>
                      {rowIssues[index].length > 0 && (
                        <ul className="mt-2 w-52 space-y-1 text-[10px] text-[#a6473d]" role="alert">
                          {rowIssues[index].map((issue) => <li key={issue}>{issue}</li>)}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
                {!rows.length && <tr><td className="px-3 py-8 text-center text-xs text-[#8b9790]" colSpan={10}>No items were extracted. Add invoice lines manually.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!supplierId || !locationId || !rows.length || isReconciling}
              onClick={reconcileInvoice}
              type="button"
            >
              {isReconciling ? "Checking purchase orders..." : "Reconcile with purchase orders"}
            </button>
            {reconciliation && (
              <span className="text-xs text-[#7b8981]">
                Reconciled against {reconciliation.items.reduce(
                  (count, item) => count + item.allocations.length,
                  0,
                )} order line(s).
              </span>
            )}
          </div>
          {reconcileError && (
            <p className="rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">
              {reconcileError}
            </p>
          )}

          {reconciliation && (
            <section aria-label="Purchase order reconciliation" className="space-y-3 rounded-xl border border-[#e8eeea] p-4">
              <div>
                <h4 className="text-sm font-semibold text-[#33443a]">Purchase order reconciliation</h4>
                <p className="mt-1 text-xs text-[#8b9790]">
                  Active orders for the selected supplier and stock location are matched by catalog ID first, then normalized medicine and generic names. Quantities are allocated to the oldest matching order first.
                </p>
              </div>
              {reconciliation.items.map((item, index) => {
                const row = rows[index];
                if (!row) return null;
                const status = item.status;
                const tone =
                  status === "full"
                    ? "green"
                    : status === "partial"
                      ? "amber"
                      : status === "excess"
                        ? "red"
                        : "gray";
                const label =
                  status === "full"
                    ? "Full delivery"
                    : status === "partial"
                      ? "Partial delivery"
                      : status === "excess"
                        ? "Excess delivery"
                        : status === "ambiguous"
                          ? "Ambiguous name match"
                          : status === "no-quantity"
                            ? "Quantity required"
                            : "Unmatched item";
                return (
                  <div className="rounded-xl bg-[#f7faf8] p-3" key={row?.key ?? index}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#33443a]">
                        {row?.medicineName || "Unnamed invoice item"}
                      </span>
                      <Badge tone={tone}>{label}</Badge>
                    </div>
                    {item.matchType === "ambiguous" && (
                      <div className="mt-2 space-y-1">
                        <p className="text-[11px] text-[#a66b08]">
                          Several catalog medicines share this name. Choose the correct order medicine, then reconcile again.
                        </p>
                        {item.candidates.map((candidate) => (
                          <button
                            className="mr-2 mt-1 text-[11px] font-semibold text-[#07875d] hover:underline"
                            disabled={isReconciling}
                            key={`${candidate.purchaseOrderItemId}-${candidate.medicineId}`}
                            onClick={() => updateRow(row.key, {
                              medicineId: candidate.medicineId,
                              medicineName: candidate.medicineName,
                            })}
                            type="button"
                          >
                            Use {candidate.medicineName} · {candidate.orderNumber}
                          </button>
                        ))}
                      </div>
                    )}
                    {item.allocations.length > 0 && (
                      <ul className="mt-2 space-y-1 text-[11px] text-[#59675f]">
                        {item.allocations.map((allocation) => {
                          const fullyReceived =
                            allocation.previouslyReceivedQuantity +
                              allocation.allocatedQuantity >=
                            allocation.orderedQuantity;
                          return (
                            <li key={allocation.purchaseOrderItemId}>
                              <span className="font-semibold">{allocation.orderNumber}</span>
                              {" · "}
                              {allocation.allocatedQuantity} of {allocation.remainingQuantity} remaining
                              {" · "}
                              {fullyReceived ? "Received" : "Partially received"}
                              {allocation.matchType === "name" ? " · name match" : ""}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {item.unmatchedQuantity > 0 && (
                      <p className="mt-2 text-[11px] text-[#a66b08]">
                        {item.unmatchedQuantity} unit(s) will be received without a purchase-order match.
                      </p>
                    )}
                    {item.excessQuantity > 0 && (
                      <p className="mt-2 text-[11px] text-[#a6473d]">
                        {item.excessQuantity} unit(s) exceed active order quantities and need explicit approval.
                      </p>
                    )}
                  </div>
                );
              })}

              {hasUnmatchedItems && (
                <label className="flex items-start gap-2 rounded-lg border border-[#f0dfb8] bg-[#fffaf0] p-3 text-xs text-[#7e5d1b]">
                  <input
                    className="mt-0.5 size-4 accent-[#07875d]"
                    checked={approveUnmatched}
                    onChange={(event) => setApproveUnmatched(event.target.checked)}
                    required
                    type="checkbox"
                  />
                  Confirm unmatched invoice quantities as stock not linked to a purchase order.
                </label>
              )}
              {hasExcessItems && (
                <label className="flex items-start gap-2 rounded-lg border border-[#f2d8d5] bg-[#fff4f2] p-3 text-xs text-[#a6473d]">
                  <input
                    className="mt-0.5 size-4 accent-[#07875d]"
                    checked={approveExcess}
                    onChange={(event) => setApproveExcess(event.target.checked)}
                    required
                    type="checkbox"
                  />
                  Review and approve the excess quantities before adding them to stock.
                </label>
              )}
            </section>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              className="h-10 rounded-xl border border-[#e1e8e4] px-4 text-sm font-semibold text-[#34443b] hover:bg-[#f7faf8]"
              disabled={isReconciling}
              onClick={() => {
                setReconciliation(null);
                setRows((current) => [
                  ...current,
                  {
                    key: crypto.randomUUID(),
                    medicineId: "",
                    medicineName: "",
                    categorySuggestion: "",
                    genericName: "",
                    batchNumber: "",
                    expiryDate: "",
                    quantity: "",
                    tradePrice: "",
                    mrp: "",
                  },
                ]);
              }}
              type="button"
            >
              Add invoice line
            </button>
            <button
              className="h-10 rounded-xl bg-[#07875d] px-4 text-sm font-semibold text-white hover:bg-[#067650] disabled:cursor-not-allowed disabled:opacity-50"
              disabled={
                !rows.length ||
                rowIssues.some((issues) => issues.length > 0) ||
                !reconciliation ||
                (hasUnmatchedItems && !approveUnmatched) ||
                (hasExcessItems && !approveExcess) ||
                !supplierId ||
                !locationId ||
                !invoiceNumber.trim() ||
                !invoiceDate
              }
              type="submit"
            >
              Confirm invoice and add stock
            </button>
          </div>
          {medicines.length === 0 && (
            <p className="text-xs text-[#a66b08]" role="status">
              Add medicines to the catalog before confirming invoice lines.{" "}
              <Link className="font-semibold text-[#07875d]" href="/medicines">Manage medicines</Link>
            </p>
          )}
        </form>
      )}
    </div>
  );
}
