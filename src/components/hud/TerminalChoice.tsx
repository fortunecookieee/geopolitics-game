import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "cn";

/**
 * DESIGN.md 9.5: a bordered option with a leading ">" marker. A link when it has an href, otherwise a button.
 * The primary choice has a phosphor border. Hover and focus turn the marker into a block, the border full phosphor and the neon glow spreads.
 */
type Common = { primary?: boolean; selected?: boolean; /** Only as wide as its text (for a wrapping row of choices) instead of the full width. */ compact?: boolean; children: ReactNode; className?: string };

const base =
  "terminal-choice cut-sm flex min-h-11 items-center gap-3 px-4 py-2 text-left font-mono text-sm font-medium uppercase tracking-[0.06em] text-text outline-none [--cut-fill:var(--surface-2)] hover:[--cut-border:var(--phosphor)] focus-visible:[--cut-border:var(--phosphor)]";

export function TerminalChoice(props: Common & ({ href: string } & Omit<ComponentProps<typeof Link>, "className" | "children">)): ReactNode;
export function TerminalChoice(props: Common & ({ href?: undefined } & Omit<ComponentProps<"button">, "className" | "children">)): ReactNode;
export function TerminalChoice({ primary, selected, compact, children, className, ...rest }: Common & Record<string, unknown>) {
  const cls = cn(
    base,
    compact ? "w-auto" : "w-full",
    primary ? "[--cut-border:var(--phosphor)]" : "[--cut-border:var(--control-border)]",
    selected && "[--cut-border:var(--phosphor)]",
    className,
  );
  const inner = (
    <>
      <span aria-hidden="true" className="choice-marker" />
      <span className="grow">{children}</span>
      {selected && !compact ? <span className="t-micro text-phosphor">SELECTED</span> : null}
    </>
  );
  return (
    <span className={cn("cut-host", compact ? "w-auto" : "w-full")}>
      {typeof rest.href === "string" ? (
        <Link {...(rest as unknown as ComponentProps<typeof Link>)} className={cls}>
          {inner}
        </Link>
      ) : (
        <button type="button" aria-pressed={selected} {...(rest as unknown as ComponentProps<"button">)} className={cls}>
          {inner}
        </button>
      )}
    </span>
  );
}
