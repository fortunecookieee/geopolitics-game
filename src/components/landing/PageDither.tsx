/**
 * The static dither below the landing hero (DESIGN.md 9.8): three stacked bands, dense, medium and sparse, that fade
 * into plain black about 1.5 screens below the hero. Pure CSS (`dither-band` and friends in globals.css): no animation,
 * no JavaScript, no canvas. Decorative, behind all content, ignores the pointer. One absolutely positioned wrapper inside
 * the page (not fixed), so it scrolls with the page and never repaints on scroll. Tune it with --dither-strength.
 */
export function PageDither() {
  return (
    <div aria-hidden="true" data-testid="page-dither" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[150vh] overflow-hidden">
      <div className="dither-band dither-dense" />
      <div className="dither-band dither-medium" />
      <div className="dither-band dither-sparse" />
    </div>
  );
}
