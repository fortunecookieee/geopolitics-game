"use client"

import * as React from "react"
import { cn } from "cn"

/** A section label in the DESIGN.md h3 style: mono, uppercase, letter-spaced. */
function Label({ className, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "t-h3 flex items-center gap-2 leading-none text-silver select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
}

export { Label }
