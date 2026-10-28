/**
 * The fade down the page (DESIGN.md 9.8): a pure CSS gradient on a page-length overlay that scrolls with the content
 * (absolutely positioned against <body>, so it covers the whole page including the footer and does not end in a hard line above it; not fixed; no scroll listeners). It is one continuous gradient from the top of the
 * page, so there is no seam where the hero ends (the hero used to have its own vignette, which made a visible band).
 * It darkens slowly: clear at the top, about a third dark one screen down and about two thirds dark three screens down,
 * never solid, so the dither stays visible all the way to the footer. It sits above the fixed background canvas and
 * below all content, and ignores the pointer.
 */
export function PageFade() {
  return (
    <div
      aria-hidden="true"
      data-testid="page-fade"
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-full"
      style={{
        background:
          "linear-gradient(to bottom, transparent 0, transparent 40vh, color-mix(in srgb, var(--bg) 30%, transparent) 130vh, color-mix(in srgb, var(--bg) 62%, transparent) 300vh, color-mix(in srgb, var(--bg) 70%, transparent) 100%)",
      }}
    />
  );
}
