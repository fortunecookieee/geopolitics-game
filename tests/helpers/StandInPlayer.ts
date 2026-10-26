import { BattleEngine } from "@/domain/BattleEngine";
import type { CountryView, Game } from "@/domain/Game";
import type { RandomSource } from "@/domain/random";
import type { RuleCheck, RuleRefusalCode, RulesService } from "@/domain/RulesService";

/**
 * TEST HELPER ONLY. This is NOT the NPC strategy (that is Phase 6, `NpcStrategy`).
 *
 * A deliberately simple player used by the simulation test (task 2.8) to drive whole
 * games. It has no scoring, no win-probability estimates and gives no reasons. Its only
 * jobs are to make plenty of varied, legal moves and to prove the rulebook and the game
 * engine hold together.
 *
 * Every move it makes is first approved by `RulesService`. If the rulebook refuses a move
 * the helper built to be legal, that is reported as a failure. It also probes moves that
 * must be refused, and checks that they are.
 *
 * It keeps a running total of how many soldiers should exist, so the simulation can check
 * the engine never creates or loses soldiers it cannot account for.
 */
export class StandInPlayer {
  private expectedSoldiers: number;

  readonly stats = { attacks: 0, conquests: 0, stoppedEarly: 0, transfers: 0, refusalsChecked: 0 };

  constructor(
    private readonly rules: RulesService,
    private readonly random: RandomSource,
    private readonly engine: BattleEngine,
    startingSoldiers: number,
    /** Called after every action, so the simulation can check the invariants mid-turn. */
    private readonly afterAction: (action: string) => void,
  ) {
    this.expectedSoldiers = startingSoldiers;
  }

  /** How many soldiers should be on the board according to the rules. */
  get expectedTotal(): number {
    return this.expectedSoldiers;
  }

  /** Lets the simulation tell the player about soldiers added or removed by someone else's turn (an NPC). */
  adjustExpected(change: number): void {
    this.expectedSoldiers += change;
  }

  /** Plays one whole turn for whoever's turn it is, ending with a skip. */
  playTurn(game: Game): void {
    const me = game.currentPlayerId;
    this.placeReinforcements(game, me);
    if (this.chance(0.3)) this.tryTransfer(game, me);
    this.tryAttack(game, me);
    if (game.isOver) return; // a conquest can end the game mid-turn
    if (this.chance(0.3)) this.tryTransfer(game, me);
    if (this.chance(0.25)) this.probeRefusals(game, me);
    this.skipTurn(game, me);
  }

  // ------------------------------------------------------------ reinforce

  private placeReinforcements(game: Game, me: string): void {
    const allowance = game.pendingReinforcements;
    if (allowance === 0) return;
    const owned = game.countriesOwnedBy(me);
    const strongest = owned.reduce((a, b) => (b.soldiers > a.soldiers ? b : a));

    const placements: Record<string, number> = {};
    for (let i = 0; i < allowance; i++) {
      const target = this.chance(0.7) ? strongest : this.pick(owned);
      placements[target.code] = (placements[target.code] ?? 0) + 1;
    }
    this.requireAllowed(this.rules.checkReinforcementPlacement(game, me, placements), "reinforcement placement");
    for (const [code, count] of Object.entries(placements)) game.placeReinforcement(code, count);
    this.expectedSoldiers += allowance;
    this.afterAction("placed reinforcements");
  }

  // ------------------------------------------------------------- transfer

  private tryTransfer(game: Game, me: string): void {
    const owned = game.countriesOwnedBy(me);
    const sources = owned.filter((c) => c.soldiers >= 2);
    if (owned.length < 2 || sources.length === 0) return;
    const from = this.pick(sources);
    const to = this.pick(owned.filter((c) => c.code !== from.code));
    const count = 1 + Math.floor(this.random.next() * (from.soldiers - 1));
    this.requireAllowed(this.rules.checkTransfer(game, me, from.code, to.code, count), "transfer");
    game.transferSoldiers(from.code, to.code, count);
    this.stats.transfers += 1;
    this.afterAction("transferred soldiers");
  }

  // --------------------------------------------------------------- attack

  /** Attacks when it has a clear soldier advantage; gets bolder as the game drags on. */
  private tryAttack(game: Game, me: string): void {
    const needed = game.round > 30 ? 0 : game.round > 12 ? 1 : 2;
    const mine = game.countriesOwnedBy(me).filter((c) => c.soldiers >= 2);
    const enemies = game.countries().filter((c) => c.ownerId !== me);
    let best: { attacker: CountryView; defender: CountryView; advantage: number } | null = null;
    for (const attacker of mine) {
      for (const defender of enemies) {
        const advantage = attacker.soldiers - defender.soldiers;
        if (!best || advantage > best.advantage) best = { attacker, defender, advantage };
      }
    }
    if (!best || best.advantage < needed || !this.chance(0.9)) return;

    const { attacker, defender } = best;
    this.requireAllowed(this.rules.checkAttack(game, me, attacker.code, defender.code), "start attack");
    game.beginAttack(attacker.code, defender.code);
    this.stats.attacks += 1;
    this.afterAction("attack started");

    for (;;) {
      const attackerNow = game.getCountry(attacker.code).soldiers;
      const defenderNow = game.getCountry(defender.code).soldiers;
      const step = this.engine.runAttackStep(attackerNow, defenderNow);
      game.applyBattleRound(attacker.code, defender.code, step.round.attackerLosses, step.round.defenderLosses);
      this.expectedSoldiers -= step.round.attackerLosses + step.round.defenderLosses;
      this.afterAction("battle round");

      if (step.outcome === "conquered") {
        const spare = game.getCountry(attacker.code).soldiers - 1;
        const extra = this.chance(0.5) ? Math.floor(spare / 2) : Math.floor(this.random.next() * (spare + 1));
        const result = game.resolveConquest(attacker.code, defender.code, extra);
        this.expectedSoldiers += result.bonusSoldiers;
        this.stats.conquests += 1;
        this.afterAction("conquest settled");
        return;
      }
      if (step.outcome === "failed") {
        this.expectRefusal(
          this.rules.checkAttack(game, me, attacker.code, defender.code),
          "already_attacked",
          "attack after a failed attack",
        );
        return;
      }

      this.requireAllowed(this.rules.checkAttack(game, me, attacker.code, defender.code), "continue attack");
      const losing = step.attackerSoldiers < step.defenderSoldiers;
      if (this.chance(losing ? 0.6 : 0.05)) {
        game.stopAttack();
        this.stats.stoppedEarly += 1;
        this.afterAction("attack stopped");
        return;
      }
    }
  }

  // ------------------------------------------------------------ refusals

  /** Tries moves that must be refused (never applying them) and checks the refusal. */
  private probeRefusals(game: Game, me: string): void {
    const owned = game.countriesOwnedBy(me);
    const others = game.players().filter((p) => p.id !== me);
    const outsider = this.pick(others);
    this.expectRefusal(this.rules.checkSkipTurn(game, outsider.id), "not_your_turn", "skip by another player");
    this.expectRefusal(
      this.rules.checkTransfer(game, outsider.id, owned[0].code, owned[0].code, 1),
      "not_your_turn",
      "transfer by another player",
    );

    const source = this.pick(owned);
    const enemy = this.pick(game.countries().filter((c) => c.ownerId !== me));
    this.expectRefusal(
      this.rules.checkAttack(game, me, enemy.code, source.code),
      "not_your_country",
      "attack from a country that is not mine",
    );
    this.expectRefusal(
      this.rules.checkTransfer(game, me, source.code, enemy.code, 1),
      "not_your_country",
      "transfer into a country that is not mine",
    );
    this.expectRefusal(
      this.rules.checkTransfer(game, me, source.code, source.code, 1),
      "same_country",
      "transfer to the same country",
    );
    if (owned.length >= 2) {
      const [a, b] = owned;
      this.expectRefusal(this.rules.checkAttack(game, me, a.code, b.code), "own_country", "attack on my own country");
      this.expectRefusal(
        this.rules.checkTransfer(game, me, a.code, b.code, a.soldiers),
        "would_leave_empty",
        "transfer that empties a country",
      );
    }
    this.expectRefusal(
      this.rules.checkReinforcementPlacement(game, me, { [source.code]: 1 }),
      "no_reinforcements",
      "placement with nothing to place",
    );
  }

  // ----------------------------------------------------------------- skip

  private skipTurn(game: Game, me: string): void {
    this.requireAllowed(this.rules.checkSkipTurn(game, me), "skip turn");
    game.endTurn();
    this.afterAction("turn ended");
  }

  // -------------------------------------------------------------- helpers

  private chance(probability: number): boolean {
    return this.random.next() < probability;
  }

  private pick<T>(items: T[]): T {
    return items[Math.floor(this.random.next() * items.length)];
  }

  private requireAllowed(check: RuleCheck, what: string): void {
    if (!check.allowed) {
      throw new Error(`RulesService refused a move built to be legal (${what}): "${check.message}"`);
    }
  }

  private expectRefusal(check: RuleCheck, code: RuleRefusalCode, what: string): void {
    this.stats.refusalsChecked += 1;
    if (check.allowed) throw new Error(`RulesService allowed a move that must be refused (${what})`);
    if (check.code !== code) {
      throw new Error(`RulesService refused (${what}) for "${check.code}" but "${code}" was expected`);
    }
  }
}
