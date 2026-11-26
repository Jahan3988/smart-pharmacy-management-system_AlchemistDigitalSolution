"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronRight,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  processCustomerReturnAction,
  searchCustomerReturnInvoicesAction,
  type PaymentMethod,
  type ReturnableSale,
  type ReturnableSaleItem,
} from "@/app/customer-returns/actions";
import { ReturnDocument, type ReturnDocumentData } from "@/components/returns/return-document";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "@/lib/format-currency";

type SelectedLine = { quantity: number; restock: boolean };
const paymentMethods: readonly PaymentMethod[] = [
  "cash",
  "card",
  "bank_transfer",
  "mobile",
  "other",
];

const errorMessages: Record<string, string> = {
  "invalid-return": "Select at least one purchased medicine and enter valid quantities.",
  "duplicate-return-line": "Each purchased medicine can only appear once per return.",
  "quantity-exceeded":
    "The return quantity exceeds the amount not yet refunded. Refresh the invoice and try again.",
  "expired-restock":
    "Expired medicine cannot be returned to available stock. The refund was not processed.",
  "sale-unavailable": "This completed invoice is no longer available for return.",
  "sale-item-unavailable": "One of the selected items no longer belongs to this invoice.",
};

function isPaymentMethod(value: string): value is PaymentMethod {
  return paymentMethods.some((method) => method === value);
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function calculateRefund(item: ReturnableSaleItem, quantity: number) {
  const quantityBefore = item.returnedQuantity;
  const quantityAfter = quantityBefore + quantity;
  const discountBefore = roundMoney(
    item.lineDiscountAmount * quantityBefore / item.soldQuantity,
  );
  const discountAfter = roundMoney(
    item.lineDiscountAmount * quantityAfter / item.soldQuantity,
  );
  const taxBefore = roundMoney(
    item.lineTaxAmount * quantityBefore / item.soldQuantity,
  );
  const taxAfter = roundMoney(
    item.lineTaxAmount * quantityAfter / item.soldQuantity,
  );
  const discount = roundMoney(discountAfter - discountBefore);
  const tax = roundMoney(taxAfter - taxBefore);
  return {
    gross: roundMoney(item.unitPrice * quantity),
    discount,
    tax,
    total: roundMoney(item.unitPrice * quantity - discount + tax),
  };
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function CustomerReturns({
  currencyCode,
}: {
  currencyCode: string;
}) {
  const [invoice, setInvoice] = useState("");
  const [sales, setSales] = useState<ReturnableSale[]>([]);
  const [selectedSale, setSelectedSale] = useState<ReturnableSale | null>(null);
  const [selectedLines, setSelectedLines] = useState<Record<string, SelectedLine>>({});
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>("cash");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [returnError, setReturnError] = useState("");
  const [processing, setProcessing] = useState(false);
  const [pendingSubmission, setPendingSubmission] =
    useState<Parameters<typeof processCustomerReturnAction>[0] | null>(null);
  const [document, setDocument] = useState<ReturnDocumentData | null>(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    const timeout = window.setTimeout(async () => {
      const searchTerm = invoice.trim();
      if (!searchTerm) {
        setSales([]);
        setSelectedSale(null);
        setSelectedLines({});
        setSearchError("");
        return;
      }
      setLoading(true);
      setSearchError("");
      try {
        const result = await searchCustomerReturnInvoicesAction({
          invoice: searchTerm,
        });
        if (!active) return;
        setSales(result);
      } catch (error) {
        if (!active) return;
        setSearchError(
          error instanceof Error ? error.message : "Unable to search invoices.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [invoice, refresh]);

  const selectedItems = useMemo(
    () =>
      (selectedSale?.items ?? []).flatMap((item) => {
        const selection = selectedLines[item.saleItemId];
        if (!selection?.quantity) return [];
        return [{ item, selection, refund: calculateRefund(item, selection.quantity) }];
      }),
    [selectedLines, selectedSale],
  );
  const refundTotal = selectedItems.reduce(
    (total, line) => total + line.refund.total,
    0,
  );
  const subtotal = selectedItems.reduce(
    (total, line) => total + line.refund.gross,
    0,
  );
  const discountTotal = selectedItems.reduce(
    (total, line) => total + line.refund.discount,
    0,
  );
  const taxTotal = selectedItems.reduce(
    (total, line) => total + line.refund.tax,
    0,
  );
  const returnCurrency = selectedSale?.currencyCode ?? currencyCode;
  const locked = processing || pendingSubmission !== null;

  function chooseSale(sale: ReturnableSale) {
    if (pendingSubmission) return;
    setSelectedSale(sale);
    setSelectedLines(
      Object.fromEntries(
        sale.items.map((item) => [
          item.saleItemId,
          { quantity: 0, restock: item.restockAllowed },
        ]),
      ),
    );
    setRefundMethod(sale.paymentMethod);
    setReturnError("");
  }

  function updateLine(
    item: ReturnableSaleItem,
    update: Partial<SelectedLine>,
  ) {
    setSelectedLines((current) => ({
      ...current,
      [item.saleItemId]: {
        quantity: current[item.saleItemId]?.quantity ?? 0,
        restock: current[item.saleItemId]?.restock ?? item.restockAllowed,
        ...update,
      },
    }));
  }

  async function confirmReturn() {
    if (!selectedSale || !selectedItems.length || processing) return;
    setProcessing(true);
    setReturnError("");
    const submission = pendingSubmission ?? {
      saleId: selectedSale.id,
      refundMethod,
      idempotencyKey: crypto.randomUUID(),
      reason,
      items: selectedItems.map(({ item, selection }) => ({
        saleItemId: item.saleItemId,
        quantity: selection.quantity,
        restock: selection.restock,
      })),
    };
    if (!pendingSubmission) setPendingSubmission(submission);

    try {
      const result = await processCustomerReturnAction(submission);
      if (!result.success) {
        setReturnError(errorMessages[result.error] ?? "Unable to process this return.");
        setPendingSubmission(null);
        return;
      }
      setDocument(result.document);
      setSelectedSale(null);
      setSelectedLines({});
      setPendingSubmission(null);
      setRefresh((value) => value + 1);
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

  return (
    <>
      <div className="mb-6">
        <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">
          Customer returns
        </h1>
        <p className="mt-1.5 text-sm text-[#7b8981]">
          Find the original invoice, verify remaining quantities, and issue a credit receipt.
        </p>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(440px,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Find original invoice</CardTitle>
            <p className="text-xs text-[#8b9790]">
              Cashiers see their sales; administrators can search all pharmacy invoices.
            </p>
          </CardHeader>
          <CardContent>
            <label className="relative block">
              <span className="sr-only">Search by invoice number</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#97a39b]" />
              <input
                autoComplete="off"
                className="h-11 w-full rounded-xl border border-[#dfe7e2] bg-white pl-9 pr-3 text-sm outline-none focus:border-[#07875d]"
                disabled={Boolean(pendingSubmission)}
                maxLength={100}
                onChange={(event) => {
                  setInvoice(event.target.value);
                  setSelectedSale(null);
                  setSelectedLines({});
                  setReturnError("");
                }}
                placeholder="Enter invoice number, e.g. MF-20261124-00000001"
                value={invoice}
              />
            </label>
            {searchError && (
              <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
                {searchError}
              </p>
            )}
            {loading && (
              <p className="py-8 text-center text-xs text-[#849189]">
                Searching invoices...
              </p>
            )}
            {!loading && invoice.trim() && !searchError && (
              <div className="mt-4 divide-y divide-[#edf1ee]">
                {sales.map((sale) => (
                  <button
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left transition hover:bg-[#f5f9f6] ${
                      selectedSale?.id === sale.id ? "bg-[#eef8f1]" : ""
                    }`}
                    disabled={Boolean(pendingSubmission)}
                    key={sale.id}
                    onClick={() => chooseSale(sale)}
                    type="button"
                  >
                    <span>
                      <span className="block text-xs font-semibold text-[#33443a]">
                        {sale.invoiceNumber}
                      </span>
                      <span className="mt-1 block text-[10px] capitalize text-[#89958e]">
                        {formatDate(sale.createdAt)} · {sale.paymentMethod.replaceAll("_", " ")}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#415249]">
                        {formatCurrency(sale.totalAmount, sale.currencyCode)}
                      </span>
                      <ChevronRight className="size-4 text-[#9ba69f]" />
                    </span>
                  </button>
                ))}
                {!sales.length && (
                  <p className="py-8 text-center text-xs text-[#849189]">
                    No completed invoices with returnable items matched.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              {selectedSale ? `Items on ${selectedSale.invoiceNumber}` : "Select purchased items"}
            </CardTitle>
            <p className="text-xs text-[#8b9790]">
              Each quantity is checked against previous refunds at confirmation.
            </p>
          </CardHeader>
          <CardContent>
            {selectedSale ? (
              <>
                <div className="max-h-[440px] divide-y divide-[#edf1ee] overflow-auto">
                  {selectedSale.items.map((item) => {
                    const selection = selectedLines[item.saleItemId] ?? {
                      quantity: 0,
                      restock: item.restockAllowed,
                    };
                    const estimate = calculateRefund(item, selection.quantity);
                    return (
                      <div className="py-3 first:pt-1" key={item.saleItemId}>
                        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#34443a]">
                              {item.medicineName}
                            </p>
                            <p className="mt-1 text-[10px] text-[#8b9790]">
                              Batch {item.batchNumber} · Sold {item.soldQuantity} · Already
                              returned {item.returnedQuantity} · Returnable{" "}
                              {item.returnableQuantity}
                            </p>
                            <p className="mt-1 text-[10px] text-[#8b9790]">
                              Expiry {item.expiryDate} ·{" "}
                              {formatCurrency(item.unitPrice, selectedSale.currencyCode)} per unit
                            </p>
                          </div>
                          <label className="flex shrink-0 items-center gap-2 text-[10px] font-medium text-[#718078]">
                            Return qty
                            <input
                              className="h-9 w-20 rounded-lg border border-[#dfe7e2] px-2 text-center text-sm text-[#33443a] outline-none focus:border-[#07875d]"
                              disabled={locked}
                              max={item.returnableQuantity}
                              min={0}
                              onChange={(event) => {
                                const value = Number(event.target.value);
                                if (Number.isFinite(value)) {
                                  updateLine(item, {
                                    quantity: Math.min(
                                      item.returnableQuantity,
                                      Math.max(0, Math.floor(value)),
                                    ),
                                  });
                                }
                              }}
                              type="number"
                              value={selection.quantity || ""}
                            />
                          </label>
                        </div>
                        {selection.quantity > 0 && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            {item.restockAllowed ? (
                              <label className="flex items-center gap-2 text-[10px] text-[#65736b]">
                                <input
                                  checked={selection.restock}
                                  disabled={locked}
                                  onChange={(event) =>
                                    updateLine(item, { restock: event.target.checked })
                                  }
                                  type="checkbox"
                                />
                                Restock into original batch
                              </label>
                            ) : (
                              <span className="text-[10px] font-medium text-amber-700">
                                Expired batch — refund only, cannot be restocked
                              </span>
                            )}
                            <span className="text-xs font-semibold text-[#34443a]">
                              Refund {formatCurrency(estimate.total, selectedSale.currencyCode)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 grid gap-3 border-t border-[#edf1ee] pt-4 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-[#58675e]">
                    Refund method
                    <select
                      className="h-10 rounded-xl border border-[#dfe7e2] bg-white px-3 text-sm outline-none focus:border-[#07875d]"
                      disabled={locked}
                      onChange={(event) => {
                        if (isPaymentMethod(event.target.value)) {
                          setRefundMethod(event.target.value);
                        }
                      }}
                      value={refundMethod}
                    >
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="mobile">Mobile payment</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-xs font-medium text-[#58675e]">
                    Return note (optional)
                    <input
                      className="h-10 rounded-xl border border-[#dfe7e2] px-3 text-sm outline-none focus:border-[#07875d]"
                      disabled={locked}
                      maxLength={500}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Reason or note"
                      value={reason}
                    />
                  </label>
                </div>

                <dl className="mt-4 space-y-2 border-t border-[#edf1ee] pt-4 text-xs">
                  <div className="flex justify-between text-[#758179]">
                    <dt>Returned subtotal</dt>
                    <dd>{formatCurrency(subtotal, returnCurrency)}</dd>
                  </div>
                  <div className="flex justify-between text-[#758179]">
                    <dt>Original discount allocated</dt>
                    <dd>−{formatCurrency(discountTotal, returnCurrency)}</dd>
                  </div>
                  <div className="flex justify-between text-[#758179]">
                    <dt>Tax refunded</dt>
                    <dd>{formatCurrency(taxTotal, returnCurrency)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[#edf1ee] pt-3 text-sm font-semibold text-[#293b30]">
                    <dt>Refund total</dt>
                    <dd>{formatCurrency(refundTotal, returnCurrency)}</dd>
                  </div>
                </dl>
                {returnError && (
                  <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs leading-5 text-red-800" role="alert">
                    {errorMessages[returnError] ?? returnError}
                  </p>
                )}
                <Button
                  className="mt-4 h-11 w-full"
                  disabled={!selectedItems.length || processing}
                  onClick={confirmReturn}
                  type="button"
                >
                  {processing ? (
                    "Confirming return..."
                  ) : pendingSubmission ? (
                    "Retry return safely"
                  ) : (
                    <>
                      <Check className="size-4" />
                      Confirm customer return
                    </>
                  )}
                </Button>
                <div className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-[#8b9790]">
                  <ShieldCheck className="size-3.5 text-[#07875d]" />
                  Duplicate and excess refunds are blocked atomically.
                </div>
              </>
            ) : (
              <div className="flex min-h-64 flex-col items-center justify-center text-center">
                <AlertCircle className="size-7 text-[#aeb9b1]" />
                <p className="mt-3 text-sm font-medium text-[#536159]">
                  Choose an invoice to review
                </p>
                <p className="mt-1 max-w-xs text-xs leading-5 text-[#8b9790]">
                  Search the original invoice, then select the purchased items and quantities to refund.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {document && (
        <ReturnDocument
          data={document}
          kind="credit"
          onClose={() => {
            setDocument(null);
            setRefresh((value) => value + 1);
          }}
        />
      )}
    </>
  );
}
