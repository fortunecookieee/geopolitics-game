// The landing hero's chrome globe (no React): the maths and the shader of a shiny silver sphere drawn on one full-screen quad with raw WebGL2.
// Everything that can be tested without a GPU lives here as plain functions: the spin (auto-rotation, dragging, inertia), how the green aura
// responds to the angle and the speed, the palette and the land sheet. Plain module, so colours may be hex (components may not hold them).
import { PIXEL_GREEN } from "./colors";
import { fillLand } from "./hero";
import type { Land } from "./land";

/** One turn every 40 seconds. */
export const AUTO_TURN_S = 40;
export const AUTO_SPEED = (Math.PI * 2) / AUTO_TURN_S; // radians per second
/** The fastest the globe may spin after a flick (about two turns a second). */
export const MAX_SPEED = Math.PI * 4;
/** How long, in seconds, the speed takes to ease back to the automatic one after a release (a time constant). */
export const EASE_S = 1.4;
/** The tilt of the axis towards the viewer, in radians (about 18 degrees). */
export const TILT = 0.31;
/** The sphere's radius as a fraction of the canvas half-size (the rest is the aura and the dark backing). */
export const SPHERE_R = 0.62;

export interface Spin {
  /** Rotation about the vertical axis, radians. */
  angle: number;
  /** Radians per second. */
  speed: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Moves the spin on by `dt` seconds when nobody is dragging: the speed eases back to the automatic one and the angle follows it. */
export function advanceSpin(s: Spin, dt: number): Spin {
  const k = 1 - Math.exp(-Math.max(0, dt) / EASE_S);
  const speed = s.speed + (AUTO_SPEED - s.speed) * k;
  return { angle: s.angle + speed * Math.max(0, dt), speed };
}

/** A drag of `dxPx` pixels over `dt` seconds on a globe whose radius is `radiusPx` pixels: the surface follows the pointer, and the speed is remembered for the inertia. */
export function dragSpin(s: Spin, dxPx: number, dt: number, radiusPx: number): Spin {
  const dAngle = dxPx / Math.max(1, radiusPx);
  const v = dt > 0 ? clamp(dAngle / dt, -MAX_SPEED, MAX_SPEED) : s.speed;
  return { angle: s.angle + dAngle, speed: s.speed * 0.5 + v * 0.5 };
}

export interface Aura {
  /** 0 = the interface green, 1 = pale lime-white. */
  hue: number;
  /** How far the glow reaches (1 = normal). */
  size: number;
  /** How bright it is (0 to 1.2). */
  glow: number;
}

/**
 * The aura for an angle and a speed. It never stands still: the hue slides between the interface green and a pale lime-white about three times
 * a turn, the glow swells a little with the angle, and it grows and brightens as the globe is spun faster than its automatic speed.
 */
export function auraFor(angle: number, speed: number): Aura {
  const fast = clamp((Math.abs(speed) - AUTO_SPEED) / (MAX_SPEED - AUTO_SPEED), 0, 1);
  return {
    hue: 0.5 + 0.5 * Math.sin(angle * 3 + 0.6),
    size: 0.9 + 0.12 * Math.sin(angle * 2) + 0.7 * fast,
    glow: 0.62 + 0.1 * Math.sin(angle * 5 + 1) + 0.45 * fast,
  };
}

/** The palette. The green is the interface green (--phosphor, a test keeps them equal); the lime is its pale end. No teal, no orange. */
export const CHROME = {
  green: PIXEL_GREEN,
  lime: "#eafbd0",
  silverHi: "#f4f7fb",
  silverMid: "#a8afb8",
  silverLo: "#454a51",
  backing: "#070707",
  white: "#ffffff",
  tan: "#c8a679",
} as const;

export function hexToVec3(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The land as a white-on-transparent equirectangular sheet (north at the top), to upload as a texture. Null when a canvas cannot be used. */
export function buildLandSheet(land: Land, w = 1024, h = 512): HTMLCanvasElement | null {
  try {
    const sheet = document.createElement("canvas");
    sheet.width = w;
    sheet.height = h;
    const ctx = sheet.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    fillLand(ctx, land, w, h);
    return sheet;
  } catch {
    return null;
  }
}

export const VERTEX = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

export const UNIFORMS = ["uRes", "uRot", "uTilt", "uLand", "uHasLand", "uAura", "uGreen", "uLime", "uBacking"] as const;

export const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uRot;
uniform float uTilt;
uniform sampler2D uLand;
uniform float uHasLand;
uniform vec3 uAura;     // x hue (0 green, 1 pale lime), y size, z glow
uniform vec3 uGreen;
uniform vec3 uLime;
uniform vec3 uBacking;
out vec4 outColor;

const float R = ${SPHERE_R.toFixed(2)};
const float PI = 3.14159265;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

float softbox(vec3 d, vec3 c, float w, float h) {
  vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), c));
  vec3 b = cross(c, t);
  float x = dot(d, t);
  float y = dot(d, b);
  float f = smoothstep(0.0, 0.25, dot(d, c));
  return f * (1.0 - smoothstep(w * 0.6, w, abs(x))) * (1.0 - smoothstep(h * 0.6, h, abs(y)));
}

// The procedural environment the chrome reflects: a cool white sky, a warm tan lower half with a soft horizon band, two soft light boxes
// and (only for the sharp pass) a small bright glint with a thin four-point star.
vec3 environment(vec3 d, float sharp) {
  float y = d.y;
  vec3 sky = mix(vec3(0.90, 0.95, 1.0), vec3(0.62, 0.74, 0.92), smoothstep(0.0, 0.95, y));
  vec3 ground = mix(vec3(0.74, 0.60, 0.42), vec3(0.20, 0.14, 0.09), smoothstep(0.0, -0.95, y));
  vec3 col = y > 0.0 ? sky : ground;
  col = mix(ground, sky, smoothstep(-0.06, 0.06, y));
  col += vec3(1.0, 0.92, 0.76) * exp(-(y / 0.075) * (y / 0.075)) * 0.6;
  col += softbox(d, normalize(vec3(-0.68, 0.52, 0.52)), 0.30, 0.16) * vec3(1.0) * 1.7;
  col += softbox(d, normalize(vec3(0.74, 0.22, 0.64)), 0.15, 0.26) * vec3(1.0, 0.97, 0.92) * 1.3;
  if (sharp > 0.5) {
    vec3 g = normalize(vec3(0.40, 0.50, 0.77));
    vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), g));
    vec3 b = cross(g, t);
    float a = dot(d, t);
    float c = dot(d, b);
    float front = step(0.0, dot(d, g));
    float core = exp(-(a * a + c * c) * 3200.0);
    float star = exp(-abs(a) * 38.0) * exp(-abs(c) * 520.0) + exp(-abs(c) * 38.0) * exp(-abs(a) * 520.0);
    col += vec3(1.0) * (core * 7.0 + star * 2.2) * front;
  }
  return col;
}

mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

vec2 sphereUV(vec3 o) {
  float lon = atan(o.x, o.z);
  float lat = asin(clamp(o.y, -1.0, 1.0));
  return vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
}
float landAt(vec3 o) {
  if (uHasLand < 0.5) return 0.0;
  return textureLod(uLand, sphereUV(o), 0.0).a;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / (0.5 * uRes.y);
  float q = length(p) / R;
  vec3 auraCol = mix(uGreen, uLime, uAura.x);

  // dark radial backing and vignette, so the sphere stands out from the dither; it fades to nothing before the canvas edge
  float backing = (1.0 - smoothstep(0.5, 1.5, q)) * 0.88;
  // the aura: a glow outside the rim, with lobes that turn with the globe
  float ang = atan(p.y, p.x);
  float lobes = 0.8 + 0.2 * sin(ang * 3.0 - uRot * 2.0);
  float reach = 3.4 / max(uAura.y, 0.2);
  float aura = exp(-max(q - 1.0, 0.0) * reach) * (1.0 - smoothstep(1.2, 1.62, q)) * uAura.z * lobes;
  float alpha = backing;
  vec3 premult = uBacking * backing;

  if (q < 1.0) {
    vec3 n = vec3(p / R, sqrt(max(0.0, 1.0 - q * q)));
    mat3 toObj = transpose(rotX(uTilt) * rotY(uRot));
    vec3 o = toObj * n;
    // engraved land: recessed, with a bump from the mask's slope
    float land = landAt(o);
    float e = 0.012;
    float gx = landAt(normalize(o + vec3(e, 0.0, 0.0))) - landAt(normalize(o - vec3(e, 0.0, 0.0)));
    float gy = landAt(normalize(o + vec3(0.0, e, 0.0))) - landAt(normalize(o - vec3(0.0, e, 0.0)));
    float gz = landAt(normalize(o + vec3(0.0, 0.0, e))) - landAt(normalize(o - vec3(0.0, 0.0, e)));
    vec3 bump = (rotX(uTilt) * rotY(uRot)) * vec3(gx, gy, gz);
    // slight roughness variation from a soft noise on the object
    float rough = 0.07 + 0.09 * vnoise(o * 7.0) + land * 0.30;
    vec3 grain = (vec3(vnoise(o * 38.0), vnoise(o * 38.0 + 7.1), vnoise(o * 38.0 + 3.3)) - 0.5) * 0.045;
    n = normalize(n - bump * 5.5 + grain);
    vec3 v = vec3(0.0, 0.0, 1.0);
    vec3 r = reflect(-v, n);
    vec3 sharpEnv = environment(r, 1.0);
    vec3 softEnv = environment(normalize(r + (vec3(vnoise(o * 5.0), vnoise(o * 5.0 + 4.0), vnoise(o * 5.0 + 9.0)) - 0.5) * 0.6), 0.0);
    vec3 refl = mix(sharpEnv, softEnv, clamp(rough * 2.4, 0.0, 1.0));
    vec3 silver = vec3(0.86, 0.88, 0.92);
    vec3 warm = vec3(0.60, 0.50, 0.40);
    vec3 tint = mix(silver, warm, land * 0.8);
    vec3 shade = refl * tint * mix(1.0, 0.62, land);
    // a thin latitude / longitude grid, engraved into the metal
    float lon = atan(o.x, o.z) / (2.0 * PI) * 12.0;
    float lat = asin(clamp(o.y, -1.0, 1.0)) / PI * 6.0;
    float gLon = min(abs(fract(lon + 0.5) - 0.5), 0.5);
    float gLat = min(abs(fract(lat + 0.5) - 0.5), 0.5);
    float grid = 1.0 - smoothstep(0.0, 0.035, min(gLon * (1.0 / max(sqrt(1.0 - o.y * o.y), 0.15)), gLat));
    shade *= 1.0 - grid * 0.22;
    // fresnel rim: the edge picks up the aura
    float fres = pow(max(1.0 - n.z, 0.0), 3.0);
    shade = mix(shade, shade * 1.15 + auraCol * 0.55, fres * 0.55);
    shade = shade / (1.0 + shade * 0.18); // soft shoulder so the light boxes do not burn out
    float edge = 1.0 - smoothstep(0.985, 1.0, q);
    premult = mix(premult, shade, edge);
    alpha = mix(alpha, 1.0, edge);
  }
  // the glow is added on top of everything outside the sphere
  vec3 glow = auraCol * aura * (q >= 1.0 ? 1.0 : 0.0);
  premult += glow;
  alpha = clamp(alpha + aura * (q >= 1.0 ? 0.9 : 0.0), 0.0, 1.0);
  outColor = vec4(premult, alpha);
}`;
