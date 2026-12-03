import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f8a58] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        default: "bg-[#007a53] text-white hover:bg-[#006846] shadow-sm",
        secondary: "border border-[#d6dce2] bg-white text-[#303841] hover:bg-[#f4f6f8]",
        outline: "border border-[#cbd3da] bg-transparent text-[#303841] hover:bg-[#f2f5f7]",
        ghost: "text-[#53606b] hover:bg-[#eef2f4] hover:text-[#202a32]",
        danger: "bg-[#b83d32] text-white hover:bg-[#a53228]",
        soft: "bg-[#e8f3ed] text-[#08764f] hover:bg-[#dceee4]"
      },
      size: {
        default: "h-9 px-3.5",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-4",
        icon: "h-9 w-9 p-0"
      }
    },
    defaultVariants: { variant: "default", size: "default" }
  }
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  )
);
Button.displayName = "Button";
