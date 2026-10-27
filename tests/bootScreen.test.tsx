// @vitest-environment jsdom
import "./helpers/dom";
import { renderToString } from "react-dom/server";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOOT_TOTAL_MS, BootScreen, resetBootForTests } from "@/components/landing/BootScreen";
import { readSoundPref, setAudioFactoryForTests, writeSoundPref, type AudioContextLike } from "@/lib/sound";

let created = 0;
const factory = (): AudioContextLike => {
  created += 1;
  const param = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  return {
    currentTime: 0,
    destination: {},
    createGain: () => ({ gain: { ...param }, connect() {} }),
    createOscillator: () => ({ type: "square", frequency: { ...param }, connect() {}, start() {}, stop() {} }),
  };
};

let reduced = false;
beforeEach(() => {
  created = 0;
  reduced = false;
  window.sessionStorage.clear();
  window.localStorage.clear();
  writeSoundPref("off");
  resetBootForTests();
  setAudioFactoryForTests(factory);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduced && query.includes("reduce"),
    addEventListener() {},
    removeEventListener() {},
  }));
  document.body.innerHTML = "";
});
afterEach(() => {
  setAudioFactoryForTests(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mountWithPage() {
  const header = document.createElement("header");
  const main = document.createElement("main");
  document.body.append(header, main);
  const view = render(<BootScreen />);
  return { header, main, ...view };
}

describe("the boot screen", () => {
  it("is not in the server HTML, so search engines and a slow page are never blocked", () => {
    expect(renderToString(<BootScreen />)).toBe("");
  });

  it("opens on the first visit as a modal dialog with a title for screen readers, and focuses the first choice", () => {
    render(<BootScreen />);
    const dialog = screen.getByRole("dialog", { name: /GeoDominion start-up/i });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: /enter with sound/i })).toHaveFocus();
  });

  it("has both choices and Skip from the first frame (they never wait for the typing)", () => {
    render(<BootScreen />);
    for (const name of [/enter with sound/i, /enter silent/i, /skip/i]) expect(screen.getByRole("button", { name })).toBeVisible();
  });

  it("makes no sound before a click", () => {
    render(<BootScreen />);
    expect(created).toBe(0);
  });

  it("the whole animation is under 3 seconds", () => {
    expect(BOOT_TOTAL_MS).toBeLessThan(3000);
  });

  it("Enter with sound: saves the choice, plays the boot sequence inside the click, fades out, and closes", async () => {
    vi.useFakeTimers();
    render(<BootScreen />);
    fireEvent.click(screen.getByRole("button", { name: /enter with sound/i }));
    expect(created).toBe(1);
    expect(readSoundPref()).toBe("on");
    expect(screen.getByTestId("boot-screen")).toHaveAttribute("data-leaving");
    act(() => void vi.advanceTimersByTime(700));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("Enter silent: saves off and plays nothing", async () => {
    const user = userEvent.setup();
    render(<BootScreen />);
    await user.click(screen.getByRole("button", { name: /enter silent/i }));
    expect(created).toBe(0);
    expect(readSoundPref()).toBe("off");
  });

  it("Esc enters silent", async () => {
    writeSoundPref("on");
    render(<BootScreen />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(created).toBe(0);
    expect(readSoundPref()).toBe("off");
    expect(screen.getByTestId("boot-screen")).toHaveAttribute("data-leaving");
  });

  it("Skip enters silent", async () => {
    const user = userEvent.setup();
    render(<BootScreen />);
    await user.click(screen.getByRole("button", { name: /skip/i }));
    expect(created).toBe(0);
    expect(readSoundPref()).toBe("off");
  });

  it("is shown once per session: after a choice it does not open again", async () => {
    const user = userEvent.setup();
    const first = render(<BootScreen />);
    await user.click(screen.getByRole("button", { name: /enter silent/i }));
    expect(window.sessionStorage.getItem("geodominion:boot-seen")).toBe("1");
    first.unmount();
    render(<BootScreen />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does not open when this session has already seen it", () => {
    window.sessionStorage.setItem("geodominion:boot-seen", "1");
    render(<BootScreen />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("still shows once per page load when sessionStorage is blocked, and never throws", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const user = userEvent.setup();
    const first = render(<BootScreen />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /enter silent/i }));
    first.unmount();
    render(<BootScreen />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("never throws when audio is blocked: it still enters the page", () => {
    setAudioFactoryForTests(() => {
      throw new Error("NotAllowedError");
    });
    render(<BootScreen />);
    expect(() => fireEvent.click(screen.getByRole("button", { name: /enter with sound/i }))).not.toThrow();
    expect(screen.getByTestId("boot-screen")).toHaveAttribute("data-leaving");
  });

  it("reduced motion: no fade, it closes at once, and the typing animations are removed in CSS", () => {
    reduced = true;
    render(<BootScreen />);
    fireEvent.click(screen.getByRole("button", { name: /enter silent/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("puts the page behind it out of reach while open (inert, no scrolling) and restores it after", () => {
    reduced = true; // closes at once, so no timers are needed
    const { header, main } = mountWithPage();
    expect(header).toHaveAttribute("inert");
    expect(main).toHaveAttribute("inert");
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(header).not.toHaveAttribute("inert");
    expect(main).not.toHaveAttribute("inert");
    expect(document.body.style.overflow).not.toBe("hidden");
  });

  it("keeps Tab inside the dialog", async () => {
    render(<BootScreen />);
    const skip = screen.getByRole("button", { name: /skip/i });
    const silent = screen.getByRole("button", { name: /enter silent/i });
    silent.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(skip).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(silent).toHaveFocus();
  });
});
