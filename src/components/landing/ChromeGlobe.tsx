"use client";

import { useEffect, useRef } from "react";
import { advanceSpin, auraFor, AUTO_SPEED, buildLandSheet, CHROME, dragSpin, FRAGMENT, hexToVec3, SPHERE_R, TILT, UNIFORMS, VERTEX, type Spin } from "@/lib/globe/chrome";
import { isScrolling, subscribeScrolling } from "@/lib/scrollState";

/** The angle the still picture and the reduced-motion frame show: turned to Africa and Europe. */
const STILL_ANGLE = -0.35;

/**
 * The still chrome globe: plain SVG gradients and no script, so the server's picture and the browser's first render are the same, and what
 * stays if WebGL2 is unavailable or the context is lost. A dark backing, a green glow, a silver sphere with a highlight and a four-point glint.
 */
function StillChrome() {
  return (
    <svg viewBox="0 0 400 400" aria-hidden="true" focusable="false" className="absolute inset-0 size-full" data-testid="chrome-globe-static">
      <defs>
        <radialGradient id="cg-backing" cx="50%" cy="50%" r="50%">
          <stop offset="0.35" stopColor={CHROME.backing} stopOpacity="0.9" />
          <stop offset="1" stopColor={CHROME.backing} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="cg-aura" cx="50%" cy="50%" r="50%">
          <stop offset="0.6" stopColor={CHROME.green} stopOpacity="0.55" />
          <stop offset="0.8" stopColor={CHROME.lime} stopOpacity="0.14" />
          <stop offset="1" stopColor={CHROME.green} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="cg-sphere" cx="36%" cy="30%" r="78%">
          <stop offset="0" stopColor={CHROME.silverHi} />
          <stop offset="0.45" stopColor={CHROME.silverMid} />
          <stop offset="1" stopColor={CHROME.silverLo} />
        </radialGradient>
        <linearGradient id="cg-horizon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.5" stopColor={CHROME.white} stopOpacity="0" />
          <stop offset="0.66" stopColor={CHROME.tan} stopOpacity="0.32" />
          <stop offset="1" stopColor={CHROME.tan} stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <circle cx="200" cy="200" r="200" fill="url(#cg-backing)" />
      <circle cx="200" cy="200" r="168" fill="url(#cg-aura)" />
      <circle cx="200" cy="200" r={400 * SPHERE_R * 0.5} fill="url(#cg-sphere)" />
      <circle cx="200" cy="200" r={400 * SPHERE_R * 0.5} fill="url(#cg-horizon)" />
      <path d="M126 150 q22 -26 52 -30" stroke={CHROME.white} strokeOpacity="0.7" strokeWidth="9" strokeLinecap="round" fill="none" />
      <g stroke={CHROME.white} strokeLinecap="round" opacity="0.9">
        <path d="M150 128h22M161 117v22" strokeWidth="1.4" />
      </g>
    </svg>
  );
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  gl.deleteShader(shader);
  return null;
}

function link(gl: WebGL2RenderingContext) {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vertex || !fragment || !program) return null;
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.bindAttribLocation(program, 0, "aPosition");
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

/**
 * The landing hero's chrome globe (DESIGN.md 9.36): a shiny silver sphere drawn by one fragment shader on a full-screen quad (raw WebGL2): a
 * procedural environment it reflects, the continents engraved as recessed, warmer metal, a thin latitude/longitude grid, and a green aura
 * that changes with the angle and the speed. It turns once every 40 seconds; drag it to spin it, and it eases back to the automatic speed.
 * The server renders a still SVG with the same look (no script, no hydration mismatch); the canvas takes over after mount. If WebGL2 is
 * missing, a shader fails or the context is lost, the still stays. The pixel ratio is capped at 2, drawing pauses off screen, in a hidden
 * tab and while the page scrolls, and under reduced motion it draws one frame and ignores dragging. It never calls loseContext().
 */
export function ChromeGlobe({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    const box = host.current;
    if (!el || !box) return undefined;
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = el.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    } catch {
      gl = null;
    }
    if (!gl) {
      box.dataset.mode = "still";
      return undefined; // the still SVG stays
    }
    const g = gl;
    const program = link(g);
    if (!program) {
      box.dataset.mode = "still";
      return undefined;
    }
    const staticSvg = box.querySelector<SVGElement>("svg");
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const reduced = mq?.matches ?? false;
    box.dataset.mode = reduced ? "reduced" : "live";

    const loc: Record<string, WebGLUniformLocation | null> = {};
    for (const name of UNIFORMS) loc[name] = g.getUniformLocation(program, name);
    const buffer = g.createBuffer();
    const vao = g.createVertexArray();
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER, buffer);
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    g.bindVertexArray(null);
    const texture = g.createTexture();
    let hasLand = 0;

    const green = hexToVec3(CHROME.green);
    const lime = hexToVec3(CHROME.lime);
    const backing = hexToVec3(CHROME.backing);

    let spin: Spin = { angle: STILL_ANGLE, speed: AUTO_SPEED };
    let size = 0;
    let onScreen = true;
    let frame = 0;
    let last = 0;
    let dead = false;
    let lost = false;
    let dragging = false;
    let lastX = 0;
    let lastT = 0;

    const draw = () => {
      if (size === 0 || lost) return;
      const aura = auraFor(spin.angle, spin.speed);
      g.viewport(0, 0, el.width, el.height);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      g.useProgram(program);
      g.uniform2f(loc.uRes, el.width, el.height);
      g.uniform1f(loc.uRot, spin.angle);
      g.uniform1f(loc.uTilt, TILT);
      g.uniform1f(loc.uHasLand, hasLand);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, texture);
      g.uniform1i(loc.uLand, 0);
      g.uniform3f(loc.uAura, aura.hue, aura.size, aura.glow);
      g.uniform3fv(loc.uGreen, green);
      g.uniform3fv(loc.uLime, lime);
      g.uniform3fv(loc.uBacking, backing);
      g.bindVertexArray(vao);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.bindVertexArray(null);
      el.style.opacity = "1";
      if (staticSvg) staticSvg.style.opacity = "0";
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      if (isScrolling()) return; // the globe holds its frame while the page is being scrolled
      if (!dragging) spin = advanceSpin(spin, dt);
      draw();
    };
    const sync = () => {
      const want = !reduced && onScreen && !document.hidden && !lost;
      if (want && frame === 0) {
        last = 0;
        frame = requestAnimationFrame(tick);
      }
      if (!want && frame !== 0) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const resize = () => {
      size = box.clientWidth;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      el.width = Math.max(1, Math.round(size * dpr));
      el.height = Math.max(1, Math.round(size * dpr));
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      if (frame === 0) draw();
    };
    resize();

    const onLost = (event: Event) => {
      event.preventDefault();
      lost = true;
      box.dataset.mode = "still";
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      el.style.opacity = "0";
      if (staticSvg) staticSvg.style.opacity = "";
    };
    el.addEventListener("webglcontextlost", onLost);

    // dragging: the surface follows the pointer sideways; letting go keeps the speed, which eases back to the automatic one
    const onDown = (event: PointerEvent) => {
      if (reduced) return;
      dragging = true;
      lastX = event.clientX;
      lastT = performance.now();
      try {
        el.setPointerCapture(event.pointerId);
      } catch {
        // not every browser allows it; dragging still works while the pointer stays over the globe
      }
      el.style.cursor = "grabbing";
    };
    const onMove = (event: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      spin = dragSpin(spin, event.clientX - lastX, Math.max(0.001, (now - lastT) / 1000), (size * SPHERE_R) / 2);
      lastX = event.clientX;
      lastT = now;
      if (frame === 0) draw();
    };
    const onUp = () => {
      dragging = false;
      el.style.cursor = "grab";
    };
    if (!reduced) {
      el.style.cursor = "grab";
      el.addEventListener("pointerdown", onDown);
      el.addEventListener("pointermove", onMove);
      el.addEventListener("pointerup", onUp);
      el.addEventListener("pointercancel", onUp);
    }

    const sizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    sizeObserver?.observe(box);
    const visibility = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1]?.isIntersecting ?? true;
      sync();
    });
    visibility?.observe(box);
    document.addEventListener("visibilitychange", sync);
    const unsubscribe = subscribeScrolling(() => {});

    // draw once now (the metal without continents), then again when the land sheet is ready
    draw();
    sync();
    import("@/lib/globe/land").then(
      (m) => {
        if (dead || lost) return;
        const sheet = buildLandSheet(m.LAND);
        if (!sheet) return;
        g.bindTexture(g.TEXTURE_2D, texture);
        g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, sheet);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
        hasLand = 1;
        if (frame === 0) draw();
      },
      () => {
        // no outlines: the plain chrome sphere with its grid still draws
      },
    );

    return () => {
      dead = true;
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
      sizeObserver?.disconnect();
      visibility?.disconnect();
      document.removeEventListener("visibilitychange", sync);
      unsubscribe();
      el.removeEventListener("webglcontextlost", onLost);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      g.deleteTexture(texture);
      g.deleteBuffer(buffer);
      g.deleteVertexArray(vao);
      g.deleteProgram(program);
      // No loseContext() here: React dev mode runs this effect twice on the same canvas, and a lost context paints it blank.
      el.style.opacity = "0";
      if (staticSvg) staticSvg.style.opacity = "";
    };
  }, []);

  return (
    <div ref={host} data-testid="chrome-globe" aria-hidden="true" className={["relative aspect-square w-full", className].filter(Boolean).join(" ")}>
      <StillChrome />
      <canvas ref={canvas} width={400} height={400} className="absolute inset-0 opacity-0 [touch-action:pan-y]" data-testid="chrome-globe-canvas" />
    </div>
  );
}
