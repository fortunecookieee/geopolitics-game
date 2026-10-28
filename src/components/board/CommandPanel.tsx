import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { soldiersText } from "@/lib/newGame";
import { nextHint, reinforcementsText, type GameView } from "@/lib/board";
import { Stepper } from "./Stepper";
import type { useCommand } from "./useCommand";

type Command = ReturnType<typeof useCommand>;

const line = "font-mono text-sm uppercase tracking-[0.06em]";

/**
 * COMMAND (task 8.5): a one-line hint that always says what to do next, then only the actions the state allows right now.
 * An action that is impossible is disabled with the reason on the next line. Countries are picked on the theatre cards.
 * Every button is disabled while a move is in flight.
 */
export function CommandPanel({
  game,
  c,
  spectating,
  waiting,
  busy,
  rolled,
  onEndTurn,
}: {
  game: GameView;
  c: Command;
  spectating: boolean;
  waiting: boolean;
  busy: boolean;
  rolled: boolean;
  onEndTurn: () => void;
}) {
  const hint = nextHint({ game, command: c.command, spectating, waiting: waiting && !busy, mode: c.mode, from: c.from, to: c.to, amount: c.amount, rolled });
  const name = (code: string | null) => game.countries.find((x) => x.code === code)?.name.toUpperCase() ?? "?";
  const reason = (text?: string) => (text ? <p className={`${line} text-muted-foreground`}>&gt; {text}</p> : null);
  const cmd = c.command;

  let body: React.ReactNode = null;
  if (game.status === "in_progress" && !spectating && c.phase !== "watching") {
    if (c.phase === "conquest" && game.activeAttack) {
      body = (
        <>
          <p className={`${line} text-text`}>&gt; {name(game.activeAttack.defenderCode)} HAS FALLEN.</p>
          <Stepper label="Extra soldiers" value={c.amount} min={c.bounds.min} max={c.bounds.max} onChange={c.setAmount} disabled={busy} />
          <TerminalChoice primary disabled={busy} onClick={() => void c.conquer()}>
            Confirm conquest
          </TerminalChoice>
        </>
      );
    } else if (c.phase === "battle") {
      body = (
        <>
          <p className={`${line} text-text`}>&gt; ATTACK IN PROGRESS. ROLL OR STOP IN THE BATTLE PANEL.</p>
          {reason(`TRANSFER: ${cmd.transferBlocked}`)}
          {reason(`END TURN: ${cmd.endTurnBlocked}`)}
        </>
      );
    } else {
      body = (
        <>
          {c.phase === "reinforce" ? (
            <div className="flex flex-col gap-3" data-testid="reinforce-step">
              <p className={`${line} text-muted-foreground`}>&gt; INTO: {c.to ? name(c.to) : "NOT CHOSEN"}</p>
              <Stepper label="Reinforcements" value={c.amount} min={c.bounds.min} max={c.bounds.max} onChange={c.setAmount} disabled={busy} />
              <TerminalChoice primary disabled={!c.to || busy} onClick={() => void c.place()}>
                Place {c.amount}
              </TerminalChoice>
              <p className="sr-only">Pick one of your countries, then place {reinforcementsText(game.pendingReinforcements)}.</p>
            </div>
          ) : null}

          {busy ? (
            <p role="status" className={`${line} text-muted-foreground`}>
              &gt; SENDING...
            </p>
          ) : null}
          <div role="group" aria-label="Actions" className="flex flex-col gap-2">
            <TerminalChoice selected={c.mode === "attack"} disabled={!!cmd.attackBlocked || busy} onClick={() => c.chooseMode(c.mode === "attack" ? null : "attack")}>
              Attack
            </TerminalChoice>
            {reason(cmd.attackBlocked)}
            <TerminalChoice selected={c.mode === "transfer"} disabled={!!cmd.transferBlocked || busy} onClick={() => c.chooseMode(c.mode === "transfer" ? null : "transfer")}>
              Transfer
            </TerminalChoice>
            {reason(cmd.transferBlocked)}
            <TerminalChoice disabled={!!cmd.endTurnBlocked || busy} onClick={onEndTurn}>
              End turn
            </TerminalChoice>
            {reason(cmd.endTurnBlocked)}
          </div>

          {c.mode === "attack" ? (
            <div className="flex flex-col gap-3" data-testid="attack-step">
              <p className={`${line} text-muted-foreground`}>
                &gt; {c.from ? name(c.from) : "?"} &gt; {c.to ? name(c.to) : "?"}
              </p>
              <TerminalChoice primary disabled={!c.from || !c.to || busy} onClick={() => void c.startAttack()}>
                Start attack
              </TerminalChoice>
            </div>
          ) : null}

          {c.mode === "transfer" ? (
            <div className="flex flex-col gap-3" data-testid="transfer-step">
              <p className={`${line} text-muted-foreground`}>
                &gt; {c.from ? `${name(c.from)} (${soldiersText(game.countries.find((x) => x.code === c.from)?.soldiers ?? 0)})` : "?"} &gt; {c.to ? name(c.to) : "?"}
              </p>
              <Stepper label="Soldiers" value={c.amount} min={c.bounds.min} max={c.bounds.max} onChange={c.setAmount} disabled={!c.from || busy} />
              <TerminalChoice primary disabled={!c.from || !c.to || busy} onClick={() => void c.transfer()}>
                Transfer {c.amount}
              </TerminalChoice>
            </div>
          ) : null}
        </>
      );
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p data-testid="next-hint" role="status" aria-live="polite" className={`${line} text-text`}>
        {hint}
      </p>
      {body}
    </div>
  );
}
