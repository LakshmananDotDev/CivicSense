import * as React from "react"
import { cn } from "../../lib/utils"

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {}

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <select
        className={cn(
          "h-11 py-2 appearance-none cursor-pointer select-chevron flex w-full rounded-xl border border-slate-300 bg-surface px-4 text-[15px] text-slate-900 shadow-[inset_0_1px_1px_rgb(0_0_0/0.02)] transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 hover:border-slate-400 focus-visible:outline-none focus-visible:border-(--color-accent) focus-visible:ring-4 focus-visible:ring-(--color-accent)/15 disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-slate-50 pr-10",
          className
        )}
        ref={ref}
        {...props}
      >
        {children}
      </select>
    )
  }
)
Select.displayName = "Select"

export { Select }
