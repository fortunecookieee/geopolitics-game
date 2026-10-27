import { cn } from "cn";

/**
 * DESIGN.md 9.4: a segmented progress bar. With `value` it shows progress (round or turn); without, it is the
 * indeterminate loading bar (a block stepping across, a fixed half bar under reduced motion).
 * The text value is always shown beside it, like "0% / 100%" in the reference.
 */
export function SegmentedBar({
  value,
  max = 100,
  segments = 12,
  label,
  valueText,
  tone = "phosphor",
}: {
  value?: number;
  max?: number;
  segments?: number;
  label: string;
  valueText?: string;
  tone?: "phosphor" | "grey" | "orange";
}) {
  const indeterminate = value === undefined;
  const filled = indeterminate ? 0 : Math.round((Math.min(Math.max(value, 0), max) / max) * segments);
  const fill = { phosphor: "bg-[var(--bar,var(--phosphor))]", grey: "bg-grey", orange: "bg-orange" }[tone];
  return (
    <div className="flex items-center gap-3">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={indeterminate ? undefined : 0}
        aria-valuemax={indeterminate ? undefined : max}
        aria-valuenow={indeterminate ? undefined : value}
        aria-valuetext={indeterminate ? "Loading" : valueText}
        className="cut-sm flex h-8 min-w-0 grow gap-0.5 p-1.5 [--cut-border:var(--control-border)] [--cut-fill:var(--surface-1)]"
      >
        {Array.from({ length: segments }, (_, i) => (
          <span
            key={i}
            data-testid="segment"
            data-filled={i < filled}
            style={{ "--i": i } as React.CSSProperties}
            className={cn("min-w-0 grow", indeterminate ? "seg-run bg-surface-3" : i < filled ? fill : "bg-surface-3")}
          />
        ))}
      </div>
      <span className="t-micro shrink-0 uppercase tabular-nums text-muted-foreground">{indeterminate ? "LOADING…" : valueText}</span>
    </div>
  );
}
