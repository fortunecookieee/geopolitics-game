type State = "ok" | "working" | "fault";

const DOT: Record<State, string> = { ok: "text-lime", working: "text-orange", fault: "text-danger" };
const MARK: Record<State, string> = { ok: "●", working: "◐", fault: "▲" };

/** A small status line such as "SYS · ONLINE". Always a dot (or shape) plus a word, never colour alone. Only show real state. */
export function StatusLine({ system, word, state = "ok", onLight }: { system: string; word: string; state?: State; onLight?: boolean }) {
  return (
    <p className="t-micro flex items-center gap-2 uppercase tracking-[0.08em] text-muted-foreground">
      <span aria-hidden="true" className={onLight ? "text-navy" : DOT[state]}>
        {MARK[state]}
      </span>
      <span>
        {system} · {word}
      </span>
    </p>
  );
}
