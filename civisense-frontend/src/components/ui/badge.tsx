import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "../../lib/utils"

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border border-transparent px-2.5 py-0.5 text-[12px] font-semibold tracking-[-0.005em] whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        default: "bg-slate-900 text-slate-50",
        secondary: "bg-slate-100 text-slate-700",
        destructive: "bg-high text-surface",
        outline: "border-slate-300 text-slate-700",
        priorityHigh: "bg-high/10 text-high-text",
        priorityMedium: "bg-medium/12 text-medium-text",
        priorityLow: "bg-low/12 text-low-text",
        priorityReview: "bg-accent/10 text-accent-text",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
