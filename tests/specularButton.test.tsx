// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SpecularButton from "@/components/vendor/SpecularButton";

let reduced = false;
let gl: "none" | "ok" | "badshader" = "none";
const lost = vi.fn();

// A WebGL2 stand-in: every call does nothing; shaders compile unless the test says they do not.
function fakeGl() {
  return new Proxy(
    {},
    {
      get: (_t, key: string) => {
        if (key === "getShaderParameter") return () => gl === "ok";
        if (key === "getProgramParameter") return () => gl === "ok";
        if (key === "createShader" || key === "createProgram" || key === "createBuffer" || key === "createVertexArray") return () => ({});
        if (key === "getExtension") return () => ({ loseContext: lost });
        if (/^[A-Z_]+$/.test(key)) return 1;
        return () => 1;
      },
    },
  );
}

beforeEach(() => {
  reduced = false;
  gl = "none";
  lost.mockReset();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduced && q.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((type: string) => (type === "webgl2" ? (gl === "none" ? null : fakeGl()) : null)) as never);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const props = { tint: "var(--fill-action)", tintOpacity: 0.95, fallbackFill: "var(--fill-action)", fallbackEdge: "var(--orange)" } as const;

describe("SpecularButton (vendored React Bits)", () => {
  it("is a button by default and a real link with `as`", () => {
    render(
      <>
        <SpecularButton {...props}>Press</SpecularButton>
        <SpecularButton {...props} as="a" href="/signup">
          Go
        </SpecularButton>
      </>,
    );
    expect(screen.getByRole("button", { name: "Press" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("link", { name: "Go" })).toHaveAttribute("href", "/signup");
  });

  it("the server markup is identical every time and has no fallback flag (the flag only appears after mount)", () => {
    const a = renderToString(<SpecularButton {...props}>Go</SpecularButton>);
    expect(a).toBe(renderToString(<SpecularButton {...props}>Go</SpecularButton>));
    expect(a).not.toContain("data-fallback");
    expect(a).toContain("specular-button__light");
  });

  it("no WebGL2: the button is finished (solid fill, thin edge via the fallback look) and onFailure('context') is called once, silently", () => {
    gl = "none";
    const failures: string[] = [];
    const errors = vi.spyOn(console, "error");
    render(<SpecularButton {...props} onFailure={(r: string) => failures.push(r)}>Go</SpecularButton>);
    const b = screen.getByRole("button", { name: "Go" });
    expect(b).toHaveAttribute("data-fallback");
    expect(failures).toEqual(["context"]);
    expect(b.style.getPropertyValue("--sb-fallback-fill")).toBe("var(--fill-action)");
    expect(b.style.getPropertyValue("--sb-fallback-edge")).toBe("var(--orange)");
    const css = readFileSync("src/components/vendor/SpecularButton.css", "utf8");
    expect(css).toMatch(/\.specular-button\[data-fallback\] \{\s*background: var\(--sb-fallback-fill\);\s*box-shadow: inset 0 0 0 1px var\(--sb-fallback-edge\);/);
    expect(css).toMatch(/\[data-fallback\] \.specular-button__light \{\s*display: none;/);
    expect(errors).not.toHaveBeenCalled();
  });

  it("a shader that does not compile also falls back", () => {
    gl = "badshader";
    const failures: string[] = [];
    render(<SpecularButton {...props} onFailure={(r: string) => failures.push(r)}>Go</SpecularButton>);
    expect(screen.getByRole("button")).toHaveAttribute("data-fallback");
    expect(failures).toEqual(["shader"]);
  });

  it("a working context keeps the light (no fallback flag) and the cleanup never calls loseContext()", () => {
    gl = "ok";
    const raf = vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    const { unmount } = render(<SpecularButton {...props}>Go</SpecularButton>);
    expect(screen.getByRole("button")).not.toHaveAttribute("data-fallback");
    unmount();
    expect(lost).not.toHaveBeenCalled();
    expect(raf).toHaveBeenCalled();
    expect(readFileSync("src/components/vendor/SpecularButton.tsx", "utf8")).not.toMatch(/\.loseContext\(\)/);
  });

  it("reduced motion: one still frame; the pointer neither steers the light nor adds frames", () => {
    gl = "ok";
    reduced = true;
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => frames.push(cb));
    render(<SpecularButton {...props} autoAnimate>Go</SpecularButton>);
    const first = frames.length;
    expect(first).toBeGreaterThan(0);
    act(() => void frames.shift()!(16)); // the still frame is drawn, and nothing asks for another
    const after = frames.length;
    act(() => void window.dispatchEvent(new PointerEvent("pointermove", { clientX: 5, clientY: 5 })));
    act(() => void screen.getByRole("button").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: 5, clientY: 5 })));
    expect(frames.length).toBe(after);
    expect(after).toBeLessThanOrEqual(1);
    const css = readFileSync("src/components/vendor/SpecularButton.css", "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.specular-button,\s*\.specular-button:active \{\s*transition: none;/);
  });

  it("pauses off screen (an IntersectionObserver is used) and the colours may be CSS variables", () => {
    const src = readFileSync("src/components/vendor/SpecularButton.tsx", "utf8");
    expect(src).toMatch(/new IntersectionObserver/);
    expect(src).toMatch(/var\\\(\|color-mix/);
    expect(src).toMatch(/^\/\/ @ts-nocheck/);
  });
});
