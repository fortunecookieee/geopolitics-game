import { BattleEngine } from "@/domain/BattleEngine";
import type { AttackOutcome } from "@/domain/BattleEngine";
import { Game } from "@/domain/Game";
import { GameRuleError } from "@/domain/errors";
import type { NewEvent } from "@/domain/ports";

// The one place that plays a step of a turn AND describes it as events. The human's moves and the NPCs' moves both
// go through here, so a battle looks the same in the log whoever fought it.
//
// Every event is public: it holds game-internal ids (p0, p1, ...), names, and soldier counts AFTER the step, so a
// screen can replay the log without knowing the rules. Dice appear only as the result of a roll that has happened.

export class TurnMechanics {
  constructor(private readonly engine: BattleEngine = new BattleEngine()) {}

  /** The events that describe a turn that has just begun (also used for the very first turn). */
  turnStarted(game: Game): NewEvent {
    const playerId = game.currentPlayerId;
    return {
      type: "turn_started",
      round: game.round,
      actorId: playerId,
      payload: {
        playerId,
        playerName: game.getPlayer(playerId).name,
        reinforcements: game.pendingReinforcements,
        countryCount: game.countriesOwnedBy(playerId).length,
      },
    };
  }

  reinforce(game: Game, code: string, count: number): NewEvent[] {
    const actorId = game.currentPlayerId;
    game.placeReinforcement(code, count);
    return [
      {
        type: "reinforcements_placed",
        round: game.round,
        actorId,
        payload: { countryCode: code, count, soldiersAfter: game.getCountry(code).soldiers, remaining: game.pendingReinforcements },
      },
    ];
  }

  transfer(game: Game, from: string, to: string, count: number): NewEvent[] {
    const actorId = game.currentPlayerId;
    game.transferSoldiers(from, to, count);
    return [
      {
        type: "transfer",
        round: game.round,
        actorId,
        payload: { from, to, count, fromSoldiersAfter: game.getCountry(from).soldiers, toSoldiersAfter: game.getCountry(to).soldiers },
      },
    ];
  }

  startAttack(game: Game, attackerCode: string, defenderCode: string): NewEvent[] {
    const actorId = game.currentPlayerId;
    game.beginAttack(attackerCode, defenderCode);
    const attacker = game.getCountry(attackerCode);
    const defender = game.getCountry(defenderCode);
    return [
      {
        type: "attack_started",
        round: game.round,
        actorId,
        payload: {
          attackerCode,
          attackerName: attacker.name,
          defenderCode,
          defenderName: defender.name,
          defenderOwnerId: defender.ownerId,
          attackerSoldiers: attacker.soldiers,
          defenderSoldiers: defender.soldiers,
        },
      },
    ];
  }

  /** Rolls ONE round of the attack in progress, on the server, now. */
  roll(game: Game): { events: NewEvent[]; outcome: AttackOutcome } {
    const actorId = game.currentPlayerId;
    const attack = game.activeAttack;
    if (!attack) throw new GameRuleError("No attack is in progress");
    if (game.pendingConquest) throw new GameRuleError("The defeated country must be conquered first");
    const attacker = game.getCountry(attack.attackerCode);
    const defender = game.getCountry(attack.defenderCode);
    if (attacker.soldiers < 2) throw new GameRuleError(`${attacker.name} needs at least 2 soldiers to roll`);

    const step = this.engine.runAttackStep(attacker.soldiers, defender.soldiers);
    game.applyBattleRound(attack.attackerCode, attack.defenderCode, step.round.attackerLosses, step.round.defenderLosses);

    const events: NewEvent[] = [
      {
        type: "battle_round",
        round: game.round,
        actorId,
        payload: {
          attackerCode: attack.attackerCode,
          defenderCode: attack.defenderCode,
          defenderOwnerId: defender.ownerId, // who is being attacked: the commentary needs to know whether it is the human
          attackerDice: step.round.attackerDice,
          defenderDice: step.round.defenderDice,
          pairings: step.round.pairings.map((p) => ({ attackerDie: p.attackerDie, defenderDie: p.defenderDie, winner: p.winner })),
          attackerLosses: step.round.attackerLosses,
          defenderLosses: step.round.defenderLosses,
          attackerSoldiersAfter: game.getCountry(attack.attackerCode).soldiers,
          defenderSoldiersAfter: game.getCountry(attack.defenderCode).soldiers,
          outcome: step.outcome,
        },
      },
    ];
    if (step.outcome === "failed") {
      events.push({
        type: "attack_stopped",
        round: game.round,
        actorId,
        payload: { attackerCode: attack.attackerCode, defenderCode: attack.defenderCode, reason: "failed" },
      });
    }
    return { events, outcome: step.outcome };
  }

  /** Stops the attack in progress (the caller then ends the turn). */
  stopAttack(game: Game): NewEvent[] {
    const actorId = game.currentPlayerId;
    const attack = game.activeAttack;
    game.stopAttack();
    return [
      {
        type: "attack_stopped",
        round: game.round,
        actorId,
        payload: { attackerCode: attack!.attackerCode, defenderCode: attack!.defenderCode, reason: "stopped" },
      },
    ];
  }

  /** Settles a conquest, and records the elimination and the end of the game if they follow. */
  conquer(game: Game, extraSoldiers: number): NewEvent[] {
    const actorId = game.currentPlayerId;
    const attack = game.activeAttack;
    if (!attack) throw new GameRuleError("No attack is in progress");
    const defenderName = game.getCountry(attack.defenderCode).name;
    const result = game.resolveConquest(attack.attackerCode, attack.defenderCode, extraSoldiers);
    const events: NewEvent[] = [
      {
        type: "conquest",
        round: game.round,
        actorId,
        payload: {
          attackerCode: attack.attackerCode,
          defenderCode: attack.defenderCode,
          defenderName,
          newOwnerId: actorId,
          bonusSoldiers: result.bonusSoldiers,
          extraMoved: result.extraMoved,
          attackerSoldiersAfter: game.getCountry(attack.attackerCode).soldiers,
          conqueredSoldiersAfter: game.getCountry(attack.defenderCode).soldiers,
        },
      },
    ];
    if (result.eliminatedPlayerId) {
      events.push({
        type: "player_eliminated",
        round: game.round,
        actorId,
        payload: { playerId: result.eliminatedPlayerId, playerName: game.getPlayer(result.eliminatedPlayerId).name, byPlayerId: actorId },
      });
    }
    if (game.isOver) events.push(this.gameOver(game));
    return events;
  }

  /** The human gives up: one event for the resignation and the usual game_over. */
  resign(game: Game): NewEvent[] {
    const actorId = game.players().find((p) => p.isHuman)!.id;
    const round = game.round;
    game.resign();
    return [{ type: "player_resigned", round, actorId, payload: { playerId: actorId } }, this.gameOver(game)];
  }

  /** Ends the current turn and starts the next one (or records that the game is over). */
  endTurn(game: Game): NewEvent[] {
    const actorId = game.currentPlayerId;
    const endedRound = game.round;
    game.endTurn();
    return [
      { type: "turn_ended", round: endedRound, actorId, payload: { playerId: actorId, nextPlayerId: game.currentPlayerId } },
      this.turnStarted(game),
    ];
  }

  private gameOver(game: Game): NewEvent {
    return {
      type: "game_over",
      round: game.round,
      actorId: game.winnerId,
      payload: {
        status: game.status,
        winnerId: game.winnerId,
        winnerName: game.winnerId ? game.getPlayer(game.winnerId).name : null,
        ...(game.resigned ? { resigned: true } : {}),
      },
    };
  }
}
