// @vitest-environment jsdom
import "./helpers/dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import { GlobePanel, markersOf, startView } from "@/components/board/GlobePanel";
import { GLOBE } from "@/components/GlobeMark";
import { displayOf, type BoardEvent, type GameView } from "@/lib/board";
import { GLOBE_GREENS, MARKER_HALO, STRIKE } from "@/lib/globe/colors";
import { COORDS, coordsOf } from "@/lib/globe/coords";
import { globeFocus, type FocusInput, type GlobeFocus } from "@/lib/globe/focus";
import { LAND } from "@/lib/globe/land";
import {
  ARC_MS,
  CONQUEST_MS,
  DRIFT_DEG_PER_S,
  FADE_MS,
  PULSE_MS,
  ROTATE_MS,
  arcPoints,
  centreOn,
  easeInOutCubic,
  gridLines,
  lerpView,
  normLon,
  project,
  strikeRings,
  turnDegrees,
  visibleRuns,
} from "@/lib/globe/math";
import { GlobeScene, type Marker, type SceneFocus } from "@/lib/globe/scene";
import { OWNER_COLORS } from "@/lib/ownerColors";
import { colourDistance } from "./helpers/contrast";
import { HUMAN, ev, history, makeGame, resetSeq } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

// ---------------------------------------------------------------- data and colours

describe("the globe's data", () => {
  const reference = (JSON.parse(readFileSync("data/country-reference.json", "utf8")) as { countries: { code: string; name: string }[] }).countries;

  it("has a latitude and longitude for every country the game can pick (from the world-countries dataset, already a project dependency)", () => {
    const missing = reference.filter((c) => !coordsOf(c.code)).map((c) => c.code);
    expect(missing).toEqual([]);
    for (const [lat, lng] of Object.values(COORDS)) {
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);
      expect(lng).toBeGreaterThanOrEqual(-180);
      expect(lng).toBeLessThanOrEqual(180);
    }
    expect(coordsOf("NR")).toEqual([-0.53, 166.92]); // Nauru: tiny, so it is a marker, not a shape
    expect(coordsOf("XX")).toBeNull();
  });
  it("the land outlines are small, in range, and drawn from many rings", () => {
    expect(LAND.rings.length).toBeGreaterThan(150);
    expect(readFileSync("src/lib/globe/land.json").length).toBeLessThan(120_000);
    for (const ring of LAND.rings) {
      expect(ring.length % 2).toBe(0);
      expect(ring.length).toBeGreaterThanOrEqual(8);
      for (let i = 0; i < ring.length; i += 2) {
        expect(Math.abs(ring[i] * LAND.unit)).toBeLessThanOrEqual(180.1);
        expect(Math.abs(ring[i + 1] * LAND.unit)).toBeLessThanOrEqual(90.1);
      }
    }
  });
  it("adds no package: the projection is our own and the data comes from world-countries, which was already installed", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
    const all = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(all.filter((n) => /^d3|topojson|world-atlas|three|globe\.gl/.test(n))).toEqual([]);
    expect(pkg.devDependencies["world-countries"]).toBeDefined();
  });
});

describe("the colour rule", () => {
  it("the strike orange is at least 10 (OKLab x100) from every owner colour, so no token or test had to change", () => {
    const distances = OWNER_COLORS.map((c) => colourDistance(STRIKE, c));
    expect(Math.min(...distances)).toBeGreaterThanOrEqual(10);
    expect(Math.min(...distances)).toBeGreaterThan(11); // the measured margin to the owners (about 11.1, to gold; it was 18.9 to aqua when the strike was green)
  });
  it("the globe greens are the logo greens (GlobeMark)", () => {
    expect(GLOBE_GREENS).toEqual(GLOBE);
  });
  it("the colour-rule test itself is untouched: it still demands 10 between owner colours and every interface colour", () => {
    const src = readFileSync("tests/designTokens.test.ts", "utf8");
    expect(src).toContain("toBeGreaterThanOrEqual(10)");
    expect(src).not.toMatch(/strike|39ff14/i);
  });
});

// ---------------------------------------------------------------- the geometry

describe("the projection and the motion maths", () => {
  it("the centre of the view is the middle of the picture, facing us; the far side is hidden", () => {
    const view = { lon: 30, lat: 10 };
    const mid = project(10, 30, view);
    expect(mid.x).toBeCloseTo(0, 10);
    expect(mid.y).toBeCloseTo(0, 10);
    expect(mid.z).toBeCloseTo(1, 10);
    expect(project(-10, 210, view).z).toBeLessThan(0); // the antipode
    const level = { lon: 30, lat: 0 };
    expect(project(0, 120, level).x).toBeCloseTo(1, 9); // 90 degrees east of a level view is the right-hand edge
    expect(project(0, 120, level).z).toBeCloseTo(0, 9);
    expect(project(80, 30, view).y).toBeGreaterThan(0.8); // north is up
  });
  it("centreOn holds the latitude to +-60 and wraps the longitude", () => {
    expect(centreOn(75, 190)).toEqual({ lon: -170, lat: 60 });
    expect(centreOn(-80, -10)).toEqual({ lon: -10, lat: -60 });
    expect(normLon(540)).toBe(-180);
    expect(normLon(-190)).toBe(170);
  });
  it("turns the short way round the world, never the long way", () => {
    const half = lerpView({ lon: 170, lat: 0 }, { lon: -170, lat: 20 }, 0.5);
    expect(Math.abs(half.lon)).toBeCloseTo(180, 6); // through the date line, not back through 0
    expect(half.lat).toBeCloseTo(10, 6);
    expect(lerpView({ lon: 0, lat: 0 }, { lon: 90, lat: 0 }, 1).lon).toBeCloseTo(90, 9);
    expect(turnDegrees({ lon: 0, lat: 0 }, { lon: 90, lat: 0 })).toBeCloseTo(90, 6);
    expect(turnDegrees({ lon: 10, lat: 20 }, { lon: 10, lat: 20 })).toBeCloseTo(0, 6);
  });
  it("is eased: slow at the start and the end, exactly 0 and 1 at the ends", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 9);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.1);
    expect(easeInOutCubic(0.75)).toBeGreaterThan(0.9);
    expect(ROTATE_MS).toBeGreaterThanOrEqual(1200);
    expect(ROTATE_MS).toBeLessThanOrEqual(1500);
  });
  it("the arc runs along the great circle from the attacker to the target, lifted in the middle only", () => {
    const pts = arcPoints([0, 0], [0, 90], 10, 0.3);
    expect(pts).toHaveLength(11);
    expect(pts[0][0]).toBeCloseTo(0, 6);
    expect(pts[0][1]).toBeCloseTo(0, 6);
    expect(pts[10][1]).toBeCloseTo(90, 6);
    expect(pts[0][2]).toBeCloseTo(0, 9);
    expect(pts[10][2]).toBeCloseTo(0, 9);
    expect(pts[5][2]).toBeCloseTo(0.3, 9);
    expect(pts[5][1]).toBeCloseTo(45, 6);
    expect(arcPoints([10, 10], [10, 10], 4, 0.3)).toHaveLength(5); // same place: no division by zero
  });
  it("the graticule is cut where the earth turns away", () => {
    const runs = gridLines().flatMap((l) => visibleRuns(l, { lon: 0, lat: 0 }));
    expect(runs.length).toBeGreaterThan(8);
    for (const run of runs) for (const [x, y] of run) expect(Math.hypot(x, y)).toBeLessThanOrEqual(1.0000001);
  });
  it("the target's ring pulses for a few seconds and then holds steady; with reduced motion it is one still, thicker ring", () => {
    expect(PULSE_MS).toBeGreaterThanOrEqual(3000);
    expect(PULSE_MS).toBeLessThanOrEqual(6000);
    const early = strikeRings(250, false);
    expect(early).toHaveLength(2); // the steady ring plus an expanding, fading one
    expect(early[1].grow).toBeGreaterThan(0);
    expect(early[1].alpha).toBeLessThan(1);
    const later = strikeRings(PULSE_MS + 1, false);
    expect(later).toHaveLength(1);
    expect(later[0].alpha).toBeLessThan(1);
    const still = strikeRings(250, true);
    expect(still).toHaveLength(1);
    expect(still[0].grow).toBe(0);
    expect(still[0].width).toBeGreaterThan(strikeRings(250, false)[0].width); // thicker, since nothing moves
    // the pulse repeats each second
    expect(strikeRings(100, false)[1].grow).toBeCloseTo(strikeRings(1100, false)[1].grow, 9);
  });
});

// ---------------------------------------------------------------- the highlight logic

describe("what the globe looks at", () => {
  const g = makeGame();
  const owner = (code: string) => g.countries.find((c) => c.code === code)?.ownerId;
  const base = (over: Partial<FocusInput> = {}): FocusInput => ({
    selection: { mode: null, from: null, to: null },
    activeAttack: null,
    events: [],
    humanId: HUMAN,
    ownerOf: owner,
    ...over,
  });
  /** A rival (Egypt, p4) attacks `defender`. */
  const attack = (defender: string, actor = "p4", type = "attack_started") => {
    resetSeq(10);
    return [ev(type, { attackerCode: "EG", defenderCode: defender, attackerSoldiers: 5, defenderSoldiers: 3 }, { actorId: actor })];
  };

  it("picking an attack target turns to it, with the attacker if one is chosen", () => {
    const f = globeFocus(base({ selection: { mode: "attack", from: "DE", to: "BR" } }));
    expect(f).toEqual({ key: "pick:DE>BR", kind: "pick", target: "BR", attacker: "DE" });
    expect(globeFocus(base({ selection: { mode: "attack", from: null, to: "BR" } }))?.attacker).toBeNull();
  });
  it("choosing only the attacker, or any other kind of choice, does not move the globe", () => {
    expect(globeFocus(base({ selection: { mode: "attack", from: "DE", to: null } }))).toBeNull();
    expect(globeFocus(base({ selection: { mode: "transfer", from: "DE", to: "FR" } }))).toBeNull();
    expect(globeFocus(base({ selection: { mode: "reinforce", from: null, to: "DE" } }))).toBeNull();
  });
  it("the person's attack in progress keeps the target in view", () => {
    expect(globeFocus(base({ activeAttack: { attackerCode: "DE", defenderCode: "BR" } }))).toEqual({ key: "attack:DE>BR", kind: "battle", target: "BR", attacker: "DE" });
  });
  it("a rival attacking the person's country draws the globe (once per attack, not once per roll)", () => {
    const events = attack("DE");
    const f = globeFocus(base({ events }));
    expect(f).toEqual({ key: `attack#${events[0].seq}`, kind: "battle", target: "DE", attacker: "EG" });
    const rolled = [...events, ev("battle_round", { attackerCode: "EG", defenderCode: "DE" }, { actorId: "p4" })];
    expect(globeFocus(base({ events: rolled }))?.key).toBe(f?.key); // the same moment: no second turn
  });
  it("a rival attacking another rival does not move the owner's globe, but a spectator sees every attack", () => {
    const events = attack("JP");
    expect(globeFocus(base({ events }))).toBeNull();
    expect(globeFocus(base({ events, humanId: null }))?.target).toBe("JP");
  });
  it("the person's own attack events count too", () => {
    expect(globeFocus(base({ events: attack("JP", HUMAN) }))?.target).toBe("JP");
  });
  it("a conquest of the person's country shows the new owner; a conquest between rivals does not move the owner's globe", () => {
    const created = ev("game_created", { countries: g.countries.map((c) => ({ code: c.code, ownerId: c.ownerId })) }, { round: 1, actorId: null });
    const conquest = (defender: string) => ev("conquest", { attackerCode: "EG", defenderCode: defender, newOwnerId: "p4" }, { actorId: "p4" });
    const mine = conquest("DE");
    const f = globeFocus(base({ events: [created, mine] }));
    expect(f).toEqual({ key: `conquest#${mine.seq}`, kind: "conquest", target: "DE", attacker: "EG", newOwnerId: "p4" });
    expect(globeFocus(base({ events: [created, conquest("JP")] }))).toBeNull();
    expect(globeFocus(base({ events: [created, conquest("JP")], humanId: null }))?.kind).toBe("conquest");
  });
  it("priority: a picked target beats the attack in progress, which beats the newest event", () => {
    const events = attack("DE");
    const active = { attackerCode: "FR", defenderCode: "BR" };
    expect(globeFocus(base({ events, activeAttack: active }))?.target).toBe("BR");
    expect(globeFocus(base({ events, activeAttack: active, selection: { mode: "attack", from: "FR", to: "JP" } }))?.target).toBe("JP");
  });
  it("nothing else moves it: no events, or the newest event is not about a fight", () => {
    expect(globeFocus(base())).toBeNull();
    resetSeq(20);
    expect(globeFocus(base({ events: [ev("turn_ended", {}, { actorId: "p4" })] }))).toBeNull();
    expect(globeFocus(base({ events: [...attack("DE"), ev("attack_stopped", { attackerCode: "EG", defenderCode: "DE", reason: "stopped" }, { actorId: "p4" })] }))).toBeNull();
  });
});

// ---------------------------------------------------------------- the scene: motion and painting

/** A 2D context that records the arcs painted (where, how big, in which colour) and ignores everything else. */
function fakeContext() {
  const arcs: { x: number; y: number; r: number; strokeStyle: string; fillStyle: string; globalAlpha: number; lineWidth: number; shadowBlur: number }[] = [];
  // every stroke of a circle, as painted (the pen is read when stroke() is called): a glow is a wide, faint stroke under a thin, bright one
  const strokes: { x: number; y: number; r: number; strokeStyle: string; globalAlpha: number; lineWidth: number }[] = [];
  let lastArc = { x: 0, y: 0, r: 0 };
  let shadowUsed = false;
  const state: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1, strokeStyle: "", fillStyle: "", shadowBlur: 0 };
  const ctx = new Proxy(state, {
    get(t, p: string) {
      if (p === "stroke") return () => void strokes.push({ ...lastArc, strokeStyle: String(t.strokeStyle), globalAlpha: Number(t.globalAlpha), lineWidth: Number(t.lineWidth) });
      if (p === "arc") {
        return (x: number, y: number, r: number) => {
          lastArc = { x, y, r };
          arcs.push({ x, y, r, strokeStyle: String(t.strokeStyle), fillStyle: String(t.fillStyle), globalAlpha: Number(t.globalAlpha), lineWidth: Number(t.lineWidth), shadowBlur: Number(t.shadowBlur) });
        };
      }
      if (p === "createRadialGradient") return () => ({ addColorStop() {} });
      if (p in t) return t[p];
      return () => {};
    },
    set(t, p: string, v) {
      if (p === "shadowBlur" && Number(v) > 0) shadowUsed = true;
      t[p] = v;
      return true;
    },
  });
  return {
    ctx: ctx as unknown as CanvasRenderingContext2D,
    arcs,
    strokes,
    /** True if anything ever set a shadowBlur (the neon glow is two strokes, never a blur). */
    usedShadow: () => shadowUsed,
    /** The bright, thin neon rings (circles; the attack arc is a line, and the rim is far bigger than any ring; the flag discs' clip circles and the arc's head dot are smaller than any ring). */
    strike: () => strokes.filter((a) => a.strokeStyle.toLowerCase() === STRIKE && a.r >= 12 && a.r < 100 && a.lineWidth < 6),
    /** The wide, faint passes under them: the glow. */
    glows: () => strokes.filter((a) => a.strokeStyle.toLowerCase() === STRIKE && a.r >= 12 && a.r < 100 && a.lineWidth >= 6),
  };
}

const marker = (code: string, color: string = OWNER_COLORS[3]): Marker => ({ code, lat: COORDS[code][0], lng: COORDS[code][1], color, soldiers: 3 });
const markers = () => ["DE", "BR", "JP", "EG", "FR"].map((c) => marker(c));
const focusOn = (target: string, attacker: string | null = "DE", kind: SceneFocus["kind"] = "pick", key = `k-${target}`): SceneFocus => ({ key, kind, target, attacker });
const scene = (reducedMotion = false, view = { lon: 0, lat: 20 }) => {
  const s = new GlobeScene({ land: null, reducedMotion }, view);
  s.setMarkers(markers());
  return s;
};

describe("the globe's motion", () => {
  it("turns to the target over about 1.3 seconds, eased, and arrives exactly on it", () => {
    const s = scene();
    s.setFocus(focusOn("BR"), 1000);
    const brazil = centreOn(COORDS.BR[0], COORDS.BR[1]);
    expect(s.turning).toBe(true);
    expect(s.busy(1000)).toBe(true);
    s.advance(1000 + ROTATE_MS * 0.25, 16);
    const early = s.view;
    const startToEnd = Math.abs(normLon(brazil.lon - 0));
    expect(Math.abs(normLon(early.lon - 0))).toBeLessThan(startToEnd * 0.15); // eased in: far less than a quarter of the way
    s.advance(1000 + ROTATE_MS * 0.5, 16);
    expect(Math.abs(normLon(s.view.lon))).toBeCloseTo(startToEnd * 0.5, 0); // half way at half time
    s.advance(1000 + ROTATE_MS, 16);
    expect(s.view.lon).toBeCloseTo(brazil.lon, 6);
    expect(s.view.lat).toBeCloseTo(brazil.lat, 6);
    expect(s.turning).toBe(false);
  });
  it("is busy (one heavy animation) until the rotation, the arc and the pulses are over, and not after", () => {
    const s = scene();
    s.setFocus(focusOn("BR"), 0);
    expect(s.busy(ROTATE_MS + PULSE_MS - 10)).toBe(true);
    s.advance(ROTATE_MS, 16);
    expect(s.busy(ROTATE_MS + PULSE_MS + 10)).toBe(false); // the steady ring is still, so nothing needs animating
    expect(ARC_MS).toBeLessThan(PULSE_MS);
  });
  it("the same moment (same key) does not turn again; a new key does", () => {
    const s = scene();
    s.setFocus(focusOn("BR"), 0);
    s.advance(ROTATE_MS, 16);
    const arrived = { ...s.view };
    s.setFocus(focusOn("BR"), 5000);
    expect(s.turning).toBe(false);
    expect(s.view).toEqual(arrived);
    s.setFocus(focusOn("JP", "DE", "pick", "other"), 6000);
    expect(s.turning).toBe(true);
  });
  it("an already-facing target does not spin the globe for nothing", () => {
    const s = scene(false, centreOn(COORDS.BR[0], COORDS.BR[1]));
    s.setFocus(focusOn("BR"), 0);
    expect(s.turning).toBe(false);
  });
  it("idle it drifts slowly; it does not drift while a moment is shown or fading, and not at all under reduced motion", () => {
    const s = scene();
    s.advance(1000, 1000);
    expect(s.view.lon).toBeCloseTo(DRIFT_DEG_PER_S, 6);
    expect(DRIFT_DEG_PER_S).toBeLessThanOrEqual(5);
    const t = scene();
    t.setFocus(focusOn("BR"), 0);
    t.advance(ROTATE_MS, 16);
    const held = t.view.lon;
    t.advance(ROTATE_MS + 5000, 5000);
    expect(t.view.lon).toBe(held); // holding the target in the middle
    t.setFocus(null, 9000);
    t.advance(9100, 100);
    expect(t.view.lon).toBe(held); // fading out: still no drift
    expect(t.busy(9100)).toBe(true);
    t.advance(9000 + FADE_MS, 300);
    expect(t.busy(9000 + FADE_MS)).toBe(false);
    t.advance(9000 + FADE_MS + 1000, 1000);
    expect(t.view.lon).not.toBe(held); // idle again: drifting
    const r = scene(true);
    r.advance(5000, 5000);
    expect(r.view.lon).toBe(0);
  });
  it("reduced motion: jumps to the target at once, never spins, never reports itself busy", () => {
    const s = scene(true);
    s.setFocus(focusOn("BR"), 0);
    const brazil = centreOn(COORDS.BR[0], COORDS.BR[1]);
    expect(s.turning).toBe(false);
    expect(s.view.lon).toBeCloseTo(brazil.lon, 9);
    expect(s.view.lat).toBeCloseTo(brazil.lat, 9);
    expect(s.busy(0)).toBe(false);
    s.advance(50, 50);
    expect(s.view.lon).toBeCloseTo(brazil.lon, 9);
  });
  it("switching reduced motion on mid-turn stops the turn", () => {
    const s = scene();
    s.setFocus(focusOn("BR"), 0);
    s.setReducedMotion(true);
    expect(s.turning).toBe(false);
    expect(s.busy(10)).toBe(false);
  });
});

describe("the globe's painting", () => {
  const size = 448;
  it("pulses a neon ring on the target and a weaker one on the attacker, with the arc, once it has arrived", () => {
    const s = scene();
    s.setFocus(focusOn("BR", "DE"), 0);
    s.advance(ROTATE_MS, 16);
    const f = fakeContext();
    s.draw(f.ctx, size, ROTATE_MS + 200);
    const strike = f.strike();
    expect(strike.length).toBeGreaterThanOrEqual(2);
    const target = strike.filter((a) => Math.abs(a.x - size / 2) < 1 && Math.abs(a.y - size / 2) < 1); // the target is in the middle now
    expect(target.length).toBeGreaterThanOrEqual(2); // the steady ring and a pulse
    const attackerRing = strike.filter((a) => !target.includes(a));
    expect(attackerRing.length).toBe(1);
    expect(attackerRing[0].globalAlpha).toBeLessThan(Math.max(...target.map((a) => a.globalAlpha)));
    expect(attackerRing[0].lineWidth).toBeLessThan(Math.max(...target.map((a) => a.lineWidth)));
    const glows = f.glows();
    expect(glows.some((g) => Math.abs(g.x - size / 2) < 1 && Math.abs(g.y - size / 2) < 1)).toBe(true); // the target glows: a wide faint pass under the thin ring
    expect(glows.every((g) => g.globalAlpha < 0.3)).toBe(true);
    expect(glows.some((g) => !(Math.abs(g.x - size / 2) < 1 && Math.abs(g.y - size / 2) < 1))).toBe(false); // the attacker's ring has no glow
    expect(f.usedShadow()).toBe(false); // and no shadowBlur anywhere
  });
  it("draws no strike ring while the globe is still turning", () => {
    const s = scene();
    s.setFocus(focusOn("BR", "DE"), 0);
    const f = fakeContext();
    s.advance(500, 16);
    s.draw(f.ctx, size, 500);
    expect(f.strike()).toHaveLength(0);
  });
  it("after the pulse time only the steady ring is left on the target", () => {
    const s = scene();
    s.setFocus(focusOn("BR", null), 0);
    s.advance(ROTATE_MS, 16);
    const f = fakeContext();
    s.draw(f.ctx, size, ROTATE_MS + PULSE_MS + 500);
    expect(f.strike()).toHaveLength(1);
  });
  it("reduced motion: one still, thicker ring (and the attacker's weaker one), no pulse", () => {
    const calm = scene(true);
    calm.setFocus(focusOn("BR", "DE"), 0);
    const a = fakeContext();
    calm.draw(a.ctx, size, 100);
    const moving = scene();
    moving.setFocus(focusOn("BR", "DE"), 0);
    moving.advance(ROTATE_MS, 16);
    const b = fakeContext();
    moving.draw(b.ctx, size, ROTATE_MS + 100);
    expect(a.strike()).toHaveLength(2); // target + attacker, no pulse ring
    expect(Math.max(...a.strike().map((x) => x.lineWidth))).toBeGreaterThan(Math.max(...b.strike().map((x) => x.lineWidth)));
  });
  it("a conquest flashes the NEW owner's colour on the target, not the neon green", () => {
    const s = scene();
    const gold = OWNER_COLORS[0];
    s.setFocus({ key: "c1", kind: "conquest", target: "BR", attacker: "DE", ringColor: gold }, 0);
    s.advance(ROTATE_MS, 16);
    const f = fakeContext();
    s.draw(f.ctx, size, ROTATE_MS + 300);
    const flash = f.strokes.filter((a) => a.strokeStyle === gold && a.r > 13 && a.lineWidth < 6);
    expect(flash.length).toBeGreaterThanOrEqual(1);
    expect(f.glows()).toHaveLength(0); // only the attacker's weak ring is neon, and it has no glow
    expect(f.usedShadow()).toBe(false);
    expect(CONQUEST_MS).toBeLessThan(2000);
    const done = fakeContext();
    s.draw(done.ctx, size, ROTATE_MS + CONQUEST_MS + 50);
    expect(done.strokes.filter((a) => a.strokeStyle === gold && a.r > 13 && a.globalAlpha > 0.05)).toHaveLength(0); // over
  });
  it("what was showing fades out when the subject goes away", () => {
    const s = scene();
    s.setFocus(focusOn("BR", null), 0);
    s.advance(ROTATE_MS, 16);
    s.setFocus(null, 3000);
    const f = fakeContext();
    s.draw(f.ctx, size, 3000 + FADE_MS / 2);
    expect(f.strike().length).toBeGreaterThan(0);
    expect(Math.max(...f.strike().map((a) => a.globalAlpha))).toBeLessThan(1);
    s.advance(3000 + FADE_MS, 16);
    const gone = fakeContext();
    s.draw(gone.ctx, size, 3000 + FADE_MS + 10);
    expect(gone.strike()).toHaveLength(0);
  });
  it("a marker is a round flag disc with a ring in the owner's colour; the far side is not drawn", () => {
    const s = new GlobeScene({ land: null, reducedMotion: true }, centreOn(COORDS.DE[0], COORDS.DE[1]));
    s.setMarkers([marker("DE", OWNER_COLORS[0]), marker("NZ", OWNER_COLORS[4])]); // New Zealand is on the far side from Germany
    const f = fakeContext();
    s.draw(f.ctx, size, 0);
    expect(f.arcs.some((a) => a.strokeStyle === OWNER_COLORS[0])).toBe(true);
    expect(f.arcs.some((a) => a.strokeStyle === OWNER_COLORS[4])).toBe(false);
  });
});

// ---------------------------------------------------------------- the component: static first, canvas second

let rafQueue: Map<number, FrameRequestCallback>;
let rafId: number;
const realGetContext = HTMLCanvasElement.prototype.getContext;
const media = (reduce: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduced-motion"), media: q, addEventListener() {}, removeEventListener() {} }));
const flush = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
/** Runs the animation frames that are waiting, once, at `t` ms. */
const frames = (t: number) =>
  act(async () => {
    const waiting = [...rafQueue.entries()];
    rafQueue.clear();
    for (const [, cb] of waiting) cb(t);
  });

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 448 }); // jsdom has no layout
  rafQueue = new Map();
  rafId = 0;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    rafQueue.set(++rafId, cb);
    return rafId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => rafQueue.delete(id));
  media(false);
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
  HTMLCanvasElement.prototype.getContext = realGetContext;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const game = (over: Partial<GameView> = {}): GameView => {
  const g = makeGame(over);
  return { ...g, countries: g.countries.map((c) => (c.code === "FR" ? { ...c, ownerId: HUMAN, soldiers: 7 } : c)) };
};
const panel = (g = game(), focus: GlobeFocus | null = null) => <GlobePanel game={g} display={displayOf(g)} focus={focus} />;

describe("the globe component", () => {
  it("the still SVG is the first thing: sphere, graticule and a marker per visible country with the soldier count and an owner-colour ring", () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const g = game();
    const { container } = render(panel(g));
    const svg = screen.getByTestId("globe-static");
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    const shown = [...svg.querySelectorAll("[data-marker]")].map((m) => m.getAttribute("data-marker") as string);
    expect(shown).toContain("DE"); // the view starts on the person's own country
    expect(shown.length).toBeGreaterThan(2);
    const de = svg.querySelector('[data-marker="DE"]') as SVGElement;
    expect(de.querySelector("text")).toHaveTextContent("4");
    expect(de.querySelector("circle[stroke]")?.getAttribute("stroke")).toBe(OWNER_COLORS[0]); // the person is gold
    expect(de.querySelector("circle")?.getAttribute("fill")).toBe(MARKER_HALO); // on a dark backing, so a bright coastline never runs through it
    expect(de.querySelector("image")?.getAttribute("href")).toBe("/flags/de.svg");
    expect(container.querySelector("canvas")).toHaveAttribute("data-testid", "globe-canvas");
  });
  it("markers carry the owner colour and soldiers of what the board shows now (a conquest flips the colour)", () => {
    const g = game();
    const d = displayOf(g);
    expect(markersOf(g, d).find((m) => m.code === "BR")).toMatchObject({ color: OWNER_COLORS[2], soldiers: 2 }); // Brazil is p1: the second rival, slot 2
    d.countries.BR = { ownerId: HUMAN, soldiers: 5 };
    expect(markersOf(g, d).find((m) => m.code === "BR")).toMatchObject({ color: OWNER_COLORS[0], soldiers: 5 });
    expect(markersOf(g, d)).toHaveLength(10);
    expect(startView(g)).toEqual(centreOn(COORDS.DE[0], COORDS.DE[1]));
  });
  it("hydrates the server markup without a mismatch (the canvas only takes over inside the component, after mount)", async () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const g = game();
    const html = renderToString(panel(g));
    expect(html).toContain("globe-static");
    const host = document.createElement("div");
    host.innerHTML = html;
    document.body.appendChild(host);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () => {
      hydrateRoot(host, panel(g));
    });
    expect(errors).not.toHaveBeenCalled();
    expect(host.querySelector('[data-testid="globe-static"]')?.outerHTML).toBe(new DOMParser().parseFromString(html, "text/html").querySelector('[data-testid="globe-static"]')?.outerHTML);
    host.remove();
  });
  it("if the canvas cannot be used the still globe stays visible and nothing animates", async () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    render(panel());
    await flush();
    expect(screen.getByTestId("globe-canvas").style.opacity).not.toBe("1"); // stays at its CSS opacity-0
    expect(screen.getByTestId("globe-static").style.opacity).toBe("");
    expect(rafQueue.size).toBe(0);
  });
  it("if getContext throws the still globe stays too", async () => {
    HTMLCanvasElement.prototype.getContext = (() => {
      throw new Error("no canvas");
    }) as never;
    render(panel());
    await flush();
    expect(screen.getByTestId("globe-static").style.opacity).toBe("");
  });
  it("when the canvas works it paints, then replaces the SVG (after the outlines have loaded); idle frames are throttled", async () => {
    const f = fakeContext();
    HTMLCanvasElement.prototype.getContext = (() => f.ctx) as never;
    render(panel());
    await flush();
    expect(rafQueue.size).toBe(1); // one loop
    await frames(1000);
    expect(screen.getByTestId("globe-canvas").style.opacity).toBe("1");
    expect(screen.getByTestId("globe-static").style.opacity).toBe("0");
    const painted = f.arcs.length;
    await frames(1010); // 10ms later: idle, so skipped (about 30 frames a second)
    expect(f.arcs.length).toBe(painted);
    await frames(1050);
    expect(f.arcs.length).toBeGreaterThan(painted);
    expect(rafQueue.size).toBe(1); // still exactly one loop
  });
  it("pauses while the tab is hidden and when the panel is off screen, and resumes after", async () => {
    const f = fakeContext();
    HTMLCanvasElement.prototype.getContext = (() => f.ctx) as never;
    let notify: (e: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal("IntersectionObserver", class { constructor(cb: typeof notify) { notify = cb; } observe() {} disconnect() {} });
    render(panel());
    await flush();
    expect(rafQueue.size).toBe(1);
    act(() => notify([{ isIntersecting: false }]));
    expect(rafQueue.size).toBe(0);
    act(() => notify([{ isIntersecting: true }]));
    expect(rafQueue.size).toBe(1);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(rafQueue.size).toBe(0);
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(rafQueue.size).toBe(1);
  });
  it("reduced motion: no animation loop at all; it paints on change only, with a still ring on the target", async () => {
    media(true);
    const f = fakeContext();
    HTMLCanvasElement.prototype.getContext = (() => f.ctx) as never;
    const g = game();
    const focus: GlobeFocus = { key: "pick:FR>BR", kind: "pick", target: "BR", attacker: "FR" };
    const { rerender } = render(panel(g));
    await flush();
    await frames(100);
    expect(f.strike()).toHaveLength(0); // nothing to look at yet
    const before = f.arcs.length;
    await frames(2000); // time passes: nothing repaints by itself, nothing drifts
    expect(f.arcs.length).toBe(before);
    rerender(panel(g, focus));
    await frames(2100);
    expect(f.strike().length).toBe(2); // the target's still ring and the attacker's weaker one
    expect(rafQueue.size).toBe(0); // and no loop is running
    expect(screen.getByTestId("globe-caption")).toHaveTextContent("> FRANCE ATTACKS BRAZIL");
  });
  it("the caption says what it is looking at: a target, an attack, a conquest, or nothing", () => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never;
    const g = game();
    const { rerender } = render(panel(g));
    const text = () => screen.getByTestId("globe-caption").textContent?.replace(/ /g, "") ?? "";
    expect(text()).toBe("");
    rerender(panel(g, { key: "a", kind: "pick", target: "BR", attacker: null }));
    expect(text()).toBe("> TARGET: BRAZIL");
    rerender(panel(g, { key: "b", kind: "battle", target: "BR", attacker: "FR" }));
    expect(text()).toBe("> FRANCE ATTACKS BRAZIL");
    rerender(panel(g, { key: "c", kind: "conquest", target: "BR", attacker: "FR", newOwnerId: HUMAN }));
    expect(text()).toBe("> BRAZIL CONQUERED");
  });
  it("cleans up: unmounting stops the loop", async () => {
    const f = fakeContext();
    HTMLCanvasElement.prototype.getContext = (() => f.ctx) as never;
    const view = render(panel());
    await flush();
    expect(rafQueue.size).toBe(1);
    view.unmount();
    expect(rafQueue.size).toBe(0);
  });
});

// ---------------------------------------------------------------- on the board

describe("the globe on the board", () => {
  let current: GameView;
  let log: BoardEvent[];
  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = (() => null) as never; // the still globe is enough here
    window.localStorage.setItem("geodominion:how-to-play:v1", "1");
    current = game();
    log = history();
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/games/g1") return json({ game: current });
        if (url.startsWith("/api/games/g1/events")) return json({ events: log, hasMore: false, nextAfterSeq: log.length });
        if (url === "/api/games") return json({ games: [{ id: "g1" }] });
        if (url.endsWith("/advance")) return json({ game: current, events: [], revision: current.revision, moreNpcTurns: false });
        return new Response("{}", { status: 500 });
      }),
    );
  });
  async function open(signedIn = true) {
    const fake = fakeAuthService();
    fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
    render(
      <AuthProvider service={fake.service}>
        <BoardScreen gameId="g1" />
      </AuthProvider>,
    );
    await act(async () => {
      fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null);
      await new Promise((r) => setTimeout(r, 30));
    });
  }
  const card = (code: string) => screen.getByRole("list", { name: "Countries" }).querySelector(`[data-code="${code}"]`) as HTMLElement;

  it("heads the middle column with the country cards still the control (in the left one)", async () => {
    await open();
    const globe = screen.getByTestId("globe");
    expect(globe).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Countries" })).getAllByRole("listitem")).toHaveLength(10);
    // the cards are in the left column and the globe heads the middle one; in the page source the cards come first (so they stack first on a phone)
    const src = readFileSync("src/components/board/BoardScreen.tsx", "utf8");
    expect(src.indexOf('label="[ 02 ] Board"')).toBeLessThan(src.indexOf('label="[ 06 ] Globe"'));
    expect(src).toMatch(/max-lg:order-1">\s*<Section label="\[ 06 \] Globe" index=\{6\} collapsedOnPhone>/);
    expect(src).toMatch(/max-lg:order-1">\s*<Section label="\[ 02 \] Board"/);
  });
  it("picking an attack target points the globe at it, and cancelling lets go", async () => {
    await open();
    expect(screen.getByTestId("globe").querySelector("[data-focus]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Attack" }));
    fireEvent.click(within(card("FR")).getByRole("button"));
    expect(screen.getByTestId("globe-caption").textContent?.replace(/ /g, "")).toBe("");
    fireEvent.click(within(card("BR")).getByRole("button"));
    expect(screen.getByTestId("globe").querySelector("[data-focus]")).toHaveAttribute("data-focus", "pick:FR>BR");
    expect(screen.getByTestId("globe-caption")).toHaveTextContent("> FRANCE ATTACKS BRAZIL");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("globe").querySelector("[data-focus]")).toBeNull();
  });
  it("a rival attacking the person turns the globe to the person's country", async () => {
    resetSeq(3);
    log = [...history(), ev("turn_started", { playerId: "p4" }, { actorId: "p4" }), ev("attack_started", { attackerCode: "EG", defenderCode: "DE", attackerSoldiers: 5, defenderSoldiers: 4 }, { actorId: "p4" })];
    current = game({ isHumanTurn: false, currentPlayerId: "p4" });
    await open();
    expect(screen.getByTestId("globe-caption")).toHaveTextContent("> EGYPT ATTACKS GERMANY");
  });
  it("a spectator sees rivals fight each other on the globe", async () => {
    resetSeq(3);
    log = [...history(), ev("attack_started", { attackerCode: "EG", defenderCode: "JP", attackerSoldiers: 5, defenderSoldiers: 3 }, { actorId: "p4" })];
    current = game({ isHumanTurn: false, currentPlayerId: "p4" });
    await open(false);
    expect(screen.getByTestId("globe-caption")).toHaveTextContent("> EGYPT ATTACKS JAPAN");
  });
  it("is a collapsed section on phones (so it costs nothing until opened) and imports no WebGL", () => {
    for (const file of ["src/components/board/GlobePanel.tsx", "src/components/globe/NeonGlobe.tsx"]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/webgl|WebGL|three|d3-/);
      expect(src, file).not.toMatch(/Math\.random/);
    }
    expect(readFileSync("src/components/globe/NeonGlobe.tsx", "utf8")).toMatch(/getContext\("2d"\)/); // the one shared canvas
    expect(readFileSync("src/components/board/Section.tsx", "utf8")).toContain("collapsedOnPhone");
  });
});

describe("the documentation", () => {
  it("DESIGN.md has a Game globe section that records the data source, the timings and the colour result", () => {
    const design = readFileSync("DESIGN.md", "utf8");
    expect(design).toMatch(/^### 9\.26 Game globe/m);
    const section = design.slice(design.indexOf("### 9.26 Game globe"));
    for (const word of ["Canvas 2D", "no WebGL", "world-countries", "1.3 seconds", "reduced motion", "#39ff14", "18.9"]) expect(section.toLowerCase(), word).toContain(word.toLowerCase());
  });
  it("data/README.md names the two generated files and their licence", () => {
    const readme = readFileSync("data/README.md", "utf8");
    expect(readme).toContain("src/lib/globe/land.json");
    expect(readme).toContain("src/lib/globe/coords.json");
  });
});
