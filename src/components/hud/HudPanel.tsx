import { useId, type ReactNode } from "react";
import { cn } from "cn";
import { MetalLayers } from "@/components/hud/MetalPanel";

/**
 * DESIGN.md 9.2: a scanlined panel with corner ticks and a small boxed label tag sitting on the top border.
 * The tag is a sibling of the clipped panel (clip-path would cut it off otherwise) and names the panel for screen readers.
 * `metal` (opt-in, the landing page and footer; DESIGN.md 9.13) gives the panel the CSS metal surface: graphite, a bevelled
 * edge, a slow sheen and a pointer glare. Without it the panel is the flat dark one (game screens decide later).
 */
export function HudPanel({
  label,
  status,
  children,
  className,
  metal,
  index,
}: {
  label: string;
  status?: ReactNode;
  children: ReactNode;
  className?: string;
  metal?: boolean;
  /** Offsets the sheen so metal panels do not all sweep together. */
  index?: number;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("relative mt-3", className)}>
      {/* The tag sits in an unclipped host so a page can make it glow (`tag-glow`); the cut shape itself clips. */}
      <span className="hud-tag-host absolute -top-3 left-4 z-10">
        <span
          id={id}
          className="hud-tag cut-sm t-micro block px-2 py-0.5 uppercase tracking-[0.08em] text-[var(--tag,var(--phosphor))] [--cut-border:var(--tag,var(--phosphor))] [--cut-fill:var(--bg)]"
        >
          {label}
        </span>
      </span>
      <div className={cn("hud-panel cut-md scanlines h-full p-4 pt-6 md:p-6 md:pt-7", metal && "metal-panel")} style={metal ? ({ "--i": index ?? 0 } as React.CSSProperties) : undefined}>
        {metal ? <MetalLayers /> : null}
        {(["tl", "tr", "bl", "br"] as const).map((c) => (
          <span key={c} aria-hidden="true" data-corner={c} className="hud-tick" />
        ))}
        <div className="relative">{children}</div>
        {status ? <div className="relative mt-4 border-t border-line-strong pt-3">{status}</div> : null}
      </div>
    </section>
  );
}
