import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdminContext } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const bucket = "supplier-invoices";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ scanId: string }> },
) {
  const context = await requireAdminContext();
  const { scanId: rawScanId } = await params;
  const scanId = z.string().uuid().safeParse(rawScanId);
  if (!scanId.success) {
    return NextResponse.json({ error: "Invoice scan not found." }, { status: 404 });
  }

  const { data: scan, error } = await context.supabase
    .from("invoice_scans")
    .select("storage_path")
    .eq("id", scanId.data)
    .eq("pharmacy_id", context.pharmacy.id)
    .maybeSingle();
  if (error) {
    throw new Error(`Unable to load invoice scan: ${error.message}`);
  }
  if (!scan) {
    return NextResponse.json({ error: "Invoice scan not found." }, { status: 404 });
  }

  const { data, error: signedUrlError } = await createSupabaseAdminClient()
    .storage.from(bucket)
    .createSignedUrl(scan.storage_path, 60);
  if (signedUrlError) {
    throw new Error(`Unable to create a private invoice link: ${signedUrlError.message}`);
  }
  const response = NextResponse.redirect(data.signedUrl);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
