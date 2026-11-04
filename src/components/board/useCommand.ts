"use client";

import { useState } from "react";
import { commandOf, type Command, type Display, type GameView, type MovePath } from "@/lib/board";

export type Mode = "attack" | "transfer" | null;
export type Pickable = "valid" | "invalid" | null;
type Act = (path: MovePath, body?: Record<string, unknown>) => Promise<boolean>;

interface Selection {
  rev: number; // the game revision this choice was made for: a new revision (any move, any reload) starts from nothing
  mode: Mode;
  from: string | null;
  to: string | null;
  amount: number | null;
}

/**
 * The human's choices on the board (task 8.5, stage 2): which action, which countries, how many soldiers. It only
 * decides what to OFFER and what to send; the server checks every move again and is the referee. The choices are
 * dropped whenever the game moves on (the revision changes).
 */
export function useCommand(game: GameView, display: Display, can: boolean, act: Act, busy = false) {
  const [raw, setRaw] = useState<Selection>({ rev: 0, mode: null, from: null, to: null, amount: null });
  const sel: Selection = raw.rev === game.revision ? raw : { rev: game.revision, mode: null, from: null, to: null, amount: null };
  const set = (patch: Partial<Selection>) => setRaw({ ...sel, ...patch });

  const command: Command = commandOf(game, can);
  const phase = command.phase;
  const mode: Mode | "reinforce" = phase === "reinforce" ? "reinforce" : phase === "main" ? sel.mode : null;

  const soldiersOf = (code: string | null) => (code ? (display.countries[code]?.soldiers ?? 0) : 0);
  const isMine = (code: string) => display.countries[code]?.ownerId === game.humanPlayerId;

  const pendingAttack = game.activeAttack;
  const bounds = (() => {
    if (phase === "conquest" && pendingAttack) return { min: 0, max: Math.max(0, soldiersOf(pendingAttack.attackerCode) - 1), fallback: 0 };
    if (mode === "reinforce") return { min: 1, max: game.pendingReinforcements, fallback: game.pendingReinforcements };
    if (mode === "transfer") return { min: 1, max: Math.max(1, soldiersOf(sel.from) - 1), fallback: 1 };
    return { min: 0, max: 0, fallback: 0 };
  })();
  const amount = Math.min(bounds.max, Math.max(bounds.min, sel.amount ?? bounds.fallback));

  function selectable(code: string): Pickable {
    if (!can) return null;
    if (busy) return "invalid"; // a move is in flight: nothing can be chosen
    const mine = isMine(code);
    const strong = soldiersOf(code) >= 2;
    if (mode === "reinforce") return mine ? "valid" : "invalid";
    if (mode === "attack") return sel.from === null || !sel.to ? (mine ? (strong ? "valid" : "invalid") : sel.from ? "valid" : "invalid") : mine ? (strong ? "valid" : "invalid") : "valid";
    if (mode === "transfer") return sel.from === null ? (mine && strong ? "valid" : "invalid") : mine ? "valid" : "invalid";
    return null;
  }

  /** What choosing a valid card would do, as words for the card (null when it is not a valid choice, or is already chosen). */
  function pickRole(code: string): string | null {
    if (selectable(code) !== "valid" || code === sel.from || code === sel.to) return null;
    if (mode === "reinforce") return "Place here";
    if (mode === "attack") return isMine(code) ? "Attack from" : "Target";
    if (mode === "transfer") return sel.from === null ? "Take from" : "Move to";
    return null;
  }

  function pick(code: string) {
    if (selectable(code) !== "valid") return;
    if (mode === "reinforce") return set({ to: code });
    if (mode === "attack") {
      if (isMine(code)) return set({ from: code, to: null });
      return set({ to: code });
    }
    if (mode === "transfer") {
      if (sel.from === null || code === sel.from) return set({ from: code === sel.from ? null : code, to: null, amount: null });
      return set({ to: code });
    }
  }

  return {
    command,
    phase,
    mode,
    from: sel.from,
    to: sel.to,
    amount,
    bounds,
    chooseMode: (m: Mode) => set({ mode: m, from: null, to: null, amount: null }),
    setAmount: (n: number) => set({ amount: n }),
    selectable,
    pickRole,
    pick,
    clear: () => set({ from: null, to: null, amount: null }),
    place: () => (sel.to ? act("reinforce", { placements: [{ code: sel.to, count: amount }] }) : Promise.resolve(false)),
    transfer: () => (sel.from && sel.to ? act("transfer", { from: sel.from, to: sel.to, count: amount }) : Promise.resolve(false)),
    startAttack: () => (sel.from && sel.to ? act("attack/start", { from: sel.from, to: sel.to }) : Promise.resolve(false)),
    conquer: () => act("conquest", { extraSoldiers: amount }),
    roll: () => act("attack/roll"),
    stop: () => act("attack/stop"),
    endTurn: () => act("skip"),
  };
}
