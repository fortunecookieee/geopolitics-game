import { Suspense } from "react";
import { resolveTheme, SOFT_CLUB, type ThemeName } from "@/lib/theme";

/**
 * Chooses the theme for a route, on the server (DESIGN.md 9.16). A route puts <ThemeMarker> in its page; when the theme is
 * soft-club it renders one hidden element, and soft-club.css switches the tokens on with `:root:has([data-theme-marker])`.
 * No script edits any markup, so server and browser always agree (no hydration mismatch). Leaving the page removes the marker,
 * so the next route is back on its own default.
 *
 * Reading the address parameter makes the answer known only at request time, so it sits in Suspense; until then the route's
 * own default is shown (the static page), and a different answer (`?theme=dark` on the landing page) replaces it as it streams in.
 */
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function ThemeMarkerView({ theme }: { theme: ThemeName }) {
  return theme === SOFT_CLUB ? <span hidden data-theme-marker={SOFT_CLUB} /> : null;
}

async function Resolved({ routeDefault, searchParams }: { routeDefault: ThemeName; searchParams: SearchParams }) {
  const params = await searchParams;
  return <ThemeMarkerView theme={resolveTheme(routeDefault, params.theme)} />;
}

export function ThemeMarker({ routeDefault, searchParams }: { routeDefault: ThemeName; searchParams: SearchParams }) {
  return (
    <Suspense fallback={<ThemeMarkerView theme={routeDefault} />}>
      <Resolved routeDefault={routeDefault} searchParams={searchParams} />
    </Suspense>
  );
}
