import * as React from "react";
import { cn } from "@/lib/utils";
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn("h-9 w-full rounded-md border border-[#d8dfe4] bg-white px-3 text-sm text-[#202930] outline-none placeholder:text-[#9aa4ad] focus:border-[#16875d] focus:ring-2 focus:ring-[#16875d]/10 disabled:bg-[#f3f5f6]", className)} {...props} />
));
Input.displayName = "Input";
