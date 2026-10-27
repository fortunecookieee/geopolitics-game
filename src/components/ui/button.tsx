import type { ComponentProps, MouseEvent } from "react"
import Link from "next/link"
import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/**
 * DESIGN.md section 5 buttons. The button itself is cut-corner (clip-path), so its glow and focus ring live on a
 * wrapper (`cut-host`); `hostGlow` sets the glow colour per variant.
 */
const buttonVariants = cva(
  "cut-sm inline-flex min-h-11 grow shrink-0 items-center justify-center gap-2 font-mono font-medium uppercase tracking-[0.06em] whitespace-nowrap transition-transform outline-none select-none active:translate-y-px disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "[--cut-fill:var(--ice)] [--cut-border:var(--ice)] text-on-fill",
        attack: "[--cut-fill:var(--orange)] [--cut-border:var(--orange)] text-on-fill",
        secondary: "[--cut-fill:transparent] [--cut-border:var(--control-border)] text-silver",
        danger: "[--cut-fill:transparent] [--cut-border:var(--danger)] text-danger",
        ghost: "[--cut-fill:transparent] [--cut-border:transparent] text-ice",
        /* For use on a solid orange or lime block (DESIGN.md 9.9): dark fill, light text. */
        /* Y2K gloss zone only (DESIGN.md 9.7): landing, sign-in, victory/defeat. */
        gloss: "y2k-button",
        dark: "[--cut-fill:var(--on-fill)] [--cut-border:var(--on-fill)] text-text",
      },
      size: {
        default: "px-4 text-sm",
        sm: "px-3 text-xs",
        lg: "px-6 text-sm",
        icon: "size-11 px-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

type Variant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>

const hostGlow: Record<Variant, string> = {
  default: "[--glow:var(--ice)]",
  attack: "[--glow:var(--orange)]",
  secondary: "[--glow:var(--silver)]",
  danger: "[--glow:var(--danger)]",
  ghost: "[--glow:var(--ice)]",
  gloss: "[--glow:var(--btn-blue-top)]",
  dark: "[--glow:var(--on-fill)]",
}

function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  children,
  disabled,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    /** Label becomes WORKING… with a block spinner; the button keeps its width and ignores clicks. */
    loading?: boolean
  }) {
  const v = variant ?? "default"
  return (
    <span className={cn("cut-host", hostGlow[v], "data-[loading=true]:cursor-progress")} data-loading={loading}>
      <ButtonPrimitive
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={disabled}
        aria-busy={loading || undefined}
        {...props}
        {...(loading ? { "aria-disabled": true, onClick: (event: MouseEvent) => event.preventDefault() } : {})}
      >
        {loading ? (
          <>
            <span className="spinner-block" aria-hidden="true" />
            WORKING…
          </>
        ) : (
          children
        )}
      </ButtonPrimitive>
    </span>
  )
}

/** A link that looks like a button (same shapes, glow and focus ring). */
function ButtonLink({
  className,
  variant = "default",
  size = "default",
  ...props
}: ComponentProps<typeof Link> & VariantProps<typeof buttonVariants>) {
  return (
    <span className={cn("cut-host", hostGlow[variant ?? "default"])}>
      <Link data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
    </span>
  )
}

export { Button, ButtonLink, buttonVariants }
