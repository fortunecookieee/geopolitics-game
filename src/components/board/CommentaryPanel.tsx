import { Cursor } from "@/components/hud/Cursor";
import { describeEvent, latestCommentary, type BoardEvent, type Names } from "@/lib/board";

/** The idle and loading lines are terminal lines on the screen (green from 700px wide, as before below it). */
const line = "font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground min-[700px]:text-phosphor";

/**
 * COMMENTARY (DESIGN.md 9.41): the newest commentary text the server has attached to an event, shown as it came (AI-written or the built-in LOG
 * commentator). "Unavailable" is said only when the bounded re-reads found nothing at all. From 700px wide it is drawn as a small retro computer
 * made of CSS: the text is on its dark screen in the green terminal style, with the "AI" tag and the AI-WRITTEN / LOG label inside the screen;
 * the grille, knobs, power light and keyboard strip are decoration (aria-hidden) and do not exist for screen readers. Below 700px it is a plain
 * panel. A long text scrolls inside the screen, and with no commentary yet the screen shows a calm idle line with the slow cursor.
 */
export function CommentaryPanel({ events, names, loading, gone }: { events: readonly BoardEvent[]; names: Names; loading: boolean; gone: boolean }) {
  const latest = latestCommentary(events);
  return (
    <div className="retro-body" data-testid="commentary-frame">
      <div className="retro-bezel">
        <div className="retro-screen flex max-h-56 flex-col gap-2 overflow-y-auto overscroll-contain pr-1 min-[700px]:max-h-60" data-testid="commentary">
          <span className="cut-sm t-micro inline-block self-start px-2 py-0.5 uppercase tracking-[0.08em] text-orange [--cut-border:var(--orange)] [--cut-fill:var(--bg)]">AI</span>
          {latest ? (
            <>
              <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">
                {describeEvent(latest, names)} · {latest.commentarySource === "ai" ? "AI-WRITTEN" : "LOG"}
              </p>
              <p className="text-base text-text min-[700px]:font-mono min-[700px]:text-sm min-[700px]:leading-relaxed min-[700px]:text-phosphor">{latest.commentary}</p>
            </>
          ) : loading ? (
            <p role="status" className={line}>
              &gt; COMMENTARY LOADING...
            </p>
          ) : gone ? (
            <p className={line}>&gt; COMMENTARY UNAVAILABLE</p>
          ) : (
            <p className={line}>
              &gt; NO COMMENTARY YET.
              <span className="max-[699px]:hidden">
                <Cursor />
              </span>
            </p>
          )}
        </div>
      </div>
      <div aria-hidden="true" data-testid="retro-controls" className="hidden items-center justify-between gap-3 pt-3 min-[700px]:flex">
        <span className="retro-grille" />
        <span className="flex items-center gap-3">
          <span className="retro-knob" />
          <span className="retro-knob" />
          <span className="retro-light" />
        </span>
      </div>
      <div aria-hidden="true" data-testid="retro-keys" className="hidden flex-col gap-1 pt-3 min-[700px]:flex">
        <span className="retro-keys" />
        <span className="retro-keys ml-2" />
      </div>
    </div>
  );
}
