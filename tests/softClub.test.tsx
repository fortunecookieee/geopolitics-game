// @vitest-environment jsdom
import "./helpers/dom";
import { act, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { DITHER_BACKGROUND, DITHER_WAVE, SOFT_CLUB_DITHER_BACKGROUND, SOFT_CLUB_DITHER_WAVE } from "@/components/BackgroundDither";
import { LandingPage } from "@/components/landing/LandingPage";
import { ThemeMarkerView } from "@/components/ThemeMarker";
import { useSoftClub } from "@/components/useSoftClub";
import { resolveTheme } from "@/lib/theme";
import { contrast } from "./helpers/contrast";
import { fakeAuthService } from "./helpers/fakeAuth";

// The soft-club theme (DESIGN.md 9.16): the landing page's default, a preview elsewhere; the dark theme must not change.

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
// The three canvases draw only after mount (and need a real GPU), so they are stood in for here.
vi.mock("@/components/ReflectiveCard", async () => {
  const React = await import("react");
  return { default: (props: { children: React.ReactNode }) => React.createElement("div", { "data-testid": "reflective-card" }, props.children) };
});
vi.mock("@/components/Dither", async () => {
  const React = await import("react");
  return { default: () => React.createElement("canvas") };
});
vi.mock("@/components/Radar", async () => {
  const React = await import("react");
  return { default: () => React.createElement("canvas") };
});

const globals = readFileSync("src/app/globals.css", "utf8");
const soft = readFileSync("src/app/soft-club.css", "utf8");
const block = (css: string, open: RegExp) => open.exec(css)![1];
const tokensOf = (body: string) => Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].replace(/\s*\/\*.*$/, "").trim()]));
const dark = tokensOf(block(globals, /:root\s*\{([\s\S]*?)\n\}/));
const light = tokensOf(block(soft, /:root:has\(\[data-theme-marker="soft-club"\]\) \{([\s\S]*?)\n\}/));

describe("the dark tokens are unchanged", () => {
  it("every colour token has exactly the value it had before the experiment", () => {
    const before: Record<string, string> = {
      bg: "#070707", "surface-1": "#0d0e0e", "surface-2": "#151716", "surface-3": "#1d201f", text: "#d6d6d0", muted: "#a8aba9", faint: "#777a78",
      grey: "#c5c8c6", phosphor: "#1bac3d", orange: "#c86019", gold: "#f0d947", danger: "#ff5a4d", line: "#2d2f2e", "line-strong": "#696b69",
      "control-border": "#7c7f7d", "on-fill": "#050505", "dither-wave": "#9cae86", "bg-strength": "0.9",
      "owner-1": "#f0d947", "owner-2": "#df6df8", "owner-3": "#00f9db", "owner-4": "#19affe", "owner-5": "#a39adf", "owner-6": "#f3a3bb",
      "owner-7": "#e7b375", "owner-8": "#98b224", "owner-9": "#ff33a0", "owner-10": "#ae8c3e",
    };
    for (const [name, value] of Object.entries(before)) expect(dark[name], `--${name}`).toBe(value);
  });

  it("the button tokens resolve to the colours the buttons always had", () => {
    expect(dark["fill-primary"]).toBe("var(--phosphor)");
    expect(dark["edge-primary"]).toBe("var(--phosphor)");
    expect(dark["on-primary"]).toBe("var(--on-fill)");
    expect(dark["fill-action"]).toBe("var(--orange)");
    expect(dark["edge-action"]).toBe("var(--orange)");
    expect(dark["on-action"]).toBe("var(--on-fill)");
  });

  it("every rule in soft-club.css needs the soft-club marker, so without it none of it applies", () => {
    const css = soft.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...css.matchAll(/(^|\})\s*([^{}@]+)\{/gm)].map((m) => m[2].trim()).filter((x) => !/^\d+%|^from|^to/.test(x));
    expect(selectors.length).toBeGreaterThan(15);
    for (const sel of selectors) for (const part of sel.split(/,\s*\n/)) expect(part.trim(), part).toMatch(/^:root:has\(\[data-theme-marker="soft-club"\]\)/);
  });
});

describe("which theme a route shows is decided on the server", () => {
  it("resolveTheme: the route's default, unless ?theme=soft-club or ?theme=dark says otherwise", () => {
    expect(resolveTheme("soft-club", undefined)).toBe("soft-club");
    expect(resolveTheme("soft-club", "dark")).toBe("dark");
    expect(resolveTheme("dark", undefined)).toBe("dark");
    expect(resolveTheme("dark", "soft-club")).toBe("soft-club");
    expect(resolveTheme("dark", ["soft-club", "dark"])).toBe("soft-club");
    expect(resolveTheme("soft-club", "banana")).toBe("soft-club");
    expect(resolveTheme("dark", "banana")).toBe("dark");
  });

  it("the marker is one hidden element for soft-club and nothing for dark", () => {
    const a = render(<ThemeMarkerView theme="soft-club" />);
    expect(a.container.querySelector("[data-theme-marker='soft-club'][hidden]")).not.toBeNull();
    a.unmount();
    const b = render(<ThemeMarkerView theme="dark" />);
    expect(b.container.innerHTML).toBe("");
  });

  it("only the landing page defaults to soft-club; log in, sign up, new game and the game page default to dark", () => {
    const route = (f: string) => readFileSync(f, "utf8");
    expect(route("src/app/page.tsx")).toContain('routeDefault="soft-club"');
    for (const f of ["src/app/login/page.tsx", "src/app/signup/page.tsx", "src/app/new-game/page.tsx", "src/app/games/[id]/page.tsx"]) {
      expect(route(f), f).toContain('routeDefault="dark"');
    }
  });

  it("nothing in the browser edits the page to switch the theme (no data-theme on <html>, no client theme script)", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).not.toMatch(/ThemeFromUrl|dataset\.theme|data-theme"/);
    expect(readFileSync("src/components/useSoftClub.ts", "utf8")).not.toMatch(/dataset\.|setAttribute/);
  });

  it("the canvases follow the marker (useSoftClub)", () => {
    function Probe() {
      return <span data-testid="p">{String(useSoftClub())}</span>;
    }
    const withMarker = render(
      <>
        <ThemeMarkerView theme="soft-club" />
        <Probe />
      </>,
    );
    expect(withMarker.getByTestId("p").textContent).toBe("true");
    withMarker.unmount();
    const without = render(<Probe />);
    expect(without.getByTestId("p").textContent).toBe("false");
  });
});

describe("hydration: the landing page in both themes", () => {
  for (const theme of ["soft-club", "dark"] as const) {
    it(`server HTML then hydration makes no hydration error (${theme})`, async () => {
      const { renderToString } = await import("react-dom/server");
      const { hydrateRoot } = await import("react-dom/client");
      const fake = fakeAuthService();
      const tree = (
        <AuthProvider service={fake.service}>
          <ThemeMarkerView theme={theme} />
          <LandingPage />
        </AuthProvider>
      );
      const html = renderToString(tree);
      expect(html.includes("data-theme-marker")).toBe(theme === "soft-club");
      const container = document.createElement("div");
      container.innerHTML = html;
      document.body.append(container);
      vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
      vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
      const errors = vi.spyOn(console, "error");
      let root!: ReturnType<typeof hydrateRoot>;
      await act(async () => {
        root = hydrateRoot(container, tree);
      });
      expect(errors).not.toHaveBeenCalled();
      expect(container.querySelector("h1")).not.toBeNull();
      act(() => root.unmount());
      container.remove();
      errors.mockRestore();
      vi.unstubAllGlobals();
    });
  }
});

describe("the soft-club tokens", () => {
  it("use the owner's palette", () => {
    expect(light.bg).toBe("#f4f6f8");
    expect(light["fill-primary"]).toContain("#258deb");
    expect(light["fill-action"]).toContain("#ff852e");
    expect(light.chrome).toBe("#aeb8c3");
    expect(light.ice).toBe("#b9dff5");
    expect(light.text).toBe("#10243c"); // deep navy
  });

  it("all text is at least 4.5:1 on every surface it can sit on", () => {
    const surfaces = [light.bg, light["surface-1"], light["surface-2"], light["surface-3"], "#dde4eb" /* the darkest point of the silver panel */, light.ice];
    for (const surface of surfaces) {
      for (const name of ["text", "muted", "phosphor", "orange", "grey", "danger"]) {
        expect(contrast(light[name], surface), `--${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("button text is 4.5:1 on the darkest stop of each fill", () => {
    expect(contrast(light["on-primary"], "#258deb")).toBeGreaterThanOrEqual(4.5);
    expect(contrast(light["on-action"], "#ff852e")).toBeGreaterThanOrEqual(4.5);
  });

  it("input and control borders are 3:1 on the page and the surfaces", () => {
    for (const surface of [light.bg, light["surface-1"], light["surface-2"]]) {
      expect(contrast(light["control-border"], surface)).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(light["line-strong"], light.bg)).toBeGreaterThanOrEqual(3);
  });

  it("the Dither colour props match the tokens (the canvas cannot read CSS variables)", () => {
    expect(SOFT_CLUB_DITHER_BACKGROUND.toLowerCase()).toBe(light.bg);
    expect(SOFT_CLUB_DITHER_WAVE.toLowerCase()).toBe(light.ice);
    expect(light["dither-wave"]).toBe(SOFT_CLUB_DITHER_WAVE.toLowerCase());
    expect(DITHER_WAVE).toBe(dark["dither-wave"]);
    expect(DITHER_BACKGROUND).toBe(dark.bg);
  });

  it("the glass is lighter and whiter, with a chrome edge; it adds no second backdrop-filter", () => {
    expect(soft).toMatch(/--glass-alpha: 70%/);
    expect(soft).not.toMatch(/backdrop-filter/); // the blur comes from the shared glass recipe
  });

  it("the look: pill buttons, rounded bevelled panels, a geometric display font (Outfit), no glow on titles, a circular sound knob", () => {
    expect(soft).toMatch(/\[data-slot="button"\]\.cut-sm \{\s*border-radius: 999px/);
    expect(soft).toMatch(/\.cut-lg \{\s*border-radius: 24px/);
    expect(soft).toContain("var(--font-outfit)");
    expect(soft).toMatch(/font-weight: 800;[\s\S]*?letter-spacing: -0\.04em/);
    expect(soft).toMatch(/\.glow-title[\s\S]*?text-shadow: none/);
    expect(soft).toMatch(/\[data-sound-toggle\] \{[\s\S]*?border-radius: 50%/);
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toMatch(/Outfit\(\{[\s\S]*?preload: false/); // dark pages never load it
  });
});
