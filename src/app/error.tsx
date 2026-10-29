"use client";

import { ErrorPanel } from "@/components/ErrorPanel";
import { TerminalChoice } from "@/components/hud/TerminalChoice";

// Shown when something breaks while a page is drawing. `error` is deliberately not shown.
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ErrorPanel label="[ ERR ] Something went wrong" code="System fault" headline="Something went wrong on our side.">
      <TerminalChoice primary onClick={reset}>
        Try again
      </TerminalChoice>
      <TerminalChoice href="/">Back to GeoDominion</TerminalChoice>
    </ErrorPanel>
  );
}
