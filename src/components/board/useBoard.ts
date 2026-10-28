"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { usePrefersReducedMotion } from "@/components/webgl";
import { useLiveGame } from "./useLiveGame";
import { playEventSound } from "@/lib/sfx";
import type { LiveResult } from "@/lib/live";
import {
  COMMENTARY_DELAYS_MS,
  FAILURE_COPY,
  MAX_ADVANCE_CALLS,
  PLAYBACK_MS,
  applyEvent,
  displayOf,
  fetchAllEvents,
  fetchEventsAfter,
  fetchGame,
  fetchOwnGameIds,
  postAdvance,
  postMove,
  wantsCommentary,
  type BoardEvent,
  type Display,
  type Failure,
  type GameView,
  type MoveOutcome,
  type MovePath,
  type Speed,
} from "@/lib/board";

const subscribeVisible = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};
const useVisible = () => useSyncExternalStore(subscribeVisible, () => !document.hidden, () => true);

export type Load = "loading" | "ready" | "missing" | "failed";

/**
 * Everything the board knows (task 8.5, stage 1). THE SERVER IS THE REFEREE: this only loads what the server says
 * and plays its events back for the eye. Rules for the loops that call the server (each is bounded, stops when the
 * page closes or the tab is hidden, and never runs twice at once):
 *  - advance: at most MAX_ADVANCE_CALLS calls, stops on any error, then waits for the owner to press RESUME;
 *  - commentary: at most 4 re-reads of GET /events, with growing delays, then "> COMMENTARY UNAVAILABLE".
 * Playback only animates the display; when it ends or is skipped, the board shows exactly the server's state.
 */
export function useBoard(gameId: string) {
  const { state, getService } = useAuth();
  const reduced = usePrefersReducedMotion();
  const visible = useVisible();

  const [load, setLoad] = useState<Load>("loading");
  const [game, setGame] = useState<GameView | null>(null); // the server's state, once any playback has finished
  const [display, setDisplay] = useState<Display | null>(null);
  const [events, setEvents] = useState<BoardEvent[]>([]); // what the feed shows (ascending by seq)
  const [owner, setOwner] = useState<boolean | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [speed, setSpeed] = useState<Speed>(1);
  const [queued, setQueued] = useState(0);
  const [blocked, setBlocked] = useState(false); // the advance loop stopped (error or limit); RESUME clears it
  const [commentaryGone, setCommentaryGone] = useState(false);
  const [commentaryLoading, setCommentaryLoading] = useState(false);
  const [busy, setBusy] = useState(false); // a move is in flight: every action button is disabled

  const alive = useRef(false);
  const queue = useRef<BoardEvent[]>([]);
  const pending = useRef<GameView | null>(null); // the server's latest state while a playback is running
  const lastSeq = useRef(0);
  const humanId = useRef<string | null>(null); // the owner's in-game id (null for a spectator), for the game sounds
  const speedRef = useRef<Speed>(1);
  const knownRevision = useRef(-1); // the newest revision the board has taken in (for live viewing)
  const advancing = useRef(false);
  const sending = useRef(false);
  const calls = useRef(0); // advance calls in the current run of NPC turns; reset when it is the human's turn
  const commenting = useRef(false);
  const waiting = useRef<Set<number>>(new Set()); // seqs that should get commentary and have none yet
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const t of timers.current) clearTimeout(t);
      timers.current = [];
    };
  }, []);

  // ---------------------------------------------------------------- loading (no replay: the history goes straight into the feed)

  const loadAll = useCallback(async () => {
    const [g, ev] = await Promise.all([fetchGame(gameId), fetchAllEvents(gameId)]);
    if (!alive.current) return;
    if (!g.ok) {
      setLoad(g.failure === "not_found" ? "missing" : "failed");
      return;
    }
    queue.current = [];
    pending.current = null;
    setQueued(0);
    setGame(g.value);
    setDisplay(displayOf(g.value));
    setEvents(ev.ok ? ev.value : []);
    lastSeq.current = ev.ok && ev.value.length > 0 ? ev.value[ev.value.length - 1].seq : g.value.lastSeq;
    knownRevision.current = g.value.revision;
    setLoad("ready");
  }, [gameId]);

  useEffect(() => {
    // the state is set after the requests answer, not synchronously
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
  }, [loadAll]);

  // ---------------------------------------------------------------- who is the owner

  const authKey = state.status === "signedIn" ? state.user.uid : state.status;
  useEffect(() => {
    if (state.status === "loading") return undefined;
    if (state.status !== "signedIn") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOwner(false);
      return undefined;
    }
    let live = true;
    void (async () => {
      const token = await getService().getIdToken().catch(() => null);
      const r = token ? await fetchOwnGameIds(token) : null;
      if (live && alive.current) setOwner(r !== null && r.ok && r.value.includes(gameId));
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authKey, gameId, getService]);

  // The game sounds need the owner's id and the playback speed without re-creating the playback timers.
  const ownerPlayer = owner === true ? (game?.humanPlayerId ?? null) : null;
  useEffect(() => {
    humanId.current = ownerPlayer;
    speedRef.current = speed;
  }, [ownerPlayer, speed]);

  // ---------------------------------------------------------------- playback (display only)

  const finish = useCallback(() => {
    const server = pending.current;
    pending.current = null;
    if (server) {
      setGame(server);
      setDisplay(displayOf(server));
    }
  }, []);

  /** Jumps to the end: every queued event goes into the feed and the board shows exactly the server's state. */
  const skip = useCallback(() => {
    const rest = queue.current;
    queue.current = [];
    if (rest.length > 0) setEvents((prev) => [...prev, ...rest]);
    for (const e of rest) if (e.type === "game_over") playEventSound(e, { humanId: humanId.current, speed: 4 }); // SKIP is silent, except the ending
    setQueued(0);
    finish();
  }, [finish]);

  useEffect(() => {
    if (queued === 0 || reduced || !visible) return undefined;
    const t = setTimeout(() => {
      timers.current = timers.current.filter((x) => x !== t);
      const next = queue.current.shift();
      if (next) {
        playEventSound(next, { humanId: humanId.current, speed: speedRef.current });
        setEvents((prev) => [...prev, next]);
        setDisplay((d) => (d ? applyEvent(d, next) : d));
      }
      setQueued(queue.current.length);
      if (queue.current.length === 0) finish();
    }, PLAYBACK_MS / speed);
    timers.current.push(t);
    return () => {
      clearTimeout(t);
      timers.current = timers.current.filter((x) => x !== t);
    };
  }, [queued, speed, reduced, visible, finish]);

  // ---------------------------------------------------------------- commentary: bounded re-reads

  const sleepVisible = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        const wake = () => {
          if (document.hidden) {
            // not polling while hidden: wait until the tab is shown again
            const onShow = () => {
              if (!document.hidden) {
                document.removeEventListener("visibilitychange", onShow);
                resolve();
              }
            };
            document.addEventListener("visibilitychange", onShow);
          } else resolve();
        };
        const t = setTimeout(() => {
          timers.current = timers.current.filter((x) => x !== t);
          wake();
        }, ms);
        timers.current.push(t);
      }),
    [],
  );

  const readCommentary = useCallback(async () => {
    if (commenting.current) return; // never two at once; new events just join `waiting`
    commenting.current = true;
    setCommentaryLoading(true);
    setCommentaryGone(false);
    try {
      for (const delay of COMMENTARY_DELAYS_MS) {
        if (waiting.current.size === 0) return;
        await sleepVisible(delay);
        if (!alive.current) return;
        const from = Math.min(...waiting.current) - 1;
        const r = await fetchEventsAfter(gameId, from, 500);
        if (!alive.current) return;
        if (!r.ok) continue;
        const withText = new Map(r.value.events.filter((e) => e.commentary).map((e) => [e.seq, e]));
        if (withText.size > 0) {
          const patch = (e: BoardEvent) => (withText.has(e.seq) ? { ...e, commentary: withText.get(e.seq)!.commentary, commentarySource: withText.get(e.seq)!.commentarySource } : e);
          queue.current = queue.current.map(patch);
          setEvents((prev) => prev.map(patch));
          waiting.current = new Set([...waiting.current].filter((seq) => !withText.has(seq)));
        }
      }
      if (waiting.current.size > 0) {
        waiting.current = new Set();
        setCommentaryGone(true);
      }
    } finally {
      commenting.current = false;
      if (alive.current) setCommentaryLoading(false);
    }
  }, [gameId, sleepVisible]);

  // ---------------------------------------------------------------- taking in what the server sends

  const take = useCallback(
    (outcome: MoveOutcome) => {
      lastSeq.current = Math.max(lastSeq.current, outcome.game.lastSeq);
      knownRevision.current = outcome.game.revision;
      pending.current = outcome.game;
      // The human's own events (their roll, their conquest) show at once; the rivals' turns that follow are paced by the playback.
      let lead = 0;
      while (!reduced && lead < outcome.events.length && outcome.events[lead].actorId === outcome.game.humanPlayerId) lead += 1;
      const shownNow = outcome.events.slice(0, lead);
      if (shownNow.length > 0) {
        for (const e of shownNow) playEventSound(e, { humanId: humanId.current, speed: humanId.current === null ? speedRef.current : 1 });
        setEvents((prev) => [...prev, ...shownNow]);
        setDisplay((d) => (d ? shownNow.reduce(applyEvent, d) : d));
      }
      // Reduced motion skips the playback, but not the sound: your own events still sound, the rivals' ticks do not.
      if (reduced) for (const e of outcome.events) if (e.type !== "game_over") playEventSound(e, { humanId: humanId.current, speed: 4 });
      queue.current = [...queue.current, ...outcome.events.slice(lead)];
      for (const e of outcome.events) if (wantsCommentary(e) && !e.commentary) waiting.current.add(e.seq);
      setQueued(queue.current.length);
      if (reduced || queue.current.length === 0) skip();
      if (waiting.current.size > 0) void readCommentary();
    },
    [reduced, skip, readCommentary],
  );

  const refusal = useCallback(
    async (failure: Failure) => {
      setLine(FAILURE_COPY[failure]);
      // The state is read again after a refusal (and a stale revision); the action itself is never retried.
      if (failure === "stale" || failure === "refused" || failure === "not_turn") await loadAll();
    },
    [loadAll],
  );

  // ---------------------------------------------------------------- NPC turns waiting (resume after a reload or a long chain)

  const runAdvance = useCallback(async () => {
    if (advancing.current) return; // never two at once
    advancing.current = true;
    setLine(null);
    try {
      while (calls.current < MAX_ADVANCE_CALLS) {
        if (!alive.current || document.hidden) return;
        calls.current += 1;
        const token = await getService().getIdToken().catch(() => null);
        if (!token) {
          await refusal("signed_out");
          setBlocked(true);
          return;
        }
        const r = await postAdvance(gameId, token);
        if (!alive.current) return;
        if (!r.ok) {
          await refusal(r.failure);
          setBlocked(true);
          return;
        }
        take(r.value);
        if (!r.value.moreNpcTurns) return;
      }
      setLine("> NPC TURNS PAUSED. PRESS RESUME.");
      setBlocked(true);
    } finally {
      advancing.current = false;
    }
  }, [gameId, getService, take, refusal]);

  const npcWaiting = owner === true && load === "ready" && game !== null && game.status === "in_progress" && !game.isHumanTurn && queued === 0;
  useEffect(() => {
    if (npcWaiting && !blocked && visible) void runAdvance();
  }, [npcWaiting, blocked, visible, runAdvance]);

  const humanTurn = game?.isHumanTurn === true || game?.status !== "in_progress";
  useEffect(() => {
    if (humanTurn) calls.current = 0;
  }, [humanTurn]);

  // ---------------------------------------------------------------- live viewing (spectators only)

  /**
   * One live check for a spectator: read the public game; if it has moved, read the events after the last one seen (at most 5
   * pages) and hand them to the same playback the owner's moves use. Nothing is sent to the server but two GETs.
   */
  const poll = useCallback(async (): Promise<LiveResult> => {
    const g = await fetchGame(gameId);
    if (!alive.current) return "same";
    if (!g.ok) return "error";
    if (g.value.revision === knownRevision.current && g.value.lastSeq <= lastSeq.current) return "same";
    const fresh: BoardEvent[] = [];
    let after = lastSeq.current;
    for (let page = 0; page < 5; page++) {
      const r = await fetchEventsAfter(gameId, after, 500);
      if (!alive.current) return "same";
      if (!r.ok) return "error";
      fresh.push(...r.value.events);
      if (!r.value.hasMore) break;
      after = r.value.nextAfterSeq;
    }
    take({ game: g.value, events: fresh, revision: g.value.revision, moreNpcTurns: false });
    if (fresh.length > 0) lastSeq.current = fresh[fresh.length - 1].seq; // never skip an event the game has but we did not get
    return "changed";
  }, [gameId, take]);

  const watching = owner === false && load === "ready" && game !== null && game.status === "in_progress";
  const live = useLiveGame(watching, visible, poll);

  /** Sends one of the human's intentions with the revision the board last saw. One at a time: a second press while one is in flight does nothing. */
  const act = useCallback(
    async (path: MovePath, body: Record<string, unknown> = {}): Promise<boolean> => {
      if (sending.current || owner !== true || !game) return false;
      sending.current = true;
      setBusy(true);
      setLine(null);
      try {
        const token = await getService().getIdToken().catch(() => null);
        if (!token) {
          await refusal("signed_out");
          return false;
        }
        const r = await postMove(gameId, path, token, { revision: game.revision, ...body });
        if (!alive.current) return false;
        if (!r.ok) {
          await refusal(r.failure);
          return false;
        }
        take(r.value);
        return true;
      } finally {
        sending.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [owner, game, gameId, getService, refusal, take],
  );

  const resume = useCallback(() => {
    calls.current = 0;
    setBlocked(false);
    setLine(null);
  }, []);

  return { load, game, display, events, owner, line, speed, setSpeed, queued, skip, blocked, resume, commentaryGone, commentaryLoading, reload: loadAll, act, busy, live };
}
