const FRAME = "cut-sm [--cut-fill:var(--surface-1)] [--cut-border:var(--line-strong)] px-4 py-3 text-text";
const CHIP = "cut-sm inline-block px-2 py-0.5 font-mono text-xs uppercase tracking-[0.08em] text-text [--cut-border:var(--line-strong)] [--cut-fill:var(--bg)]";
const ACTIONS = ["Reinforce", "Attack", "Transfer", "Conquer"] as const;

/**
 * The row of three small framed boxes under the hero (DESIGN.md 9.28): the shape of the game, the four things a turn is made of
 * (display only: they are list items, not buttons), and a rival talking. Cut corners, thin frames and near-white text on an
 * opaque surface, so contrast never depends on the background. No colour but text and line.
 */
export function HeroStrip() {
  return (
    <div data-testid="hero-strip" className="mx-auto grid max-w-[1280px] gap-3 px-4 pb-12 pt-8 md:grid-cols-3 md:px-6 md:pb-16 lg:px-8">
      <div className={`${FRAME} flex items-center`}>
        <p className="font-mono text-sm uppercase tracking-[0.08em]">10 nations · 9 rivals · hold all ten</p>
      </div>
      <div className={FRAME}>
        <p className="t-micro mb-2 font-mono uppercase tracking-[0.08em] text-muted-foreground">Every turn</p>
        <ul aria-label="Turn actions" className="flex flex-wrap gap-2">
          {ACTIONS.map((a) => (
            <li key={a} className={CHIP}>
              {a}
            </li>
          ))}
        </ul>
      </div>
      <div className={FRAME}>
        <span className={CHIP}>Aggressive rival</span>
        <p className="mt-2 font-mono text-sm tracking-[0.04em]">&ldquo;Your borders look weak.&rdquo;</p>
      </div>
    </div>
  );
}
