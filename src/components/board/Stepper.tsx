/** A − / + control for a number of soldiers (44px buttons). The value is only what the person chose; the server checks it. */
export function Stepper({ label, value, min, max, onChange, disabled }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; disabled?: boolean }) {
  const btn = "cut-sm flex size-11 items-center justify-center font-mono text-lg text-text [--cut-border:var(--control-border)] [--cut-fill:var(--surface-2)] disabled:opacity-40";
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="t-micro uppercase tracking-[0.08em] text-muted-foreground">{label}</span>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} className={btn} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <output aria-live="polite" className="min-w-8 text-center font-mono text-base tabular-nums text-text">
        {value}
      </output>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} className={btn} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
