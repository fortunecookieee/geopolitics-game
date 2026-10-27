import { useId, type ReactNode } from "react";
import { cn } from "cn";

/**
 * DESIGN.md 9.2: a panel with corner ticks and a small boxed label tag sitting on the top border.
 * The tag is a sibling of the clipped panel (clip-path would cut it off otherwise) and names the panel for screen readers.
 * `glass` is the light frosted panel of the Y2K gloss zone (navy text); `flat` leaves the scanlines off a dark panel.
 */
export function HudPanel({
  label,
  status,
  children,
  className,
  glass,
  flat,
}: {
  label: string;
  status?: ReactNode;
  children: ReactNode;
  className?: string;
  glass?: boolean;
  flat?: boolean;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("relative mt-3", className)}>
      <span
        id={id}
        className={cn(
          "cut-sm t-micro absolute -top-3 left-4 z-10 px-2 py-0.5 uppercase tracking-[0.08em]",
          glass ? "text-navy [--cut-border:var(--navy)] [--cut-fill:var(--cloud)]" : "text-ice [--cut-border:var(--ice)] [--cut-fill:var(--bg)]",
        )}
      >
        {label}
      </span>
      <div className={cn("hud-panel cut-md h-full p-4 pt-6 md:p-6 md:pt-7", glass ? "y2k-glass" : !flat && "scanlines")}>
        {(["tl", "tr", "bl", "br"] as const).map((c) => (
          <span key={c} aria-hidden="true" data-corner={c} className={cn("hud-tick", glass && "[--tick:var(--navy)]")} />
        ))}
        <div className="relative">{children}</div>
        {status ? <div className={cn("relative mt-4 border-t pt-3", glass ? "border-glass-shade" : "border-line")}>{status}</div> : null}
      </div>
    </section>
  );
}
