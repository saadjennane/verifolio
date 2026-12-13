import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive transition-[color,box-shadow] overflow-hidden",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary:
          "border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
        destructive:
          "border-transparent bg-destructive text-white [a&]:hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        outline:
          "text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        // Tonalités de statut (lib/constants/statuses.ts) : pastilles pleines
        draft: "border-transparent bg-[#c4c7d4] font-semibold text-[#1f2024]",
        sent: "border-transparent bg-[#0067d6] font-semibold text-white",
        progress: "border-transparent bg-[#fdab3d] font-semibold text-[#1f2024]",
        delivered: "border-transparent bg-[#00a9a5] font-semibold text-[#1f2024]",
        internal: "border-transparent bg-[#8e4bd0] font-semibold text-white",
        done: "border-transparent bg-[#00c875] font-semibold text-[#1f2024]",
        late: "border-transparent bg-[#d1304a] font-semibold text-white",
        closed: "border-transparent bg-[#676879] font-semibold text-white",
        // Anciens noms, alignés sur les tonalités
        gray: "border-transparent bg-[#c4c7d4] font-semibold text-[#1f2024]",
        blue: "border-transparent bg-[#0067d6] font-semibold text-white",
        green: "border-transparent bg-[#00c875] font-semibold text-[#1f2024]",
        success: "border-transparent bg-[#00c875] font-semibold text-[#1f2024]",
        yellow: "border-transparent bg-[#fdab3d] font-semibold text-[#1f2024]",
        orange: "border-transparent bg-[#fdab3d] font-semibold text-[#1f2024]",
        red: "border-transparent bg-[#d1304a] font-semibold text-white",
        purple: "border-transparent bg-[#8e4bd0] font-semibold text-white",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant,
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span"

  return (
    <Comp
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
