import type { ReactNode } from "react";
import { cn } from "cn";

/**
 * The two overlay layers of a metal panel (DESIGN.md 9.13): the drifting sheen and the pointer glare. Decorative and
 * absolutely positioned under the content. Used by MetalPanel and by HudPanel's `metal` option.
 */
export function MetalLayers() {
  return (
    <>
      <span aria-hidden="true" className="metal-sheen" />
      <span aria-hidden="true" className="metal-glare" />
    </>
  );
}

/**
 * A CSS-only metal block (DESIGN.md 9.13): dark brushed graphite with a bevelled edge, a slow sheen and a pointer glare.
 * No WebGL. Keeps the cut corners (`cut` is "md" or "lg"). Text sits directly on it (the brightest it can get is computed
 * and tested). `--i` offsets the sheen so panels do not all sweep together.
 */
export function MetalPanel({ children, className, cut = "md", index = 0 }: { children: ReactNode; className?: string; cut?: "md" | "lg"; index?: number }) {
  return (
    <div className={cn("metal-panel", cut === "lg" ? "cut-lg" : "cut-md", className)} style={{ "--i": index } as React.CSSProperties}>
      <MetalLayers />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
