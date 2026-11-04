"use client";

import Link from "next/link";
import SpecularButton from "@/components/vendor/SpecularButton";

const LIGHT = "color-mix(in srgb, var(--orange) 45%, white)";

/**
 * The hero's one primary action (DESIGN.md 9.30): the React Bits SpecularButton as a real link, in our orange. The body is the
 * orange token at high opacity, the label is the dark on-fill colour in the mono font, and a light-orange edge follows the cursor
 * (idleIntensity 0.35, so a touch screen still shows a lit edge). All colours are tokens; the vendor resolves them for the canvas.
 * If WebGL2 is missing or fails (iPhone Safari) the vendor adds data-fallback and the button is a solid orange body with a thin
 * light-orange edge. Under reduced motion the light is one still frame.
 */
export function StartButton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <SpecularButton
      as={Link}
      href={href}
      size="lg"
      radius={3}
      tint="var(--fill-action)"
      tintOpacity={0.95}
      textColor="var(--on-action)"
      lineColor={LIGHT}
      baseColor="var(--edge-action)"
      intensity={1}
      idleIntensity={0.35}
      shineSize={12}
      shineFade={34}
      thickness={1.4}
      glow={0.6}
      fallbackFill="var(--fill-action)"
      fallbackEdge={LIGHT}
      style={{ fontFamily: "var(--font-mono)", textTransform: "uppercase", letterSpacing: "0.06em", fontSize: "0.875rem", fontWeight: 500, minHeight: "2.75rem" }}
    >
      {children}
    </SpecularButton>
  );
}
