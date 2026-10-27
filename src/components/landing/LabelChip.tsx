import type { ReactNode } from "react";

/**
 * A small amber label on a black chip (DESIGN.md 9.13). Amber text cannot sit on the metal surfaces (3.4:1 at best), so
 * labels on metal are chips with their own black fill (amber on black is 4.9:1), like the panels' label tags.
 */
export function LabelChip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={["cut-sm inline-block px-2 py-0.5 font-mono text-sm uppercase tracking-[0.08em] text-orange [--cut-border:var(--line-strong)] [--cut-fill:var(--bg)]", className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}
