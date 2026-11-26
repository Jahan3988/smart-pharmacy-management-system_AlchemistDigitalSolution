export type ReconciliationAllocation = {
  purchaseOrderId: string;
  orderNumber: string;
  orderStatus: "submitted" | "partially_received";
  purchaseOrderItemId: string;
  medicineId: string;
  medicineName: string;
  orderedQuantity: number;
  previouslyReceivedQuantity: number;
  remainingQuantity: number;
  allocatedQuantity: number;
  matchType: "id" | "name";
};

export type ReconciliationCandidate = {
  medicineId: string;
  medicineName: string;
  orderNumber: string;
  purchaseOrderItemId: string;
};

export type ReconciledInvoiceItem = {
  resolvedMedicineId: string | null;
  matchType: "id" | "name" | "ambiguous" | "unmatched" | "no-quantity";
  allocations: ReconciliationAllocation[];
  candidates: ReconciliationCandidate[];
  availableQuantity: number;
  allocatedQuantity: number;
  unmatchedQuantity: number;
  excessQuantity: number;
  status: "full" | "partial" | "excess" | "unmatched" | "ambiguous" | "no-quantity";
};

export type InvoiceReconciliation = {
  supplierId: string;
  locationId: string;
  items: ReconciledInvoiceItem[];
};

export function normalizeMedicineName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}
