import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { SPEEDS, describeEvent, type BoardEvent, type Names, type Speed } from "@/lib/board";

const TIE_LABEL: Record<string, string> = { attacker: "ATK", defender: "DEF", tie: "TIE" };

/** The pairs of dice from a battle_round, in pair order, each with its ATK / DEF / TIE marker (read from the event; nothing is computed). */
function Dice({ event }: { event: BoardEvent }) {
  const pairs = Array.isArray(event.payload.pairings) ? (event.payload.pairings as { attackerDie: number; defenderDie: number; winner: string }[]) : [];
  return (
    <span className="mt-1 flex flex-wrap gap-1.5" aria-label="Dice">
      {pairs.map((p, i) => (
        <span key={i} className="t-micro border border-line-strong px-1.5 py-0.5 tabular-nums text-text">
          {p.attackerDie}v{p.defenderDie} <b>{TIE_LABEL[p.winner] ?? "?"}</b>
        </span>
      ))}
    </span>
  );
}

/**
 * Every event, newest at the top, with the NPC's own stated reason and the commentary text from the server. The speed
 * buttons and SKIP only change how fast events are SHOWN; SKIP jumps to the server's current state.
 */
export function EventFeed({
  events,
  names,
  speed,
  onSpeed,
  queued,
  onSkip,
  commentaryGone,
}: {
  events: readonly BoardEvent[];
  names: Names;
  speed: Speed;
  onSpeed: (s: Speed) => void;
  queued: number;
  onSkip: () => void;
  commentaryGone: boolean;
}) {
  const newestFirst = [...events].reverse();
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Playback speed" className="flex flex-wrap items-center gap-2">
        {SPEEDS.map((s) => (
          <TerminalChoice key={s} compact selected={speed === s} onClick={() => onSpeed(s)}>
            {s}X
          </TerminalChoice>
        ))}
        <TerminalChoice compact disabled={queued === 0} onClick={onSkip}>
          Skip
        </TerminalChoice>
      </div>
      {queued > 0 ? (
        <p role="status" className="t-micro uppercase tracking-[0.08em] text-muted-foreground">
          &gt; {queued} more to show
        </p>
      ) : null}
      {commentaryGone ? (
        <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">&gt; COMMENTARY UNAVAILABLE</p>
      ) : null}
      {newestFirst.length === 0 ? (
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; No events yet.</p>
      ) : (
        <ol aria-label="Events" className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto overscroll-contain pr-1">
          {newestFirst.map((e) => (
            <li key={e.seq} data-seq={e.seq} data-type={e.type} className="border-l-2 border-l-line-strong pl-2">
              <p className="font-mono text-sm uppercase tracking-[0.04em] text-text">{describeEvent(e, names)}</p>
              {e.type === "battle_round" ? <Dice event={e} /> : null}
              {e.reason ? <p className="t-small text-muted-foreground">{e.reason}</p> : null}
              {e.commentary ? (
                <p className="t-small text-text">
                  <span className="t-micro mr-1.5 border border-line-strong px-1 uppercase">{e.commentarySource === "ai" ? "AI" : "LOG"}</span>
                  {e.commentary}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
