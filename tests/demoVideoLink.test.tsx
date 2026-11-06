// @vitest-environment jsdom
import "./helpers/dom";
import { readFileSync } from "node:fs";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoVideoLink } from "@/components/DemoVideoLink";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { fakeAuthService } from "./helpers/fakeAuth";

const config = vi.hoisted(() => ({ url: "" }));
vi.mock("@/lib/siteConfig", () => ({
  get DEMO_VIDEO_URL() {
    return config.url;
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

import { SiteFooter } from "@/components/footer/SiteFooter";
import HowItWorksPage from "@/app/how-it-works/page";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  config.url = "";
  vi.restoreAllMocks();
});

function footer() {
  const fake = fakeAuthService();
  render(
    <AuthProvider service={fake.service}>
      <SiteFooter />
    </AuthProvider>,
  );
  act(() => fake.announce(null));
  return screen.getByRole("contentinfo");
}

describe("the Demo video link", () => {
  it("is not drawn at all while the address is empty: not in the footer, not on the How it works page", () => {
    footer();
    expect(screen.queryByRole("link", { name: /demo video/i })).not.toBeInTheDocument();
    render(<HowItWorksPage />);
    expect(screen.queryByRole("link", { name: /demo video/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/demo video/i)).not.toBeInTheDocument();
  });
  it("is drawn in the footer and on the page once an address is set, in a new tab with rel noopener noreferrer", () => {
    config.url = "https://example.com/watch?v=demo";
    footer();
    render(<HowItWorksPage />);
    const links = screen.getAllByRole("link", { name: /demo video/i });
    expect(links).toHaveLength(2); // the footer and the page
    for (const a of links) {
      expect(a).toHaveAttribute("href", "https://example.com/watch?v=demo");
      expect(a).toHaveAttribute("target", "_blank");
      expect(a).toHaveAttribute("rel", "noopener noreferrer");
    }
  });
  it("the component itself draws nothing for an empty, blank or non-https address", () => {
    for (const url of ["", "   ", "javascript:alert(1)", "http://example.com/video"]) {
      const { container, unmount } = render(<DemoVideoLink url={url} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
    const { container } = render(<DemoVideoLink url=" https://example.com/v " />);
    expect(container.querySelector("a")).toHaveAttribute("href", "https://example.com/v");
  });
  it("the one place to set the address is src/lib/siteConfig.ts, and it holds the real https video link", () => {
    const src = readFileSync("src/lib/siteConfig.ts", "utf8");
    expect(src).toMatch(/export const DEMO_VIDEO_URL = "https:\/\/youtu\.be\/fMEgL0EbjWI";/);
  });
  it("with that link the label stays 'Demo video' and the link opens in a new tab", () => {
    const url = /DEMO_VIDEO_URL = "([^"]+)"/.exec(readFileSync("src/lib/siteConfig.ts", "utf8"))![1];
    render(<DemoVideoLink url={url} />);
    const a = screen.getByRole("link", { name: /^demo video/i });
    expect(a).toHaveAttribute("href", "https://youtu.be/fMEgL0EbjWI");
    expect(a).toHaveAttribute("target", "_blank");
    expect(a).toHaveAttribute("rel", "noopener noreferrer");
  });
});
