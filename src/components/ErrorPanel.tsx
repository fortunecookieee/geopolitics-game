import type { ReactNode } from "react";
import { HudPanel } from "@/components/hud/HudPanel";

/**
 * The panel the 404 and error pages share: a code line, a plain sentence, then the choices. Nothing technical is shown
 * (no error text, no stack): an error's message could name a document or a value.
 */
export function ErrorPanel({ label, code, headline, children }: { label: string; code: string; headline: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[640px] flex-1 flex-col justify-center px-4 py-12 md:px-6">
      <HudPanel label={label}>
        <p className="font-mono text-sm uppercase tracking-[0.08em] text-orange">&gt; {code}</p>
        <h1 className="t-h1 mt-2 text-text">{headline}</h1>
        <div className="mt-6 flex max-w-xs flex-col gap-3">{children}</div>
      </HudPanel>
    </main>
  );
}
