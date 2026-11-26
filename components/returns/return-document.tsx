"use client";

import { useState } from "react";
import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format-currency";

export type ReturnDocumentData = {
  pharmacyName: string;
  locationName: string;
  locationAddress: string | null;
  locationPhone: string | null;
  returnNumber: string;
  createdAt: string;
  timeZone: string;
  currencyCode: string;
  totalAmount: number;
  cashierName: string;
  partyLabel: string;
  partyName: string;
  reason: string | null;
  originalInvoice: string | null;
  paymentMethod: string | null;
  items: {
    medicineName: string;
    batchNumber: string;
    quantity: number;
    unitPrice: number;
    discountAmount: number;
    taxAmount: number;
    lineTotal: number;
  }[];
};

function formatDocumentDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

export function ReturnDocument({
  data,
  kind,
  onClose,
}: {
  data: ReturnDocumentData;
  kind: "credit" | "debit";
  onClose: () => void;
}) {
  const [paperSize, setPaperSize] = useState<"thermal" | "a4">("a4");
  const title = kind === "credit" ? "CUSTOMER CREDIT RECEIPT" : "SUPPLIER DEBIT NOTE";

  return (
    <div
      aria-labelledby="return-document-title"
      aria-modal="true"
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-[#10231b]/55 p-3 sm:p-6"
      role="dialog"
    >
      <div className="my-auto w-full max-w-[820px] rounded-2xl bg-white shadow-2xl">
        <div className="return-document-controls flex flex-wrap items-center justify-between gap-3 border-b border-[#e8eeea] p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold text-[#26392e]" id="return-document-title">
              {kind === "credit" ? "Return confirmed" : "Supplier return confirmed"}
            </h2>
            <p className="mt-1 text-xs text-[#7b8981]">{data.returnNumber}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              className="h-9"
              onClick={() => setPaperSize("thermal")}
              type="button"
              variant={paperSize === "thermal" ? "default" : "outline"}
            >
              Thermal
            </Button>
            <Button
              className="h-9"
              onClick={() => setPaperSize("a4")}
              type="button"
              variant={paperSize === "a4" ? "default" : "outline"}
            >
              A4
            </Button>
            <Button
              className="h-9"
              onClick={() => window.print()}
              type="button"
              variant="outline"
            >
              <Printer className="size-4" />
              Print
            </Button>
            <Button
              aria-label="Close return document"
              className="size-9"
              onClick={onClose}
              size="icon"
              type="button"
              variant="ghost"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>
        <div className="max-h-[75vh] overflow-auto bg-[#f5f7f6] p-4 sm:p-6">
          <div className={`receipt-print-root receipt-${paperSize}`}>
            <div className="text-center text-black">
              <h3 className="text-xl font-bold tracking-tight">{data.pharmacyName}</h3>
              <p className="mt-1 text-sm font-semibold">{title}</p>
              <p className="mt-3 text-xs">
                <strong>Return number:</strong> {data.returnNumber}
              </p>
              <p className="mt-1 text-xs">{data.locationName}</p>
              {data.locationAddress && (
                <p className="mt-1 text-xs">{data.locationAddress}</p>
              )}
              {data.locationPhone && <p className="mt-1 text-xs">{data.locationPhone}</p>}
              <p className="mt-1 text-xs">
                <strong>Date:</strong> {formatDocumentDate(data.createdAt, data.timeZone)}
              </p>
              <p className="mt-1 text-xs">
                <strong>Processed by:</strong> {data.cashierName}
              </p>
              <p className="mt-1 text-xs">
                <strong>{data.partyLabel}:</strong> {data.partyName}
              </p>
              {data.originalInvoice && (
                <p className="mt-1 text-xs">
                  <strong>Original invoice:</strong> {data.originalInvoice}
                </p>
              )}
              {data.paymentMethod && (
                <p className="mt-1 text-xs capitalize">
                  <strong>Refund method:</strong> {data.paymentMethod.replaceAll("_", " ")}
                </p>
              )}
              {data.reason && (
                <p className="mt-1 text-xs">
                  <strong>Reason:</strong> {data.reason.replaceAll("_", " ")}
                </p>
              )}
            </div>
            <div className="my-4 border-t border-dashed border-black" />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-[11px] text-black">
                <thead>
                  <tr className="border-b border-black text-[10px] uppercase">
                    <th className="py-2 pr-2">Medicine / batch</th>
                    <th className="px-2 py-2 text-right">Qty</th>
                    <th className="px-2 py-2 text-right">
                      {kind === "credit" ? "Price" : "Unit cost"}
                    </th>
                    {kind === "credit" && (
                      <>
                        <th className="px-2 py-2 text-right">Discount</th>
                        <th className="px-2 py-2 text-right">Tax</th>
                      </>
                    )}
                    <th className="py-2 pl-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item, index) => (
                    <tr
                      className="border-b border-dotted border-[#aeb7b1]"
                      key={`${item.batchNumber}-${index}`}
                    >
                      <td className="py-2 pr-2">
                        <span className="block font-semibold">{item.medicineName}</span>
                        <span className="mt-0.5 block text-[10px]">
                          Batch {item.batchNumber}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right">{item.quantity}</td>
                      <td className="px-2 py-2 text-right">
                        {formatCurrency(item.unitPrice, data.currencyCode)}
                      </td>
                      {kind === "credit" && (
                        <>
                          <td className="px-2 py-2 text-right">
                            {formatCurrency(item.discountAmount, data.currencyCode)}
                          </td>
                          <td className="px-2 py-2 text-right">
                            {formatCurrency(item.taxAmount, data.currencyCode)}
                          </td>
                        </>
                      )}
                      <td className="py-2 pl-2 text-right font-semibold">
                        {formatCurrency(item.lineTotal, data.currencyCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ml-auto mt-4 flex w-full max-w-[260px] justify-between border-t border-black pt-2 text-sm font-bold text-black">
              <span>{kind === "credit" ? "Refund total" : "Debit total"}</span>
              <span>{formatCurrency(data.totalAmount, data.currencyCode)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
