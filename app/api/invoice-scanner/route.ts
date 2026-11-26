import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { extractSupplierInvoice } from "@/lib/invoices/gemini";
import { requireAdminContext } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const bucket = "supplier-invoices";
const maximumFileSize = 12 * 1024 * 1024;
const allowedTypes = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["pdf", "application/pdf"],
]);

async function readLimitedFormData(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    return { formData: null, tooLarge: false };
  }
  const reader = request.body?.getReader();
  if (!reader) return { formData: null, tooLarge: false };

  const chunks: Uint8Array[] = [];
  let totalSize = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalSize += value.byteLength;
      if (totalSize > maximumFileSize + 128 * 1024) {
        await reader.cancel();
        return { formData: null, tooLarge: true };
      }
      chunks.push(value);
    }

    const bodyBytes = new Uint8Array(totalSize);
    let offset = 0;
    for (const chunk of chunks) {
      bodyBytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const body = new Blob([bodyBytes.buffer]);
    const formData = await new Response(body, {
      headers: { "content-type": contentType },
    }).formData();
    return { formData, tooLarge: false };
  } catch {
    return { formData: null, tooLarge: false };
  }
}

function isValidSignature(bytes: Uint8Array, mimeType: string) {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return (
    mimeType === "application/pdf" &&
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function safeFilename(value: string) {
  const basename = value.split(/[\\/]/).pop() ?? "";
  return basename.replace(/[^\w.() -]/g, "_").slice(0, 200) || "invoice";
}

export async function POST(request: NextRequest) {
  const context = await requireAdminContext();
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maximumFileSize + 128 * 1024) {
    return NextResponse.json(
      { error: "Invoice files must be 12 MB or smaller." },
      { status: 413 },
    );
  }

  const { formData, tooLarge } = await readLimitedFormData(request);
  if (tooLarge) {
    return NextResponse.json(
      { error: "Invoice files must be 12 MB or smaller." },
      { status: 413 },
    );
  }
  if (!formData) {
    return NextResponse.json({ error: "Upload a valid invoice file." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose an invoice file to upload." }, { status: 400 });
  }
  if (file.size > maximumFileSize) {
    return NextResponse.json(
      { error: "Invoice files must be 12 MB or smaller." },
      { status: 413 },
    );
  }

  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  const mimeType = allowedTypes.get(extension);
  if (!mimeType) {
    return NextResponse.json(
      { error: "Upload a JPG, JPEG, PNG, or PDF invoice." },
      { status: 415 },
    );
  }
  const allowedDeclaredTypes =
    mimeType === "image/jpeg" ? ["image/jpeg", "image/jpg"] : [mimeType];
  if (file.type && !allowedDeclaredTypes.includes(file.type)) {
    return NextResponse.json(
      { error: "The file extension and file type do not match." },
      { status: 415 },
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isValidSignature(bytes, mimeType)) {
    return NextResponse.json(
      { error: "The uploaded file does not have a valid supported file signature." },
      { status: 415 },
    );
  }

  const scanId = randomUUID();
  const storagePath = `${context.pharmacy.id}/${scanId}.${extension}`;
  const admin = createSupabaseAdminClient();
  const { error: uploadError } = await admin.storage
    .from(bucket)
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
    });
  if (uploadError) {
    throw new Error(`Unable to store the invoice securely: ${uploadError.message}`);
  }

  let extracted;
  try {
    extracted = await extractSupplierInvoice(bytes, mimeType);
  } catch (error) {
    const { error: cleanupError } = await admin.storage
      .from(bucket)
      .remove([storagePath]);
    if (cleanupError) {
      console.error("Unable to remove a failed invoice upload from private storage.");
    }

    if (
      error instanceof Error &&
      error.message === "GEMINI_API_KEY is not configured on the server."
    ) {
      return NextResponse.json(
        { error: "Gemini is not configured. Set GEMINI_API_KEY on the server." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "Gemini could not extract this invoice. Check the file and try again." },
      { status: 502 },
    );
  }

  const { error: scanError } = await context.supabase.from("invoice_scans").insert({
    id: scanId,
    pharmacy_id: context.pharmacy.id,
    uploaded_by: context.user.id,
    storage_path: storagePath,
    original_filename: safeFilename(file.name),
    mime_type: mimeType,
    extracted_data: extracted,
  });
  if (scanError) {
    const { error: cleanupError } = await admin.storage
      .from(bucket)
      .remove([storagePath]);
    if (cleanupError) {
      console.error("Unable to remove an invoice upload after its scan record failed.");
    }
    throw new Error(`Unable to save the invoice scan: ${scanError.message}`);
  }

  return NextResponse.json({ scanId, extracted });
}
