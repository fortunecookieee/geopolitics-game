/** The blinking block cursor after a terminal line. Decorative; static under reduced motion. Use at most one per screen. */
export function Cursor() {
  return <span aria-hidden="true" data-testid="cursor" className="cursor-block text-phosphor" />;
}
