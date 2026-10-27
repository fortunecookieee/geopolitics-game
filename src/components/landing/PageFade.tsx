/**
 * The fade down the page (DESIGN.md 9.8): a pure CSS black gradient on a page-length overlay that scrolls with the
 * content (absolutely positioned inside <main>, not fixed; no scroll listeners). Clear over the hero, then darker until
 * it is nearly solid black about two screens down, leaving a faint hint of the dither near the footer. It sits above the
 * fixed background canvas and below all content, and ignores the pointer.
 */
export function PageFade() {
  return (
    <div
      aria-hidden="true"
      data-testid="page-fade"
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-full"
      style={{
        background:
          "linear-gradient(to bottom, transparent 0, transparent 70vh, color-mix(in srgb, var(--bg) 55%, transparent) 120vh, color-mix(in srgb, var(--bg) 90%, transparent) 200vh, color-mix(in srgb, var(--bg) 92%, transparent) 100%)",
      }}
    />
  );
}
