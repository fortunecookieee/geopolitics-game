// @vitest-environment jsdom
import "./helpers/dom";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { BoardScreen } from "@/components/board/BoardScreen";
import type { BoardEvent, GameView } from "@/lib/board";
import { LIVE_MIN_MS } from "@/lib/live";
import { resetSfxForTests } from "@/lib/sfx";
import { setAudioFactoryForTests, writeSoundPref } from "@/lib/sound";
import { fakeAudio, setUserActivation } from "./helpers/fakeAudio";
import { history, makeGame, npcOutcome } from "./helpers/boardFixtures";
import { fakeAuthService } from "./helpers/fakeAuth";

// Task 8.12 wiring: the board plays the game sounds as events come onto the screen.

vi.mock("next/navigation", () => ({ usePathname: () => "/games/g1", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("") }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let server: { game: GameView; events: BoardEvent[]; own: string[]; failing: boolean };
let calls: { method: string; url: string }[];

beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  server = { game: makeGame({ currentPlayerId: "p4", isHumanTurn: false }), events: history(), own: [], failing: false };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", url });
      if (url === "/api/games") return json(200, { games: server.own.map((id) => ({ id })) });
      if (server.failing && url.startsWith("/api/games/g1")) return json(500, {});
      if (url === "/api/games/g1") return json(200, { game: server.game });
      if (url.startsWith("/api/games/g1/events")) {
        const after = Number(new URL(url, "http://x").searchParams.get("after"));
        return json(200, { events: server.events.filter((e) => e.seq > after), hasMore: false, nextAfterSeq: server.events.length });
      }
      return json(404, {});
    }),
  );
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

async function open(signedIn = false) {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
  render(
    <AuthProvider service={fake.service}>
      <BoardScreen gameId="g1" />
    </AuthProvider>,
  );
  await act(async () => {
    fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null);
    await vi.advanceTimersByTimeAsync(0);
  });
}
const settle = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const steps = async (n: number, ms: number) => {
  for (let i = 0; i < n; i++) await settle(ms);
};
let audio: ReturnType<typeof fakeAudio>;
beforeEach(() => {
  window.localStorage.clear();
  audio = fakeAudio();
  setAudioFactoryForTests(audio.factory);
  setUserActivation(true);
  resetSfxForTests();
});
afterEach(() => {
  setAudioFactoryForTests(null);
  setUserActivation(false);
});

const moveOn = () => {
  const out = npcOutcome();
  server.game = out.game;
  server.events = [...history(), ...out.events];
};

describe("the board's sounds", () => {
  it("a spectator hears quiet ticks for the rivals' events as they play back at 1X", async () => {
    await open(false);
    await settle(100);
    expect(audio.log.contexts).toBe(0);
    moveOn();
    await settle(LIVE_MIN_MS);
    await steps(20, 1000);
    expect(audio.log.oscillators).toBeGreaterThan(0);
    expect(audio.log.oscillators).toBeLessThanOrEqual(8); // quiet ticks, rate-limited
  });

  it("the toggle OFF keeps the audio engine untouched through a whole playback", async () => {
    writeSoundPref("off");
    await open(false);
    await settle(100);
    moveOn();
    await settle(LIVE_MIN_MS);
    await steps(20, 1000);
    expect(audio.log.contexts).toBe(0);
  });
});
