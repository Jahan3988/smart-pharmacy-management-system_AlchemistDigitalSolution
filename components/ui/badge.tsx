import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type BadgeTone = "green" | "amber" | "red" | "gray";

const tones: Record<BadgeTone, string> = {
  green: "bg-[#e9f7ef] text-[#168052]",
  amber: "bg-[#fff5df] text-[#a66b08]",
  red: "bg-[#fff0ef] text-[#c7524b]",
  gray: "bg-[#f0f3f1] text-[#65736b]",
};

export function Badge({
  className,
  tone = "gray",
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
