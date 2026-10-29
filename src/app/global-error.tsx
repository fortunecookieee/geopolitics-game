"use client";

import "./globals.css";

// The last resort: it replaces the whole page (header, footer and fonts included) when the layout itself breaks, so it
// carries its own <html> and uses only the colour tokens from globals.css. A plain link (not next/link) reloads cleanly.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="font-mono text-sm uppercase tracking-[0.08em] text-orange">&gt; System fault</p>
        <h1 className="t-h1 text-text">Something went wrong on our side.</h1>
        <div className="flex flex-wrap justify-center gap-3 font-mono text-sm uppercase tracking-[0.06em]">
          <button type="button" onClick={reset} className="min-h-11 border border-phosphor px-4 text-text">
            &gt; Try again
          </button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the app itself is broken here, so a full reload is the point */}
          <a href="/" className="inline-flex min-h-11 items-center border border-control-border px-4 text-text">
            &gt; Back to GeoDominion
          </a>
        </div>
      </body>
    </html>
  );
}
