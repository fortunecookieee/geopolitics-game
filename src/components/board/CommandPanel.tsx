import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { soldiersText } from "@/lib/newGame";
import { nextHint, type GameView } from "@/lib/board";
import { Stepper } from "./Stepper";
import type { useCommand } from "./useCommand";

type Command = ReturnType<typeof useCommand>;

const line = "font-mono text-sm uppercase tracking-[0.06em]";
/** Three buttons in one row on phones (about 104px each at 360px), one per line in the desktop column. */
const compactChoice = "px-2 gap-1.5 text-xs tracking-normal lg:px-4 lg:gap-3 lg:text-sm lg:tracking-[0.06em]";

/**
 * COMMAND (task 8.5): a one-line hint that always says what to do next, the reasons something is unavailable (one short
 * line, in the same area), then only the actions the state allows right now. On a phone this is the compact bar at the
 * bottom of the screen (hint, reasons, and ATTACK / TRANSFER / END in one row); when an action needs input (a country, a
 * number of soldiers, a roll) the same bar grows into a short sheet that scrolls inside itself. Every button is disabled
 * while a move is in flight. `battleControls` puts ROLL DICE and STOP ATTACK in this panel on phones (on a wide screen
 * they live in the BATTLE panel).
 */
export function CommandPanel({
  game,
  c,
  spectating,
  waiting,
  busy,
  rolled,
  battleControls,
  onEndTurn,
}: {
  game: GameView;
  c: Command;
  spectating: boolean;
  waiting: boolean;
  busy: boolean;
  rolled: boolean;
  battleControls: boolean;
  onEndTurn: () => void;
}) {
  const hint = nextHint({ game, command: c.command, spectating, waiting: waiting && !busy, mode: c.mode, from: c.from, to: c.to, amount: c.amount, rolled });
  const name = (code: string | null) => game.countries.find((x) => x.code === code)?.name.toUpperCase() ?? "?";
  const cmd = c.command;

  // The reasons, grouped when they are the same words ("ATTACK / END TURN: PLACE 3 REINFORCEMENTS FIRST"), as ONE line.
  const reasons = (() => {
    const entries: [string, string | undefined][] = [
      ["Attack", cmd.attackBlocked],
      ["Transfer", cmd.transferBlocked],
      ["End turn", cmd.endTurnBlocked],
    ];
    const byText = new Map<string, string[]>();
    for (const [what, why] of entries) if (why) byText.set(why, [...(byText.get(why) ?? []), what.toUpperCase()]);
    return [...byText].map(([why, what]) => `${what.join(" / ")}: ${why}`).join(" · ");
  })();

  const interactive = game.status === "in_progress" && !spectating && c.phase !== "watching";
  let body: React.ReactNode = null;
  if (interactive) {
    if (c.phase === "conquest" && game.activeAttack) {
      body = (
        <div className="flex flex-wrap items-center gap-2">
          <Stepper label="Extra soldiers" value={c.amount} min={c.bounds.min} max={c.bounds.max} onChange={c.setAmount} disabled={busy} />
          <TerminalChoice compact primary disabled={busy} onClick={() => void c.conquer()}>
            Confirm conquest
          </TerminalChoice>
        </div>
      );
    } else if (c.phase === "battle") {
      body = battleControls ? (
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-2">
            <TerminalChoice primary className={compactChoice} disabled={busy} onClick={() => void c.roll()}>
              Roll dice
            </TerminalChoice>
            <TerminalChoice className={compactChoice} disabled={busy} onClick={() => void c.stop()}>
              Stop attack
            </TerminalChoice>
          </div>
          <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">&gt; STOPPING ENDS YOUR TURN.</p>
        </div>
      ) : null;
    } else {
      body = (
        <>
          {c.phase === "reinforce" ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="reinforce-step">
              <p className={`${line} basis-full truncate text-muted-foreground`}>&gt; INTO: {c.to ? name(c.to) : "NOT CHOSEN"}</p>
              <Stepper label="Reinforcements" value={c.amount} min={c.bounds.min} max={c.bounds.max} onChange={c.setAmount} disabled={busy} />
              <TerminalChoice compact primary disabled={!c.to || busy} onClick={() => void c.place()}>
                Place {c.amount}
              </TerminalChoice>
            </div>
          ) : null}

          {busy ? (
            <p role="status" className={`${line} text-muted-foreground`}>
              &gt; SENDING...
            </p>
          ) : null}

          {c.mode === "attack" ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="attack-step">
              <p className={`${line} basis-full truncate text-muted-foreground`}>
                &gt; {c.from ? name(c.from) : "?"} &gt; {c.to ? name(c.to) : "?"}
              </p>
              <TerminalChoice compact primary disabled={!c.from || !c.to || busy} onClick={() => void c.startAttack()}>
                Start attack
              </TerminalChoice>
              <TerminalChoice compact disabled={busy} onClick={() => c.chooseMode(null)}>
                Cancel
              </TerminalChoice>
            </div>
          ) : null}

          {c.mode === "transfer" ? (
            <div className="flex flex-wrap items-center gap-2" data-testid="transfer-step">
              <p className={`${line} basis-full truncate text-muted-foreground`}>
                &gt; {c.from ? `${name(c.from)} (${soldiersText(game.countries.find((x) => x.code === c.from)?.soldiers ?? 0)})` : "?"} &gt; {c.to ? name(c.to) : "?"}
              </p>
              <Stepper label="Soldiers" value={c.amount} min={c.bounds.min} max={c.bounds.max} onChange={c.setAmount} disabled={!c.from || busy} />
              <TerminalChoice compact primary disabled={!c.from || !c.to || busy} onClick={() => void c.transfer()}>
                Transfer {c.amount}
              </TerminalChoice>
              <TerminalChoice compact disabled={busy} onClick={() => c.chooseMode(null)}>
                Cancel
              </TerminalChoice>
            </div>
          ) : null}

          <div role="group" aria-label="Actions" className="grid grid-cols-3 gap-2 lg:grid-cols-1">
            <TerminalChoice aria-label="Attack" className={compactChoice} selected={c.mode === "attack"} disabled={!!cmd.attackBlocked || busy} onClick={() => c.chooseMode(c.mode === "attack" ? null : "attack")}>
              Attack
            </TerminalChoice>
            <TerminalChoice aria-label="Transfer" className={compactChoice} selected={c.mode === "transfer"} disabled={!!cmd.transferBlocked || busy} onClick={() => c.chooseMode(c.mode === "transfer" ? null : "transfer")}>
              Transfer
            </TerminalChoice>
            <TerminalChoice aria-label="End turn" className={compactChoice} disabled={!!cmd.endTurnBlocked || busy} onClick={onEndTurn}>
              <span className="lg:hidden">End</span>
              <span className="max-lg:hidden">End turn</span>
            </TerminalChoice>
          </div>
        </>
      );
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p data-testid="next-hint" role="status" aria-live="polite" title={hint} className={`${line} max-lg:line-clamp-1 text-text`}>
        {hint}
      </p>
      {interactive && reasons ? (
        <p data-testid="reasons" title={reasons} className={`${line} max-lg:line-clamp-1 text-muted-foreground`}>
          &gt; {reasons}
        </p>
      ) : null}
      {body}
    </div>
  );
}
