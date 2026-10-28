"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * The experimental theme switch (DESIGN.md 9.16). `?theme=soft-club` in the address turns the soft-club theme on for this
 * visit only: it sets data-theme on <html> after the page has hydrated (so the server HTML never differs), and nothing is
 * saved. Without the parameter nothing changes, so the dark theme is what a visitor gets. Moving between pages inside the
 * site keeps the theme (the page is not reloaded); a reload or a new visit without `?theme=` is dark again. `?theme=dark`
 * switches back at once.
 */
export const THEME_PARAM = "theme";
export const SOFT_CLUB = "soft-club";

export function ThemeFromUrl() {
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get(THEME_PARAM);
    if (value === SOFT_CLUB) document.documentElement.dataset.theme = SOFT_CLUB;
    else if (value !== null) delete document.documentElement.dataset.theme;
  }, []);
  return null;
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

/** True while the soft-club theme is on. The server and the first paint say false; it updates right after hydrating. */
export function useSoftClub(): boolean {
  return useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme === SOFT_CLUB, () => false);
}
