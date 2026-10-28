"use client";

import { useRef, useState } from "react";
import { TerminalChoice } from "@/components/hud/TerminalChoice";
import { FAILURE_COPY, type Failure } from "@/lib/board";

/**
 * Resigning a campaign (task 8.13). Two steps so a stray tap cannot end a game: `> RESIGN` only opens a question, and nothing
 * is sent until `> CONFIRM RESIGN` is pressed. Focus starts on CANCEL. Once confirmed it locks, so it cannot be sent twice.
 * `blocked` is a reason the game cannot be resigned right now (shown instead of the button). The server still decides.
 */
export function ResignControl({ onConfirm, blocked, className }: { onConfirm: () => Promise<{ ok: true } | { ok: false; failure: Failure }>; blocked?: string | null; className?: string }) {
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);

  async function confirm() {
    if (lock.current) return;
    lock.current = true;
    setSending(true);
    setError(null);
    const r = await onConfirm();
    if (!r.ok) {
      lock.current = false;
      setSending(false);
      setError(FAILURE_COPY[r.failure]);
    }
    // on success the page changes, so the control stays locked
  }

  if (blocked) return <p className={`font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground ${className ?? ""}`}>{blocked}</p>;

  return (
    <div className={`flex flex-col gap-2 ${className ?? ""}`}>
      {asking ? (
        <div role="group" aria-label="Confirm resign" className="flex flex-col gap-2">
          <p role="alert" className="font-mono text-sm uppercase tracking-[0.06em] text-text">
            &gt; RESIGN THIS CAMPAIGN? THIS CANNOT BE UNDONE.
          </p>
          <div className="flex flex-wrap gap-3">
            <TerminalChoice compact autoFocus onClick={() => setAsking(false)} disabled={sending}>
              Cancel
            </TerminalChoice>
            <TerminalChoice compact onClick={() => void confirm()} disabled={sending}>
              {sending ? "Resigning…" : "Confirm resign"}
            </TerminalChoice>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAsking(true)} className="inline-block min-h-11 self-start font-mono text-sm uppercase tracking-[0.06em] text-muted-foreground underline underline-offset-4 hover:text-text">
          &gt; Resign
        </button>
      )}
      {error ? (
        <p role="alert" className="font-mono text-sm uppercase tracking-[0.06em] text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
