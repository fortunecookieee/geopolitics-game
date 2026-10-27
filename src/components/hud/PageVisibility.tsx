"use client";

import { useEffect } from "react";

/** Marks <html> with data-page-hidden while the tab is hidden, so every CSS animation pauses (DESIGN.md section 9). */
export function PageVisibility() {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      if (document.hidden) root.setAttribute("data-page-hidden", "");
      else root.removeAttribute("data-page-hidden");
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      root.removeAttribute("data-page-hidden");
    };
  }, []);
  return null;
}
