"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import ReflectiveCard from "@/components/vendor/ReflectiveCard";
import { type BoardEvent, type GameView } from "@/lib/board";
import { computeGameStats, luckText } from "@/lib/gameStats";
import { CARD_TINT, hasSeenCard, markCardSeen, qrMatrix, qrPath, resultUrl, shortId } from "@/lib/victoryCard";
import "./VictoryCard.css";

/** The QR code as an inline SVG: dark modules on a light square with a quiet zone of 4 modules, error correction M. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { d, size } = useMemo(() => qrPath(qrMatrix(text)), [text]);
  return (
    <span className="vc-qr" data-testid="victory-qr">
      <svg role="img" aria-label={label} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" data-payload={text}>
        <rect width={size} height={size} style={{ fill: "var(--vc-qr-light)" }} />
        <path d={d} />
      </svg>
    </span>
  );
}

/**
 * The victory card: the vendored metal plate with real DOM on top (header, the owner's alias, the stats, a framed QR code, the game id
 * and the date). The text sits on dark backings so it stays readable whatever the plate reflects. If WebGL is not available the plate is a plain
 * dark card made in CSS (`onFailure`) and every word is still there.
 */
export function VictoryCard({ game, events, url, date }: { game: GameView; events: readonly BoardEvent[]; url: string; date: string }) {
  const stats = useMemo(() => computeGameStats(events), [events]);
  const human = game.players.find((p) => p.isHuman);
  const mine = stats.players.find((s) => s.playerId === human?.id);
  return (
    <div className="victory-card" data-testid="victory-card">
      <ReflectiveCard theme="dark" tint={CARD_TINT} glare={0.4} tiltStrength={10} intro={false} width="var(--vc-w)" height="var(--vc-h)" radius={20}>
        <div className="vc-stack">
          <div className="vc-panel">
            <p className="vc-small">GEODOMINION / VICTORY</p>
            <h3 className="vc-alias" data-testid="victory-alias">
              {human?.name ?? "Commander"}
            </h3>
            <p className="vc-ten">All ten nations conquered</p>
          </div>
          <div className="vc-panel">
            <dl className="vc-stats">
              <div>
                <dt>Rounds</dt>
                <dd>{game.result?.rounds ?? game.round}</dd>
              </div>
              <div>
                <dt>Attacks won / lost</dt>
                <dd>
                  {mine?.attacksWon ?? 0} / {mine?.attacksLost ?? 0}
                </dd>
              </div>
              <div>
                <dt>Conquests</dt>
                <dd>{mine?.conquests ?? game.result?.conquests ?? 0}</dd>
              </div>
              <div>
                <dt>Dice luck</dt>
                <dd>{mine && mine.dicePairs > 0 ? luckText(mine) : "—"}</dd>
              </div>
            </dl>
          </div>
          <QrCode text={url} label="QR code: link to this match's stats" />
          <div className="vc-panel vc-foot">
            <p className="vc-small">Game {shortId(game.id)}</p>
            <p className="vc-small">{date}</p>
          </div>
        </div>
      </ReflectiveCard>
    </div>
  );
}

const focusable = 'button, a[href], [tabindex]:not([tabindex="-1"])';

/**
 * The dialog that shows the card: role="dialog", aria-modal, closes with Esc, the close button or a click outside; focus moves in and goes
 * back to what had it; the page behind cannot scroll while it is open.
 */
export function VictoryCardDialog({ game, events, onClose }: { game: GameView; events: readonly BoardEvent[]; onClose: () => void }) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const [where] = useState(() => ({ url: resultUrl(window.location.origin, game.id), date: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) }));

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "Tab" && box.current) {
        const items = [...box.current.querySelectorAll<HTMLElement>(focusable)].filter((el) => !el.hasAttribute("disabled"));
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const at = document.activeElement;
        if (e.shiftKey && (at === first || !box.current.contains(at))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (at === last || !box.current.contains(at))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (before && document.contains(before)) before.focus();
    };
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(where.url);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 2500);
  };

  return (
    <div
      data-testid="victory-backdrop"
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/80 p-4 sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} className="victory-dialog-card flex w-full max-w-[22rem] flex-col gap-4 py-2">
        <h2 id={titleId} className="sr-only">
          Victory card
        </h2>
        <VictoryCard game={game} events={events} url={where.url} date={where.date} />
        <div className="flex flex-wrap gap-2" data-testid="victory-actions">
          <TerminalChoice compact onClick={() => void copy()}>
            {copied === "done" ? "Copied" : "Copy link"}
          </TerminalChoice>
          <span className="cut-host w-auto">
            <button ref={closeButton} type="button" onClick={onClose} className="terminal-choice cut-sm flex min-h-11 items-center gap-3 px-4 py-2 font-mono text-sm font-medium uppercase tracking-[0.06em] text-text outline-none [--cut-border:var(--phosphor)] [--cut-fill:var(--surface-2)]">
              <span aria-hidden="true" className="choice-marker" />
              Close
            </button>
          </span>
        </div>
        <p role="status" aria-live="polite" className="font-mono text-xs uppercase tracking-[0.06em] text-muted-foreground">
          {copied === "done" ? "> COPIED" : copied === "failed" ? "> COULD NOT COPY. SELECT THE ADDRESS BAR INSTEAD." : " "}
        </p>
      </div>
    </div>
  );
}

/** The VICTORY CARD button on the result page, and the one-time automatic opening after a win (remembered per game id). */
export function VictoryCardControl({ game, events }: { game: GameView; events: readonly BoardEvent[] }) {
  const won = game.status === "won";
  // The result page only draws this once the game has loaded in the browser (never on the server), so reading localStorage here cannot cause a mismatch.
  const [open, setOpen] = useState(() => won && !hasSeenCard(game.id));
  useEffect(() => {
    if (open) markCardSeen(game.id); // remembered as soon as it has been shown, so it opens by itself only once per game
  }, [open, game.id]);
  if (!won) return null; // never on a loss
  return (
    <>
      <TerminalChoice compact data-testid="victory-card-button" onClick={() => setOpen(true)}>
        Victory card
      </TerminalChoice>
      {open ? <VictoryCardDialog game={game} events={events} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
