import * as React from "react";
import { cn } from "@/lib/utils";
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn("min-h-[88px] w-full rounded-md border border-[#d8dfe4] bg-white px-3 py-2 text-sm text-[#202930] outline-none placeholder:text-[#9aa4ad] focus:border-[#16875d] focus:ring-2 focus:ring-[#16875d]/10 disabled:bg-[#f3f5f6]", className)} {...props} />
));
Textarea.displayName = "Textarea";
