import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

/**
 * DESIGN.md inputs: surface-2 fill, control-border, cut-sm. An <input> cannot carry the cut-corner border itself, so
 * it sits inside a cut-corner span; the outer wrapper carries the focus glow. Focus turns the border grey; an error
 * (aria-invalid) turns it danger.
 */
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <span className="cut-host flex w-full [--glow:var(--grey)] has-[input[aria-invalid=true]]:[--glow:var(--danger)]">
      <span className="cut-sm flex w-full [--cut-fill:var(--surface-2)] [--cut-border:var(--control-border)] has-[input:focus]:[--cut-border:var(--grey)] has-[input[aria-invalid=true]]:[--cut-border:var(--danger)] has-[input:disabled]:opacity-50">
        <InputPrimitive
          type={type}
          data-slot="input"
          className={cn(
            "min-h-11 w-full min-w-0 bg-transparent px-3 py-2 font-sans text-base text-text outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
            className
          )}
          {...props}
        />
      </span>
    </span>
  )
}

export { Input }
