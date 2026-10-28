// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { buildTag, shortSha } from "@/lib/buildInfo";
import { OPERATOR_BADGE } from "@/components/PixelBadgeIcon";
import { fakeAuthService } from "./helpers/fakeAuth";

const nav = vi.hoisted(() => ({ pathname: "/", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: nav.push, replace: nav.push }) }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

import { footerHidden, FOOTER_HIDDEN_ON, LINKEDIN_URL, RESOURCES, SiteFooter } from "@/components/footer/SiteFooter";

beforeEach(() => {
  nav.pathname = "/";
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("scrollTo", vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderFooter(signedIn: boolean | null = false, hiddenOn?: readonly string[]) {
  const fake = fakeAuthService();
  render(
    <AuthProvider service={fake.service}>
      <SiteFooter hiddenOn={hiddenOn} />
    </AuthProvider>,
  );
  if (signedIn !== null) act(() => fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null));
  return screen.getByRole("contentinfo");
}

describe("the site footer", () => {
  it("is the contentinfo landmark with the [ SYS ] FOOTER tag, the wordmark, tagline and one-line description", () => {
    const footer = renderFooter();
    expect(within(footer).getByText(/\[ sys \] footer/i)).toBeInTheDocument();
    expect(within(footer).getByText("GeoDominion")).toBeInTheDocument();
    expect(within(footer).getByText(/ten nations\. one world\./i)).toBeInTheDocument();
    expect(within(footer).getByText("A single-player geopolitics strategy game against nine AI rivals.")).toBeInTheDocument();
    for (const h of ["Quick links", "Resources", "Connect"]) expect(within(footer).getByText(h)).toBeInTheDocument();
  });

  it("quick links go to the right places", () => {
    const footer = renderFooter();
    const quick = within(footer).getByRole("navigation", { name: "Quick links" });
    expect(within(quick).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["How it works", "/#how-it-works"],
      ["Log in", "/login"],
      ["Sign up", "/signup"],
    ]);
  });

  it("signed in: Log in and Sign up are replaced by My account (the name; there is no account page yet) and Log out", () => {
    const footer = renderFooter(true);
    expect(within(footer).queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
    expect(within(footer).getByText("Ada")).toBeInTheDocument();
    expect(within(footer).getByText(/my account/i)).toBeInTheDocument();
    expect(within(footer).getByRole("button", { name: "Log out" })).toBeInTheDocument();
  });

  it("RESOURCES that do not exist yet are grey SOON text, not links (aria-disabled, no href); My games is a real link", () => {
    const footer = renderFooter();
    expect(RESOURCES.filter((r) => r.href)).toEqual([{ label: "My games", href: "/games" }]);
    expect(within(footer).getByRole("link", { name: "My games" })).toHaveAttribute("href", "/games");
    const soon = within(footer).getAllByTestId("soon");
    expect(soon.map((s) => s.textContent)).toEqual(["RulesSoon", "ReplaySoon", "LeaderboardSoon"]);
    for (const s of soon) {
      expect(s).toHaveAttribute("aria-disabled", "true");
      expect(s.closest("a")).toBeNull();
      expect(s).not.toHaveAttribute("href");
    }
    for (const label of ["Rules", "Replay", "Leaderboard"]) expect(within(footer).queryByRole("link", { name: new RegExp(label, "i") })).not.toBeInTheDocument();
  });

  it("the LinkedIn link has the right href, target, rel and accessible name; its pixel icon is hidden from screen readers", () => {
    const footer = renderFooter();
    const link = within(footer).getByRole("link", { name: "Daneen Fortune on LinkedIn (opens in a new tab)" });
    expect(link).toHaveAttribute("href", LINKEDIN_URL);
    expect(LINKEDIN_URL).toBe("https://www.linkedin.com/in/daneen-fortune/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link.textContent).toContain("[ LinkedIn ]");
    const icon = link.querySelector("svg")!;
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon).toHaveAttribute("focusable", "false");
    expect(icon).toHaveAttribute("shape-rendering", "crispEdges");
    expect(icon).toHaveAttribute("fill", "currentColor");
  });

  it("the pixel icon is an original 12x12 operator badge drawn from an editable grid (no icon package)", () => {
    expect(OPERATOR_BADGE).toHaveLength(12);
    for (const row of OPERATOR_BADGE) expect(row).toMatch(/^[#.]{12}$/);
    const footer = renderFooter();
    const pixels = OPERATOR_BADGE.join("").split("").filter((c) => c === "#").length;
    expect(footer.querySelectorAll("svg rect")).toHaveLength(pixels);
    const pkg = readFileSync("package.json", "utf8");
    expect(pkg).not.toMatch(/hugeicons|framer-motion|"motion"|react-icons|font-awesome|simple-icons/);
  });

  it("there is no GitHub link, no globe, no form and no other social link; every link is real", () => {
    const footer = renderFooter();
    const hrefs = within(footer).getAllByRole("link").map((a) => a.getAttribute("href") ?? "");
    for (const h of hrefs) expect(h).toMatch(/^(\/|#top$|https:\/\/(www\.linkedin\.com|github\.com\/lipis\/flag-icons|reactbits\.dev))/);
    expect(hrefs.filter((h) => /github\.com/.test(h))).toEqual(["https://github.com/lipis/flag-icons"]); // the flags credit, not a project repo
    expect(footer.querySelector("form, input")).toBeNull();
    expect(footer.textContent).not.toMatch(/newsletter|instagram|twitter|facebook|discord/i);
  });

  it("has no TECH STACK section any more (removed by the owner, 2026-10-27), and no stack tags", () => {
    const footer = renderFooter();
    expect(within(footer).queryByText(/tech stack/i)).not.toBeInTheDocument();
    expect(within(footer).queryByRole("list", { name: /tech stack/i })).not.toBeInTheDocument();
    expect(footer.textContent).not.toMatch(/rules enforced server-side|next\.js|typescript|tailwind|shadcn|firestore/i);
    expect(readFileSync("src/components/footer/SiteFooter.tsx", "utf8")).not.toMatch(/TECH_STACK/);
  });

  it("the tag and the column headings are amber (the system voice), not green", () => {
    const footer = renderFooter();
    expect(within(footer).getByText(/\[ sys \] footer/i).className).toContain("text-orange");
    for (const h of ["Quick links", "Resources", "Connect"]) expect(within(footer).getByText(h).className).toContain("text-orange");
  });
;

  it("the bottom bar: computed year, commentary credit, flags and effects credits, back to top, and the typed signature with the cursor", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2031-03-01T12:00:00Z"));
    const footer = renderFooter();
    expect(within(footer).getByText("© 2031 GeoDominion")).toBeInTheDocument();
    expect(within(footer).getByText(/commentary by gemini \(ai-generated\)/i)).toBeInTheDocument();
    expect(footer.textContent).toMatch(/flags: flag-icons \(MIT\) · effects: react bits/i);
    expect(footer.textContent).toContain("> Built by Daneen Fortune · UCT INF4001 · 2026");
    expect(within(footer).getByTestId("cursor")).toBeInTheDocument();
    expect(fireEvent.click(within(footer).getByRole("link", { name: "Back to top" }))).toBe(false);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("the build tag uses the real short commit hash and build date, or says BUILD LOCAL; never anything else", () => {
    expect(buildTag("a1b2c3d4e5f6", "2026-10-27")).toBe("BUILD a1b2c3d · 27 OCT 2026");
    expect(buildTag(undefined, undefined)).toBe("BUILD LOCAL");
    expect(buildTag("", "2026-10-27")).toBe("BUILD LOCAL");
    expect(buildTag("not-a-hash!", "2026-10-27")).toBe("BUILD LOCAL");
    expect(shortSha("ABCDEF0123")).toBe("abcdef0");
    const footer = renderFooter();
    expect(within(footer).getByTestId("build-tag").textContent).toBe("BUILD LOCAL"); // no hash in tests, as in local dev
    const config = readFileSync("next.config.ts", "utf8");
    expect(config).toContain("VERCEL_GIT_COMMIT_SHA");
    expect((config.match(/process\.env\.[A-Z_]+/g) ?? []).sort()).toEqual(["process.env.VERCEL_GIT_COMMIT_SHA"]);
    expect(Object.keys(/env: \{([\s\S]*?)\}/.exec(config)![1].match(/NEXT_PUBLIC_[A-Z_]+/g)!.reduce((a, k) => ({ ...a, [k]: 1 }), {}))).toEqual([
      "NEXT_PUBLIC_BUILD_SHA",
      "NEXT_PUBLIC_BUILD_DATE",
    ]);
  });

  it("a screen can turn it off: paths listed in FOOTER_HIDDEN_ON render no footer (none today)", () => {
    expect(FOOTER_HIDDEN_ON).toEqual([]);
    expect(footerHidden("/games/abc", ["/games/"])).toBe(true);
    nav.pathname = "/games/abc";
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <SiteFooter hiddenOn={["/games/"]} />
      </AuthProvider>,
    );
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("layout: 4 columns on desktop, 2 on tablets, 1 on phones; no horizontal scroll at 360px; 44px links; no heavy animation", () => {
    const src = readFileSync("src/components/footer/SiteFooter.tsx", "utf8");
    expect(src).toMatch(/grid gap-8 md:grid-cols-2 lg:grid-cols-4/);
    expect(src).toMatch(/break-words/);
    expect(src).toMatch(/min-w-0/);
    expect(src).not.toMatch(/(^|[\s"])(w|min-w)-\[\d{3,}px\]|whitespace-nowrap|overflow-x/); // nothing forced wider than a phone (max-w is fine)
    expect(src).toContain("HeaderLink"); // 44px click areas, neon hover, grey focus ring
    expect(src).not.toMatch(/\banimate-|framer|hugeicons|rounded|from ["']motion/);
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout).toMatch(/\{children\}\s*\{\/\*[\s\S]*?\*\/\}\s*(?:<Suspense fallback=\{null\}>\s*)?<SiteFooter \/>/);
  });
});
