import Link from "next/link";
import { BrainCircuit } from "lucide-react";
import { z } from "zod";
import { InvoiceScanner } from "@/components/invoices/invoice-scanner";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { invoiceExtractionSchema } from "@/lib/invoices/schema";
import { requireAdminContext } from "@/lib/auth";

const errors: Record<string, string> = {
  "invalid-invoice": "Complete the required invoice details and correct all missing or invalid line items.",
  "invalid-price": "MRP must be equal to or higher than the trade price.",
  "invalid-expiry": "Each batch expiry date must be valid and not expired.",
  "duplicate-batch": "A medicine batch is duplicated in this invoice or already exists in inventory.",
  "duplicate-invoice": "An invoice with this number has already been saved for this supplier.",
  "supplier-unavailable": "Choose an active supplier for this pharmacy.",
  "location-unavailable": "Choose an active stock location for this pharmacy.",
  "medicine-unavailable": "One of the selected medicines is inactive or unavailable.",
  "reconcile-first": "Reconcile the invoice against active purchase orders before confirming it.",
  "reconcile-stale": "Purchase order quantities changed. Reconcile this invoice again before confirming.",
  "approve-unmatched": "Explicitly approve unmatched invoice quantities before confirming.",
  "approve-excess": "Review and explicitly approve excess delivery quantities before confirming.",
  "already-confirmed": "This invoice was already confirmed and cannot be processed again.",
};

const successes: Record<string, string> = {
  confirmed: "Invoice confirmed. Verified batches, stock movements, and purchase order receipts were saved.",
};

function pharmacyDate(timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: "year" | "month" | "day") =>
    parts.find((part) => part.type === type)?.value;
  const year = value("year");
  const month = value("month");
  const day = value("day");
  if (!year || !month || !day) {
    throw new Error("Unable to determine the pharmacy's current date.");
  }
  return `${year}-${month}-${day}`;
}

function formatTimestamp(value: string, timeZone: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

export default async function InvoiceScannerPage({
  searchParams,
}: {
  searchParams: Promise<{ scan?: string; error?: string; success?: string }>;
}) {
  const context = await requireAdminContext();
  const params = await searchParams;

  const [
    { data: suppliers, error: suppliersError },
    { data: locations, error: locationsError },
    { data: categories, error: categoriesError },
    { data: medicines, error: medicinesError },
    { data: scans, error: scansError },
  ] = await Promise.all([
    context.supabase
      .from("suppliers")
      .select("id, name")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name"),
    context.supabase
      .from("locations")
      .select("id, name")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name"),
    context.supabase
      .from("categories")
      .select("id, name")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name"),
    context.supabase
      .from("medicines")
      .select("id, name, generic_name")
      .eq("pharmacy_id", context.pharmacy.id)
      .eq("is_active", true)
      .order("name")
      .limit(1000),
    context.supabase
      .from("invoice_scans")
      .select("id, original_filename, status, created_at, supplier_invoice_id")
      .eq("pharmacy_id", context.pharmacy.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  if (suppliersError) throw new Error(`Unable to load suppliers: ${suppliersError.message}`);
  if (locationsError) throw new Error(`Unable to load stock locations: ${locationsError.message}`);
  if (categoriesError) throw new Error(`Unable to load medicine categories: ${categoriesError.message}`);
  if (medicinesError) throw new Error(`Unable to load medicines: ${medicinesError.message}`);
  if (scansError) throw new Error(`Unable to load invoice scans: ${scansError.message}`);

  const parsedScanId = z.string().uuid().safeParse(params.scan);
  let selectedScan: {
    id: string;
    status: string;
    original_filename: string;
    extracted_data: unknown;
  } | null = null;
  if (parsedScanId.success) {
    const { data, error } = await context.supabase
      .from("invoice_scans")
      .select("id, status, original_filename, extracted_data")
      .eq("id", parsedScanId.data)
      .eq("pharmacy_id", context.pharmacy.id)
      .maybeSingle();
    if (error) throw new Error(`Unable to load invoice scan: ${error.message}`);
    selectedScan = data;
  }

  let extraction = null;
  if (selectedScan?.status === "review") {
    const parsedExtraction = invoiceExtractionSchema.safeParse(selectedScan.extracted_data);
    if (!parsedExtraction.success) {
      throw new Error("The saved invoice extraction has an invalid format.");
    }
    extraction = parsedExtraction.data;
  }

  const userName = context.displayName;

  return (
    <AppShell
      role={context.role}
      userName={userName}
      pharmacyName={context.pharmacy.name}
      canSwitchPharmacy={context.memberships.length > 1}
    >
      <main className="mx-auto max-w-[1500px] px-4 py-6 md:px-8 md:py-8">
        <div className="mb-6 text-xs font-medium text-[#89958e]">
          Workspace <span className="mx-2 text-[#c0c9c4]">/</span>
          <span className="text-[#516158]">AI invoice scanner</span>
        </div>
        <div className="mb-6">
          <h1 className="text-[28px] font-semibold tracking-[-0.04em] text-[#1d3026]">AI supplier invoice scanner</h1>
          <p className="mt-1.5 text-sm text-[#7b8981]">
            Scan, review, and confirm supplier invoices for {context.pharmacy.name}.
          </p>
        </div>

        {params.error && errors[params.error] && (
          <p className="mb-5 rounded-xl border border-[#f2d8d5] bg-[#fff4f2] px-3.5 py-3 text-xs text-[#a6473d]" role="alert">
            {errors[params.error]}
          </p>
        )}
        {params.success && successes[params.success] && (
          <p className="mb-5 rounded-xl border border-[#d9eee2] bg-[#f0f8f3] px-3.5 py-3 text-xs text-[#276d4c]" role="status">
            {successes[params.success]}
          </p>
        )}

        <Card className="mb-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BrainCircuit className="size-4 text-[#07875d]" />
              Upload and verify
            </CardTitle>
            <p className="text-xs text-[#8b9790]">
              Gemini suggestions are never posted to stock automatically. Review and confirm the corrected invoice before any inventory changes.
            </p>
          </CardHeader>
          <CardContent>
            {selectedScan?.status === "confirmed" ? (
              <p className="rounded-xl bg-[#f0f8f3] px-4 py-3 text-xs text-[#276d4c]" role="status">
                {selectedScan.original_filename} has already been confirmed. Its stock cannot be added again from this scan.
              </p>
            ) : (
              <InvoiceScanner
                categories={categories ?? []}
                currencyCode={context.pharmacy.currency_code}
                extraction={extraction}
                locations={locations ?? []}
                medicines={medicines ?? []}
                scanId={selectedScan?.id ?? null}
                suppliers={suppliers ?? []}
                today={pharmacyDate(context.pharmacy.time_zone)}
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent invoice scans</CardTitle>
              <p className="mt-1 text-xs text-[#8b9790]">Private invoice files; review scans before confirming.</p>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left">
              <thead>
                <tr className="border-b border-[#edf1ee] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#98a39c]">
                  <th className="pb-3 pr-4">Invoice file</th>
                  <th className="pb-3 pr-4">Uploaded</th>
                  <th className="pb-3 pr-4">Status</th>
                  <th className="pb-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {(scans ?? []).map((scan) => (
                  <tr className="border-b border-[#f0f3f1] last:border-0" key={scan.id}>
                    <td className="py-3.5 pr-4 text-xs font-medium text-[#33443a]">{scan.original_filename}</td>
                    <td className="py-3.5 pr-4 text-xs text-[#59675f]">{formatTimestamp(scan.created_at, context.pharmacy.time_zone)}</td>
                    <td className="py-3.5 pr-4">
                      <Badge tone={scan.status === "confirmed" ? "green" : "amber"}>
                        {scan.status === "confirmed" ? "Confirmed" : "Needs review"}
                      </Badge>
                    </td>
                    <td className="py-3.5">
                      {scan.status === "review" ? (
                        <Link className="text-xs font-semibold text-[#07875d] hover:underline" href={`/invoice-scanner?scan=${scan.id}`}>
                          Review
                        </Link>
                      ) : (
                        <Link className="text-xs font-semibold text-[#07875d] hover:underline" href={`/api/invoice-scanner/${scan.id}/file`} target="_blank">
                          View file
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
                {!scans?.length && (
                  <tr><td className="py-12 text-center text-xs text-[#8b9790]" colSpan={4}>No invoices have been scanned yet.</td></tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </main>
    </AppShell>
  );
}
