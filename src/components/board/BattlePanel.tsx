import { useCallback, useState } from "react";
import { Flag } from "@/components/newgame/Flag";
import { soldiersText } from "@/lib/newGame";
import type { Battle, Display, GameView } from "@/lib/board";
import { Die } from "./DiceFace";
import { OwnerBadge } from "./OwnerBadge";

const MARK: Record<string, string> = { attacker: "ATK", defender: "DEF", tie: "TIE" };
/** The pair's edge says who won it (the marker under the dice says it in words too). */
const EDGE: Record<string, string> = { attacker: "[--cut-border:var(--phosphor)]", defender: "[--cut-border:var(--orange)]", tie: "[--cut-border:var(--line-strong)]" };

function Side({ role, code, game, display, before, after, lost }: { role: "ATK" | "DEF"; code: string; game: GameView; display: Display; before: number | null; after: number | null; lost: number | null }) {
  const country = game.countries.find((c) => c.code === code);
  const ownerId = display.countries[code]?.ownerId ?? country?.ownerId ?? "";
  const rolled = before !== null && after !== null;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5" data-side={role}>
      <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">{role === "ATK" ? "Attacker" : "Defender"}</p>
      <div className="flex items-center gap-2">
        <Flag code={code} name={country?.name ?? code} />
        <p className="min-w-0 truncate font-mono text-sm uppercase text-text">{country?.name ?? code}</p>
      </div>
      <OwnerBadge players={game.players} ownerId={ownerId} />
      <p className="t-micro uppercase tracking-[0.08em] text-muted-foreground">{rolled ? "Before > after" : "Now"}</p>
      <p className="font-mono text-sm tabular-nums text-text" data-testid={`${role}-soldiers`}>
        {rolled ? `${soldiersText(before)} > ${soldiersText(after)}` : soldiersText(display.countries[code]?.soldiers ?? 0)}
      </p>
      {lost !== null ? (
        <p className={`t-micro font-semibold uppercase tracking-[0.08em] ${lost > 0 ? "text-danger" : "text-muted-foreground"}`} data-testid={`${role}-lost`}>
          {lost > 0 ? `Lost ${soldiersText(lost).toLowerCase()}` : "Lost none"}
        </p>
      ) : null}
    </div>
  );
}

/**
 * BATTLE (task 8.5, stage 2): the attack being fought, or the latest one. Every number is read from the server's events:
 * the soldiers before and after each roll, and the dice pairs in the order the server paired them (the first attacker die
 * against the first defender die, no sorting) with the ATK / DEF / TIE marker the server decided. The roll buttons live in
 * COMMAND. Dice are drawn as pixel dice (DiceFace): the attacker's with a green edge, the defender's grey. A new roll tumbles for about
 * 500 ms and settles on the numbers the server returned (none of that under reduced motion), with a short highlight on the tile (.battle-pop in globals.css).
 */
export function BattlePanel({
  battle,
  game,
  display,
  humanTurn,
}: {
  battle: Battle | null;
  game: GameView;
  display: Display;
  /** It is the human's turn (the owner's own turn), so a rival's finished battle is not "current". */
  humanTurn: boolean;
}) {
  // The roll the panel has already shown. A roll with a different number is NEW: its dice tumble once, then settle on the server's values.
  const lastSeq = battle?.last?.seq ?? null;
  const [shownSeq, setShownSeq] = useState(lastSeq);
  const settled = useCallback(() => setShownSeq(lastSeq), [lastSeq]);
  const fresh = lastSeq !== null && shownSeq !== null && shownSeq !== lastSeq;
  if (!battle) return <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; NO BATTLE YET.</p>;
  // On the human's own turn, with no attack in progress, a rival's earlier battle is not shown as if it were current.
  if (humanTurn && !game.activeAttack && battle.actorId !== game.humanPlayerId) {
    return <p className="font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground">&gt; NO ATTACK IN PROGRESS.</p>;
  }
  const last = battle.last;
  const name = (code: string) => game.countries.find((c) => c.code === code)?.name.toUpperCase() ?? code;
  const resultLine = (() => {
    if (battle.ended === "failed") return `> ATTACK FAILED. ${name(battle.attackerCode)} KEEPS ITS COUNTRY.`;
    if (battle.ended === "conquered") return `> ${name(battle.defenderCode)} CONQUERED.`;
    if (battle.ended === "stopped") return "> ATTACK STOPPED.";
    if (last?.outcome === "conquered") return `> ${name(battle.defenderCode)} HAS NO SOLDIERS LEFT. CONQUER IT.`;
    if (last) return "> THE ATTACK CONTINUES.";
    return "> ATTACK STARTED. ROLL THE DICE.";
  })();
  return (
    <div className="flex flex-col gap-4">
      <p className="t-micro font-semibold uppercase tracking-[0.08em] text-orange" data-testid="battle-label">
        {battle.ended ? "Last battle" : "Live"}
      </p>
      <div className="flex items-start gap-3">
        <Side role="ATK" code={battle.attackerCode} game={game} display={display} before={last ? last.attackerBefore : battle.startAttacker} after={last ? last.attackerAfter : battle.startAttacker} lost={last ? (last.attackerLosses ?? 0) : null} />
        <p aria-hidden="true" className="pt-6 font-mono text-sm text-muted-foreground">
          VS
        </p>
        <Side role="DEF" code={battle.defenderCode} game={game} display={display} before={last ? last.defenderBefore : battle.startDefender} after={last ? last.defenderAfter : battle.startDefender} lost={last ? (last.defenderLosses ?? 0) : null} />
      </div>

      {last && last.pairings.length > 0 ? (
        <ol key={last.seq} aria-label="Dice, in pair order" className="battle-pop flex flex-wrap gap-2" data-testid="dice">
          {last.pairings.map((p, i) => (
            <li key={i} aria-label={`Pair ${i + 1}: attacker ${p.attackerDie}, defender ${p.defenderDie}, ${MARK[p.winner] ?? p.winner}`} className={`cut-sm flex flex-col items-center gap-1 px-2 py-1.5 [--cut-fill:var(--surface-2)] ${EDGE[p.winner] ?? EDGE.tie}`} data-pair={i + 1} data-winner={p.winner}>
              <span className="flex items-center gap-1.5 font-mono text-lg tabular-nums text-text">
                <Die value={p.attackerDie} role="attacker" tumble={fresh} onSettled={settled} />
                <span aria-hidden="true" className="text-sm text-muted-foreground">
                  v
                </span>
                <Die value={p.defenderDie} role="defender" tumble={fresh} onSettled={settled} />
              </span>
              <span className="t-micro font-semibold uppercase tracking-[0.08em] text-text" data-marker={p.winner}>
                {MARK[p.winner] ?? "?"}
              </span>
            </li>
          ))}
        </ol>
      ) : null}

      {last ? (
        <p className="font-mono text-sm uppercase tracking-[0.06em] text-text" data-testid="losses">
          &gt; LOSSES: ATK {last.attackerLosses ?? 0}, DEF {last.defenderLosses ?? 0}.
        </p>
      ) : null}
      <p role="status" className="font-mono text-sm uppercase tracking-[0.06em] text-text">
        {resultLine}
      </p>
    </div>
  );
}
