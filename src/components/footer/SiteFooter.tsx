"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { HeaderLink, headerText } from "@/components/header/HeaderLink";
import { Cursor } from "@/components/hud/Cursor";
import { PixelBadgeIcon } from "@/components/PixelBadgeIcon";
import { BUILD_TAG } from "@/lib/buildInfo";
import { cn } from "cn";

/**
 * The site footer (DESIGN.md 9.12), built from our own HUD pieces: black, a grey top border with a green
 * "[ SYS ] FOOTER" tag, four columns on desktop (two on tablets, one on phones), a TECH STACK row of boxed tags, then a
 * bottom bar. 14px near-white mono, cut corners, links with 44px click areas, the neon hover and the grey focus ring,
 * no animation except the blinking cursor (still under reduced motion). No packages, no icon library: the one icon is
 * drawn in-house (PixelBadgeIcon). It is a normal block after the page content (src/app/layout.tsx).
 *
 * Turning it off on a screen: add that screen's path prefix to FOOTER_HIDDEN_ON below (for example "/games/" for the
 * game board). The footer then renders nothing on those paths. Nothing else needs to change.
 */
export const FOOTER_HIDDEN_ON: readonly string[] = [];

export function footerHidden(pathname: string, hiddenOn: readonly string[] = FOOTER_HIDDEN_ON): boolean {
  return hiddenOn.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

/**
 * RESOURCES: only pages that exist are links. An entry without `href` is shown as grey text with a SOON tag
 * (aria-disabled, no link). When its page is built, give it its `href` (TASKS.md notes this on each task).
 */
export const RESOURCES: readonly { label: string; href?: string }[] = [
  { label: "Rules" },
  { label: "My games" },
  { label: "Replay" },
  { label: "Leaderboard" },
];

/** Every name here is used in this project (a test keeps the list honest). */
export const TECH_STACK = ["Next.js", "TypeScript", "Tailwind", "shadcn/ui", "Firebase Auth", "Firestore", "Gemini", "Vercel", "Vitest"] as const;

export const LINKEDIN_URL = "https://www.linkedin.com/in/daneen-fortune/";

const small = "font-mono text-sm uppercase tracking-[0.08em]";
const heading = "font-mono text-sm uppercase tracking-[0.08em] text-muted-foreground mb-2";
/** Real external links inside text: green, underlined, a neon glow on hover; the global grey focus ring applies. */
const textLink =
  "text-phosphor underline decoration-1 underline-offset-4 hover:[text-shadow:0_0_10px_color-mix(in_srgb,var(--phosphor)_70%,transparent)]";

/**
 * The current year, computed in the browser. The page is prerendered and Next.js does not allow reading the clock
 * while prerendering, so the server snapshot is null and the year appears as soon as the page loads.
 */
const noSubscribe = () => () => {};
function useYear(): number | null {
  return useSyncExternalStore(noSubscribe, () => new Date().getFullYear(), () => null);
}

function Column({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      {title ? <p className={heading}>{title}</p> : null}
      {children}
    </div>
  );
}

export function SiteFooter({ hiddenOn = FOOTER_HIDDEN_ON }: { hiddenOn?: readonly string[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, getService } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const year = useYear();
  if (footerHidden(pathname, hiddenOn)) return null;

  const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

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

      <div className="mx-auto max-w-[1280px] px-4 pb-6 pt-10 md:px-6 lg:px-8">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
          <Column>
            <p className="font-display text-3xl uppercase leading-none tracking-wide text-phosphor">GeoDominion</p>
            <p className={cn(small, "mt-3 text-text")}>Ten nations. One world.</p>
            <p className="mt-2 font-mono text-sm text-muted-foreground">A single-player geopolitics strategy game against nine AI rivals.</p>
          </Column>

          <Column title="Quick links">
            <nav aria-label="Quick links" className="flex flex-col items-start">
              <HeaderLink href="/#how-it-works" onClick={howItWorks} className="px-0">
                How it works
              </HeaderLink>
              {state.status === "signedIn" ? (
                <>
                  {/* There is no account page yet, so the account is the signed-in name (text) and Log out. */}
                  <p className={cn(small, "flex min-h-11 items-center text-text")}>
                    My account:&nbsp;<span className="truncate font-medium">{state.user.displayName}</span>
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
          </Column>

          <Column title="Resources">
            <ul className="flex flex-col items-start">
              {RESOURCES.map((r) =>
                r.href ? (
                  <li key={r.label}>
                    <HeaderLink href={r.href} className="px-0" current={pathname === r.href}>
                      {r.label}
                    </HeaderLink>
                  </li>
                ) : (
                  <li key={r.label}>
                    <span aria-disabled="true" data-testid="soon" className={cn(small, "flex min-h-11 items-center gap-2 text-muted-foreground")}>
                      {r.label}
                      <span className="cut-sm px-1.5 py-px text-xs text-muted-foreground [--cut-border:var(--line-strong)] [--cut-fill:var(--surface-1)]">
                        Soon
                      </span>
                    </span>
                  </li>
                ),
              )}
            </ul>
          </Column>

          <Column title="Connect">
            <span className="cut-host">
              <a
                href={LINKEDIN_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Daneen Fortune on LinkedIn (opens in a new tab)"
                className={cn(headerText, "gap-2 px-0 hover:text-phosphor")}
              >
                <PixelBadgeIcon />
                [ LinkedIn ]
              </a>
            </span>
          </Column>
        </div>

        <div className="mt-8 border-t border-line pt-6">
          <p className={heading}>Tech stack</p>
          <ul aria-label="Tech stack" className="flex flex-wrap gap-2">
            {TECH_STACK.map((name) => (
              <li
                key={name}
                className="cut-sm px-2 py-1 font-mono text-sm uppercase tracking-[0.08em] text-text [--cut-border:var(--line-strong)] [--cut-fill:var(--surface-1)]"
              >
                {name}
              </li>
            ))}
          </ul>
          <p className={cn(small, "mt-3 text-muted-foreground")}>Rules enforced server-side. AI rivals play by the same rules as you.</p>
        </div>

        <div className="mt-8 grid gap-3 border-t border-line pt-6 font-mono text-sm uppercase tracking-[0.08em] md:grid-cols-2 lg:grid-cols-[auto_1fr_auto] lg:items-center lg:gap-6">
          <p className="text-text">{year === null ? "© GeoDominion" : `© ${year} GeoDominion`}</p>
          <div className="min-w-0 text-muted-foreground">
            <p>Commentary by Gemini (AI-generated)</p>
            <p className="break-words">
              Flags:{" "}
              <a href="https://github.com/lipis/flag-icons" className={textLink}>
                flag-icons
              </a>{" "}
              (MIT) · Effects:{" "}
              <a href="https://reactbits.dev" className={textLink}>
                React Bits
              </a>
            </p>
          </div>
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
          <p className="break-words text-text md:col-span-2 lg:col-span-2">
            &gt; Built by Daneen Fortune · UCT INF4001 · 2026
            <Cursor />
          </p>
          <p data-testid="build-tag" className="text-muted-foreground lg:text-right">
            {BUILD_TAG}
          </p>
        </div>
      </div>
    </footer>
  );
}
