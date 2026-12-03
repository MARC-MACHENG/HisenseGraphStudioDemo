import * as React from "react";
import { cn } from "@/lib/utils";

const styles: Record<string, string> = {
  default: "bg-[#edf2f5] text-[#44515c] border-[#dce3e8]",
  success: "bg-[#e7f3ec] text-[#16764e] border-[#c8e3d3]",
  warning: "bg-[#fff4d9] text-[#946b00] border-[#f0dfa9]",
  danger: "bg-[#fcebe8] text-[#b63c31] border-[#f0c9c3]",
  info: "bg-[#eaf2f9] text-[#386c91] border-[#d2e1ed]",
  outline: "bg-white text-[#53606b] border-[#d7dee4]"
};

export function Badge({ children, variant = "default", className }: { children: React.ReactNode; variant?: keyof typeof styles; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-semibold leading-4", styles[variant], className)}>{children}</span>;
}
