import type { CommentaryFacts } from "./facts";

// The fallback commentator: plain rules, no network, never fails. Used when the per-game or per-minute cap is
// reached, when Gemini is slow or broken, when there is no key, and for the lines the plan marks as template lines.
// Several wordings per kind; `variant` (the event number) picks one so a battle does not repeat the same sentence.

const pick = <T>(options: readonly T[], variant: number): T => options[Math.abs(Math.trunc(variant)) % options.length];
const soldiers = (n: number) => `${n} soldier${n === 1 ? "" : "s"}`;

export class CommentaryTemplates {
  write(facts: CommentaryFacts, variant = 0): string {
    switch (facts.kind) {
      case "round": {
        const { attackerName: a, defenderName: d, attackerLosses: al, defenderLosses: dl } = facts;
        if (al === 0 && dl === 0) return pick([`${a} and ${d} trade blows and neither side gives an inch.`, `A stalemate on the dice: nobody falls in ${a} against ${d}.`], variant);
        if (dl > al) return pick([`${a} breaks through: ${d} loses ${soldiers(dl)} and ${a} loses ${al === 0 ? "none" : al}.`, `Advantage ${a}! ${d} is down ${soldiers(dl)} (${facts.defenderSoldiersAfter} left).`], variant);
        if (al > dl) return pick([`${d} holds the line: ${a} loses ${soldiers(al)} and ${d} loses ${dl === 0 ? "none" : dl}.`, `A costly round for ${a}, down ${soldiers(al)} (${facts.attackerSoldiersAfter} left).`], variant);
        return pick([`Both sides bleed: ${a} and ${d} lose ${soldiers(al)} each.`, `Even exchange between ${a} and ${d}: ${soldiers(al)} lost on each side.`], variant);
      }
      case "attack_end": {
        const { attackerName: a, defenderName: d } = facts;
        const totals = facts.rounds ? ` After ${facts.rounds} round${facts.rounds === 1 ? "" : "s"}, ${a} lost ${soldiers(facts.attackerLosses ?? 0)} and ${d} lost ${soldiers(facts.defenderLosses ?? 0)}.` : "";
        return facts.result === "failed"
          ? pick([`${a} runs out of strength against ${d} and the attack fails.${totals}`, `${d} stands firm and ${a} cannot continue.${totals}`], variant)
          : pick([`${a} calls off the attack on ${d}.${totals}`, `${a} pulls back from ${d} and lives to fight another day.${totals}`], variant);
      }
      case "conquest": {
        const { attackerName: a, defenderName: d, bonusSoldiers: b } = facts;
        const totals = facts.rounds ? ` It took ${facts.rounds} round${facts.rounds === 1 ? "" : "s"}.` : "";
        return pick([`${d} falls to ${a}, who garrisons it with ${soldiers(b)}.${totals}`, `${a} takes ${d}! ${soldiers(b)} move in to hold it.${totals}`], variant);
      }
      case "elimination":
        return pick([`${facts.eliminatedLabel} has lost its last country and is out of the game.`, `That is the end for ${facts.eliminatedLabel}: eliminated by ${facts.byLabel}.`], variant);
      case "game_over":
        return facts.outcome === "won"
          ? `The world has been conquered in ${facts.rounds} round${facts.rounds === 1 ? "" : "s"}: ${facts.winnerLabel ?? "the winner"} owns every country.`
          : `The human player has been eliminated in round ${facts.rounds}. The game is over.`;
    }
  }
}
