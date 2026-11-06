"use client";

import { useMemo } from "react";
import { ownerSlot, type Display, type GameView } from "@/lib/board";
import { MARKER_HALO, MARKER_TEXT, NEON } from "@/lib/globe/colors";
import { COORDS } from "@/lib/globe/coords";
import type { GlobeFocus } from "@/lib/globe/focus";
import { centreOn, project, type View } from "@/lib/globe/math";
import { BASE, DISC, MARKER_RING, RADIUS, type Marker, type SceneFocus } from "@/lib/globe/scene";
import { OWNER_COLORS } from "@/lib/ownerColors";
import { NeonGlobe, NeonStill } from "@/components/globe/NeonGlobe";

/** The markers for the ten countries from the game view and what the board is showing now (owner colour and soldiers). */
export function markersOf(game: GameView, display: Display): Marker[] {
  return game.countries.flatMap((c) => {
    const at = COORDS[c.code];
    if (!at) return [];
    const now = display.countries[c.code] ?? { ownerId: c.ownerId, soldiers: c.soldiers };
    return [{ code: c.code, lat: at[0], lng: at[1], soldiers: now.soldiers, color: OWNER_COLORS[Math.max(0, Math.min(9, ownerSlot(game.players, now.ownerId)))] }];
  });
}

/** The view the globe starts with (and the static picture shows): turned to the person's own country, else the first one. */
export function startView(game: GameView): View {
  const home = game.countries.find((c) => c.ownerId === game.humanPlayerId) ?? game.countries[0];
  const at = home ? COORDS[home.code] : undefined;
  return at ? centreOn(at[0], at[1]) : { lon: 0, lat: 20 };
}

const C = BASE / 2;
const R = BASE * RADIUS;

/** The ten markers on the still picture: the flag disc on a dark backing, the owner ring and the soldier count. */
function StillMarkers({ markers, view }: { markers: readonly Marker[]; view: View }) {
  const shown = markers
    .map((m) => ({ m, p: project(m.lat, m.lng, view) }))
    .filter(({ p }) => p.z > 0.02)
    .sort((a, b) => a.p.z - b.p.z);
  return (
    <>
      <defs>
        {shown.map(({ m }) => (
          <clipPath key={m.code} id={`globe-clip-${m.code}`}>
            <circle r={DISC} />
          </clipPath>
        ))}
      </defs>
      {shown.map(({ m, p }) => (
        <g key={m.code} data-marker={m.code} transform={`translate(${(C + R * p.x).toFixed(1)} ${(C - R * p.y).toFixed(1)})`}>
          <circle r={MARKER_RING + 2.5} fill={MARKER_HALO} />
          <g clipPath={`url(#globe-clip-${m.code})`}>
            <rect x={-DISC} y={-DISC} width={DISC * 2} height={DISC * 2} fill={NEON.ocean.core} />
            <image href={`/flags/${m.code.toLowerCase()}.svg`} x={-DISC * (4 / 3)} y={-DISC} width={DISC * (8 / 3)} height={DISC * 2} preserveAspectRatio="none" />
          </g>
          <circle r={MARKER_RING} fill="none" stroke={m.color} strokeWidth={2} />
          <text x={MARKER_RING + 4} y={0} dominantBaseline="central" fontSize={12} fontWeight={600} fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace" fill={MARKER_TEXT} stroke={MARKER_HALO} strokeWidth={3} paintOrder="stroke">
            {m.soldiers}
          </text>
        </g>
      ))}
    </>
  );
}

/** The one line under the globe: what it is looking at. */
function caption(game: GameView, focus: GlobeFocus | null): string | null {
  if (!focus) return null;
  const name = (code: string | null) => game.countries.find((c) => c.code === code)?.name.toUpperCase() ?? "?";
  if (focus.kind === "conquest") return `> ${name(focus.target)} CONQUERED`;
  return focus.attacker ? `> ${name(focus.attacker)} ATTACKS ${name(focus.target)}` : `> TARGET: ${name(focus.target)}`;
}

/**
 * The attack globe (DESIGN.md "Game globe", restyled as the neon globe in 9.36): the shared NeonGlobe with the game's markers and focus.
 * The country cards stay the control; this only shows. When an attack target is picked, or a rival attacks the person, it turns to the
 * target (about 1.3s), draws an arc from the attacker and pulses a neon ring; a conquest flashes the new owner's colour. Idle it drifts
 * slowly, and it can be dragged. The still SVG is the server markup and the fallback.
 */
export function GlobePanel({ game, display, focus }: { game: GameView; display: Display; focus: GlobeFocus | null }) {
  const markers = useMemo(() => markersOf(game, display), [game, display]);
  // The still picture shows the start view and never changes, so it is the same on the server and in the browser.
  const first = useMemo(() => startView(game), [game]);

  // The new owner's colour for a conquest flash.
  const ringColor = focus?.newOwnerId ? OWNER_COLORS[Math.max(0, Math.min(9, ownerSlot(game.players, focus.newOwnerId)))] : undefined;
  const sceneFocus: SceneFocus | null = focus ? { key: focus.key, kind: focus.kind, target: focus.target, attacker: focus.attacker, ringColor } : null;

  const text = caption(game, focus);
  return (
    <figure className="flex flex-col gap-2" data-testid="globe">
      <NeonGlobe
        markers={markers}
        focus={sceneFocus}
        startView={first}
        focusKey={focus?.key ?? null}
        still={
          <NeonStill view={first}>
            <StillMarkers markers={markers} view={first} />
          </NeonStill>
        }
        className="mx-auto w-full max-w-[28rem] lg:w-[64%] lg:max-w-none"
      />
      <figcaption data-testid="globe-caption" className="min-h-5 text-center font-mono text-xs uppercase tracking-[0.08em] text-muted-foreground">
        {text ?? "\u00a0"}
      </figcaption>
    </figure>
  );
}
