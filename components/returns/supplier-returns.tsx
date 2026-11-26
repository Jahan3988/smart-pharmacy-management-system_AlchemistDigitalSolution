"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  processSupplierReturnAction,
  searchSupplierReturnBatchesAction,
  type SupplierReturnBatch,
} from "@/app/supplier-returns/actions";
import { ReturnDocument, type ReturnDocumentData } from "@/components/returns/return-document";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format-currency";

type Option = { id: string; name: string };
type ReturnReason = "expired" | "near_expiry" | "damaged";
type CartLine = { batch: SupplierReturnBatch; quantity: number };
type Submission = Parameters<typeof processSupplierReturnAction>[0];

const reasons: { value: ReturnReason; label: string; help: string }[] = [
  {
    value: "expired",
    label: "Expired",
    help: "Only batches past their expiry date are shown.",
  },
  {
    value: "near_expiry",
    label: "Near expiry",
    help: "Only batches expiring within 30 days are shown.",
  },
  {
    value: "damaged",
    label: "Damaged",
    help: "Select any batch with available stock.",
  },
];

const errorMessages: Record<string, string> = {
  "invalid-return": "Select at least one batch and enter a valid quantity.",
  "duplicate-return-line": "Each batch can only appear once on a debit note.",
  "quantity-exceeded":
    "The selected quantity exceeds current batch stock. Refresh and update the return.",
  "reason-expiry-mismatch":
    "The batch no longer matches the selected expiry reason. Refresh the list and try again.",
  "supplier-mismatch": "That batch belongs to another supplier.",
  "location-unavailable": "This stock location is no longer active.",
  "supplier-unavailable": "This supplier is no longer active.",
};

export function SupplierReturns({
  currencyCode,
  locations,
  suppliers,
}: {
  currencyCode: string;
  locations: Option[];
  suppliers: Option[];
}) {
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [reason, setReason] = useState<ReturnReason | "">("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [batches, setBatches] = useState<SupplierReturnBatch[]>([]);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [returnError, setReturnError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [pendingSubmission, setPendingSubmission] = useState<Submission | null>(
    null,
  );
  const [document, setDocument] = useState<ReturnDocumentData | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const currentRequest = ++requestId.current;
    if (!supplierId || !locationId || !reason) {
      return () => {
        if (requestId.current === currentRequest) requestId.current += 1;
      };
    }
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      setSearchError("");
      try {
        const result = await searchSupplierReturnBatchesAction({
          supplierId,
          locationId,
          reason,
          search,
          page,
        });
        if (requestId.current !== currentRequest) return;
        setBatches(result.batches);
        setPageCount(result.pageCount);
      } catch (error) {
        if (requestId.current !== currentRequest) return;
        setSearchError(
          error instanceof Error
            ? error.message
            : "Unable to search supplier return stock.",
        );
      } finally {
        if (requestId.current === currentRequest) setLoading(false);
      }
    }, 220);
    return () => {
      window.clearTimeout(timeout);
      if (requestId.current === currentRequest) requestId.current += 1;
    };
  }, [locationId, page, reason, search, supplierId]);

  const lines = useMemo(() => Object.values(cart), [cart]);
  const totalQuantity = lines.reduce((sum, line) => sum + line.quantity, 0);
  const totalAmount = lines.reduce(
    (sum, line) => sum + line.quantity * line.batch.purchase_price,
    0,
  );

  function resetFilters(update: () => void) {
    if (pendingSubmission) return;
    update();
    setCart({});
    setBatches([]);
    setPageCount(1);
    setLoading(false);
    setSearchError("");
    setReturnError("");
    setPage(1);
  }

  function addBatch(batch: SupplierReturnBatch) {
    if (pendingSubmission) return;
    const quantity = (cart[batch.id]?.quantity ?? 0) + 1;
    if (quantity > batch.available_quantity) {
      setReturnError(
        `Only ${batch.available_quantity} unit(s) are available in batch ${batch.batch_number}.`,
      );
      return;
    }
    setCart((current) => ({ ...current, [batch.id]: { batch, quantity } }));
    setReturnError("");
  }

  function updateQuantity(batchId: string, value: number) {
    setCart((current) => {
      const line = current[batchId];
      if (!line) return current;
      if (value <= 0) {
        const next = { ...current };
        delete next[batchId];
        return next;
      }
      return {
        ...current,
        [batchId]: {
          ...line,
          quantity: Math.max(
            1,
            Math.min(Math.floor(value), line.batch.available_quantity),
          ),
        },
      };
    });
  }

  async function confirmReturn() {
    if (!supplierId || !locationId || !reason || !lines.length || processing) return;
    setProcessing(true);
    setReturnError("");
    const submission = pendingSubmission ?? {
      supplierId,
      locationId,
      reason,
      idempotencyKey: crypto.randomUUID(),
      items: lines.map((line) => ({
        batchId: line.batch.id,
        quantity: line.quantity,
      })),
    };
    if (!pendingSubmission) setPendingSubmission(submission);

    try {
      const result = await processSupplierReturnAction(submission);
      if (!result.success) {
        setReturnError(errorMessages[result.error] ?? "Unable to process this supplier return.");
        setPendingSubmission(null);
        return;
      }
      setDocument(result.document);
      setCart({});
      setPendingSubmission(null);
    } catch (error) {
      setReturnError(
        `Return status could not be confirmed. Retry safely without changing the return.${
          error instanceof Error ? ` ${error.message}` : ""
        }`,
      );
    } finally {
      setProcessing(false);
    }
  }

  const selectedReason = reasons.find((option) => option.value === reason);
  const eligibleBatches =
    supplierId && locationId && reason ? batches : [];

  return (
    <>
      <div className="mb-6">
        <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
          Supplier returns
        </h1>
        <p className="mt-1.5 text-sm text-[#7b8981]">
          Return expired, near-expiry, or damaged inventory and issue a debit note.
        </p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.8fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Find supplier stock</CardTitle>
            <p className="text-xs text-[#8b9790]">
              Batches are filtered by supplier, location, and return reason.
            </p>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#68766e]">
                Supplier
                <select
                  className="h-10 rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm outline-none focus:border-[#07875d]"
                  disabled={Boolean(pendingSubmission)}
                  onChange={(event) =>
                    resetFilters(() => setSupplierId(event.target.value))
                  }
                  value={supplierId}
                >
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#68766e]">
                Stock location
                <select
                  className="h-10 rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm outline-none focus:border-[#07875d]"
                  disabled={Boolean(pendingSubmission)}
                  onChange={(event) =>
                    resetFilters(() => setLocationId(event.target.value))
                  }
                  value={locationId}
                >
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[#68766e] sm:col-span-2">
                Return reason
                <select
                  className="h-10 rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm outline-none focus:border-[#07875d]"
                  disabled={Boolean(pendingSubmission)}
                  onChange={(event) =>
                    resetFilters(() =>
                      setReason(event.target.value as ReturnReason | ""),
                    )
                  }
                  value={reason}
                >
                  <option value="">Choose a reason</option>
                  {reasons.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {selectedReason && (
              <p className="mt-2 text-[10px] text-[#839087]">{selectedReason.help}</p>
            )}

            {reason && (
              <label className="relative mt-4 block">
                <span className="sr-only">Search medicine or batch number</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#97a39b]" />
                <input
                  autoComplete="off"
                  className="h-10 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#07875d]"
                  disabled={Boolean(pendingSubmission)}
                  maxLength={100}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search medicine, barcode, or batch"
                  value={search}
                />
              </label>
            )}

            {searchError && (
              <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
                {searchError}
              </p>
            )}
            {returnError && (
              <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs leading-5 text-red-800" role="alert">
                {errorMessages[returnError] ?? returnError}
              </p>
            )}

            {loading ? (
              <div className="flex min-h-56 items-center justify-center text-xs text-[#849189]">
                Searching eligible batches...
              </div>
            ) : eligibleBatches.length ? (
              <div className="mt-4 divide-y divide-[#edf1ee]">
                {eligibleBatches.map((batch) => {
                  const alreadyAdded = Boolean(cart[batch.id]);
                  return (
                    <article
                      className="flex flex-col justify-between gap-3 py-4 first:pt-1 sm:flex-row sm:items-center"
                      key={batch.id}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-[#33443a]">
                            {batch.medicine_name}
                          </h3>
                          <span className="rounded-full bg-[#f0f6f2] px-2 py-0.5 text-[10px] text-[#61766a]">
                            Batch {batch.batch_number}
                          </span>
                        </div>
                        <p className="mt-1 text-[10px] text-[#8b9790]">
                          {[batch.generic_name, batch.strength, batch.dosage_form]
                            .filter(Boolean)
                            .join(" · ") || batch.barcode || "Medicine"}
                        </p>
                        <p className="mt-1 text-[10px] text-[#8b9790]">
                          Expires {batch.expiry_date} · {batch.available_quantity}{" "}
                          {batch.unit}(s) available
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                        <div className="text-right">
                          <p className="text-sm font-semibold text-[#273b30]">
                            {formatCurrency(batch.purchase_price, currencyCode)}
                          </p>
                          <p className="text-[10px] text-[#95a098]">unit cost</p>
                        </div>
                        <Button
                          className="h-9 rounded-lg px-3"
                          disabled={alreadyAdded || Boolean(pendingSubmission)}
                          onClick={() => addBatch(batch)}
                          type="button"
                          variant="outline"
                        >
                          <Plus className="size-4 text-[#07875d]" />
                          {alreadyAdded ? "Added" : "Add"}
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : reason && !searchError ? (
              <div className="flex min-h-56 flex-col items-center justify-center text-center">
                <Search className="size-7 text-[#b1bdb5]" />
                <p className="mt-3 text-sm font-medium text-[#536159]">
                  No available batches match
                </p>
                <p className="mt-1 text-xs text-[#8b9790]">
                  Choose another supplier, location, reason, or search term.
                </p>
              </div>
            ) : (
              <div className="flex min-h-56 flex-col items-center justify-center text-center">
                <AlertCircle className="size-7 text-[#aeb9b1]" />
                <p className="mt-3 text-sm font-medium text-[#536159]">
                  Select a return reason
                </p>
                <p className="mt-1 text-xs text-[#8b9790]">
                  Expired and near-expiry options are validated against batch dates.
                </p>
              </div>
            )}
            {reason && (
              <div className="mt-3 flex items-center justify-between border-t border-[#edf1ee] pt-3">
                <span className="text-[11px] text-[#8b9790]">
                  Page {page} of {pageCount}
                </span>
                <div className="flex gap-2">
                  <Button
                    aria-label="Previous batches page"
                    className="size-8"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((value) => Math.max(1, value - 1))}
                    size="icon"
                    type="button"
                    variant="outline"
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button
                    aria-label="Next batches page"
                    className="size-8"
                    disabled={page >= pageCount || loading}
                    onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
                    size="icon"
                    type="button"
                    variant="outline"
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:sticky xl:top-24">
          <CardHeader>
            <CardTitle>Return to supplier</CardTitle>
            <p className="mt-1 text-xs text-[#8b9790]">
              {lines.length} batch(es) · {totalQuantity} unit(s)
            </p>
          </CardHeader>
          <CardContent>
            {lines.length ? (
              <div className="divide-y divide-[#edf1ee]">
                {lines.map(({ batch, quantity }) => (
                  <div className="py-3 first:pt-1" key={batch.id}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-[#34443a]">
                          {batch.medicine_name}
                        </p>
                        <p className="mt-1 text-[10px] text-[#8b9790]">
                          Batch {batch.batch_number}
                        </p>
                      </div>
                      <button
                        aria-label={`Remove ${batch.medicine_name} batch ${batch.batch_number}`}
                        className="rounded-lg p-1.5 text-[#99a39d] hover:bg-red-50 hover:text-red-600"
                        disabled={Boolean(pendingSubmission)}
                        onClick={() =>
                          setCart((current) => {
                            const next = { ...current };
                            delete next[batch.id];
                            return next;
                          })
                        }
                        type="button"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-[10px] text-[#65736b]">
                        Qty
                        <input
                          className="h-8 w-16 rounded-lg border border-[#dfe7e2] px-2 text-center text-xs outline-none focus:border-[#07875d]"
                          disabled={Boolean(pendingSubmission)}
                          max={batch.available_quantity}
                          min={1}
                          onChange={(event) => {
                            const value = Number(event.target.value);
                            if (Number.isFinite(value)) updateQuantity(batch.id, value);
                          }}
                          type="number"
                          value={quantity}
                        />
                      </label>
                      <span className="text-xs font-semibold text-[#34443a]">
                        {formatCurrency(quantity * batch.purchase_price, currencyCode)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex min-h-32 flex-col items-center justify-center rounded-xl border border-dashed border-[#dfe7e2] text-center">
                <p className="text-xs font-medium text-[#627168]">No batches selected</p>
                <p className="mt-1 text-[10px] text-[#95a098]">
                  Add one or more supplier batches.
                </p>
              </div>
            )}

            <div className="mt-4 flex justify-between border-t border-[#edf1ee] pt-4 text-sm font-semibold text-[#293b30]">
              <span>Debit note total</span>
              <span>{formatCurrency(totalAmount, currencyCode)}</span>
            </div>
            <Button
              className="mt-4 h-11 w-full"
              disabled={!lines.length || !reason || processing}
              onClick={confirmReturn}
              type="button"
            >
              {processing ? (
                "Processing return..."
              ) : pendingSubmission ? (
                "Retry return safely"
              ) : (
                <>
                  <Check className="size-4" />
                  Confirm supplier return
                </>
              )}
            </Button>
            <div className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-[#8b9790]">
              <ShieldCheck className="size-3.5 text-[#07875d]" />
              Batch stock and debit totals update atomically.
            </div>
          </CardContent>
        </Card>
      </div>

      {document && (
        <ReturnDocument
          data={document}
          kind="debit"
          onClose={() => setDocument(null)}
        />
      )}
    </>
  );
}
