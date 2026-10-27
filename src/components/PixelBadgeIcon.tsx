import { cn } from "cn";

/**
 * Pixel icons are drawn in-house (DESIGN.md "Footer"): small SVGs of square pixels from an editable string grid, in
 * currentColor, with no icon package or icon font. This one is an original 8-bit "operator badge": a boxed frame with a
 * pixel head and shoulders. Edit the pixels by changing the rows below ("#" = pixel, "." = empty); every row must be
 * as long as the grid is tall.
 */
export const OPERATOR_BADGE: readonly string[] = [
  "############",
  "#..........#",
  "#....##....#",
  "#...####...#",
  "#...####...#",
  "#....##....#",
  "#..........#",
  "#..######..#",
  "#.########.#",
  "#.########.#",
  "#..........#",
  "############",
];

export function PixelBadgeIcon({ grid = OPERATOR_BADGE, className }: { grid?: readonly string[]; className?: string }) {
  const size = grid.length;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
      fill="currentColor"
      className={cn("size-6 shrink-0 md:size-5", className)}
    >
      {grid.flatMap((row, y) =>
        Array.from(row).map((cell, x) => (cell === "#" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null)),
      )}
    </svg>
  );
}
