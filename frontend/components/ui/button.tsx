import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import type { ComponentProps } from "react";
const styles = cva(
  "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none focus-visible:ring-2",
  {
    variants: {
      variant: {
        default: "bg-teal-800 text-white hover:bg-teal-900",
        outline: "border border-stone-200 bg-white hover:bg-stone-100",
        ghost: "hover:bg-stone-100",
      },
      size: { default: "px-4 h-10", icon: "size-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  variant,
  size,
  className,
  ...props
}: ComponentProps<"button"> & VariantProps<typeof styles>) {
  return (
    <button
      data-slot="button"
      className={twMerge(styles({ variant, size }), className)}
      {...props}
    />
  );
}
