"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { HeaderLink, headerText } from "@/components/header/HeaderLink";
import { cn } from "cn";

/**
 * The site footer (DESIGN.md "Footer"), built from our own HUD pieces: black, a grey top border with a green
 * "[ SYS ] FOOTER" tag on it, cut corners, 14px near-white mono, neon hover and the grey focus ring on links, no
 * animation. It is a normal block after the page content (src/app/layout.tsx), so it never covers anything.
 *
 * Turning it off on a screen: add that screen's path prefix to FOOTER_HIDDEN_ON below (for example "/games/" for the
 * game board). The footer then renders nothing on those paths. Nothing else needs to change.
 */
export const FOOTER_HIDDEN_ON: readonly string[] = [];

export function footerHidden(pathname: string, hiddenOn: readonly string[] = FOOTER_HIDDEN_ON): boolean {
  return hiddenOn.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

const small = "font-mono text-sm uppercase tracking-[0.08em]";

/**
 * The current year, computed in the browser. The page is prerendered and Next.js does not allow reading the clock
 * while prerendering, so the server snapshot is null and the year appears as soon as the page loads.
 */
const noSubscribe = () => () => {};
function useYear(): number | null {
  return useSyncExternalStore(noSubscribe, () => new Date().getFullYear(), () => null);
}
/** Real credit links (inline): green, underlined, a neon glow on hover; the global grey focus ring applies. */
const creditLink =
  "text-phosphor underline decoration-1 underline-offset-4 hover:[text-shadow:0_0_10px_color-mix(in_srgb,var(--phosphor)_70%,transparent)]";

export function SiteFooter({ hiddenOn = FOOTER_HIDDEN_ON }: { hiddenOn?: readonly string[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, getService } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const year = useYear();
  if (footerHidden(pathname, hiddenOn)) return null;

  const reduce = () => (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) ?? false;

  const howItWorks = (e: React.MouseEvent) => {
    if (pathname !== "/") return;
    const target = document.getElementById("how-it-works");
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduce() ? "auto" : "smooth", block: "start" });
    window.history.replaceState(null, "", "#how-it-works");
  };

  async function logOut() {
    setLeaving(true);
    try {
      await getService().logOut();
      router.push("/");
    } finally {
      setLeaving(false);
    }
  }

  return (
    <footer className="relative mt-16 border-t border-line-strong bg-bg">
      <span className="cut-sm absolute -top-3.5 left-4 inline-block px-2 py-0.5 font-mono text-sm uppercase tracking-[0.08em] text-phosphor [--cut-border:var(--phosphor)] [--cut-fill:var(--bg)] md:left-6 lg:left-8">
        [ SYS ] Footer
      </span>
      <div className="mx-auto grid max-w-[1280px] gap-8 px-4 pb-8 pt-10 md:grid-cols-[1.2fr_1fr_1.4fr] md:px-6 lg:px-8">
        <div>
          <p className="font-display text-3xl uppercase leading-none tracking-wide text-phosphor">GeoDominion</p>
          <p className={cn(small, "mt-3 text-text")}>Ten nations. One world.</p>
        </div>

        <nav aria-label="Footer" className="flex flex-col items-start gap-2">
          <HeaderLink href="/#how-it-works" onClick={howItWorks} className="px-0">
            How it works
          </HeaderLink>
          {state.status === "signedIn" ? (
            <>
              <p className={cn(small, "min-h-11 py-3 text-text")}>
                Account: <span className="font-medium">{state.user.displayName}</span>
              </p>
              <span className="cut-host">
                <button type="button" onClick={logOut} disabled={leaving} className={cn(headerText, "px-0")}>
                  {leaving ? "Logging out…" : "Log out"}
                </button>
              </span>
            </>
          ) : state.status === "signedOut" ? (
            <>
              <HeaderLink href="/login" className="px-0" current={pathname === "/login"}>
                Log in
              </HeaderLink>
              <HeaderLink href="/signup" className="px-0" current={pathname === "/signup"}>
                Sign up
              </HeaderLink>
            </>
          ) : null}
        </nav>

        <div className="cut-md p-4 [--cut-border:var(--line-strong)] [--cut-fill:var(--surface-1)]">
          <p className={cn(small, "mb-2 text-muted-foreground")}>Credits</p>
          <ul className="space-y-1 font-mono text-sm text-text">
            <li>Built for UCT INF4001.</li>
            <li>
              Flags from{" "}
              <a href="https://github.com/lipis/flag-icons" className={creditLink}>
                flag-icons
              </a>{" "}
              (MIT).
            </li>
            <li>
              Effects from{" "}
              <a href="https://reactbits.dev" className={creditLink}>
                React Bits
              </a>
              .
            </li>
            <li>Commentary by Gemini (AI-generated).</li>
          </ul>
        </div>

        <div className="flex flex-col gap-2 border-t border-line pt-4 md:col-span-3 md:flex-row md:items-center md:justify-between">
          <p className={cn(small, "text-text")}>{year === null ? "© GeoDominion" : `© ${year} GeoDominion`}</p>
          <HeaderLink
            href="#top"
            className="px-0"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: reduce() ? "auto" : "smooth" });
            }}
          >
            Back to top
          </HeaderLink>
        </div>
      </div>
    </footer>
  );
}
