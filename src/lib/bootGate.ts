/**
 * The boot gate (DESIGN.md 9.11). The boot screen is a React component that only exists after the page has loaded, so on a
 * first visit the landing page used to paint first and the screen appeared about a second later. To fix that, a tiny script in
 * the document head runs BEFORE the first paint and, on the landing route, on the first visit of a session, with motion allowed,
 * sets data-boot="pending" on <html>. CSS (globals.css) then covers the page in black and hides the landing content at once.
 * The boot screen takes over from the same state and clears the attribute when it ends ("leaving" while it fades out).
 * Everything else (repeat visits, reduced motion, other routes, no script) never gets the attribute, so nothing is hidden.
 */
export const BOOT_SEEN_KEY = "geodominion:boot-seen";
export const BOOT_ATTRIBUTE = "data-boot";

/** The script as text. It must stay tiny, dependency-free and wrapped in try/catch: a failure must never break the page. */
export const BOOT_SCRIPT = `(function(){try{if(location.pathname!=="/")return;if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;var seen=false;try{seen=window.sessionStorage.getItem("${BOOT_SEEN_KEY}")==="1"}catch(e){}if(seen)return;document.documentElement.setAttribute("${BOOT_ATTRIBUTE}","pending")}catch(e){}})();`;

export type BootGate = "pending" | "leaving";

/** Sets or clears the attribute (null clears). Never throws. Setting it is refused anywhere but the landing page. */
export function setBootGate(value: BootGate | null): void {
  try {
    if (value !== null && window.location.pathname !== "/") return;
    const root = document.documentElement;
    if (value === null) root.removeAttribute(BOOT_ATTRIBUTE);
    else root.setAttribute(BOOT_ATTRIBUTE, value);
  } catch {
    // nothing to do
  }
}
