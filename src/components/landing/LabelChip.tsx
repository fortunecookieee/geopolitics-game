import type { ReactNode } from "react";

/**
 * A small label on a black chip (DESIGN.md 9.13, 9.28): near-white on its own black fill, so it reads on the metal surfaces. Orange is kept
 * for the hero's one primary button.
 */
export function LabelChip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={["cut-sm inline-block px-2 py-0.5 font-mono text-sm uppercase tracking-[0.08em] text-text [--cut-border:var(--line-strong)] [--cut-fill:var(--bg)]", className]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}
