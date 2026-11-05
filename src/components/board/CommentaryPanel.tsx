import { describeEvent, latestCommentary, type BoardEvent, type Names } from "@/lib/board";

/**
 * COMMENTARY: the newest commentary text the server has attached to an event, shown as it came (AI-written or the
 * built-in LOG commentator). "Unavailable" is said only when the bounded re-reads found nothing at all.
 */
export function CommentaryPanel({ events, names, loading, gone }: { events: readonly BoardEvent[]; names: Names; loading: boolean; gone: boolean }) {
  const latest = latestCommentary(events);
  return (
    <div className="flex max-h-56 flex-col gap-2 overflow-y-auto overscroll-contain pr-1" data-testid="commentary">
      <span className="cut-sm t-micro inline-block self-start px-2 py-0.5 uppercase tracking-[0.08em] text-orange [--cut-border:var(--orange)] [--cut-fill:var(--bg)]">AI</span>
      {latest ? (
        <>
          <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">
            {describeEvent(latest, names)} · {latest.commentarySource === "ai" ? "AI-WRITTEN" : "LOG"}
          </p>
          <p className="text-base text-text">{latest.commentary}</p>
        </>
      ) : loading ? (
        <p role="status" className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; COMMENTARY LOADING...</p>
      ) : gone ? (
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; COMMENTARY UNAVAILABLE</p>
      ) : (
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; NO COMMENTARY YET.</p>
      )}
    </div>
  );
}
