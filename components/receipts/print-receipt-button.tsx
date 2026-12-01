"use client";

import { Printer } from "lucide-react";

export function PrintReceiptButton() {
  return (
    <button
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#e1e8e4] px-3 text-xs font-semibold text-[#34443b]"
      onClick={() => window.print()}
      type="button"
    >
      <Printer className="size-4" />
      Print
    </button>
  );
}
