// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { NewGameScreen } from "@/components/newgame/NewGameScreen";
import { loadCountryRecords } from "@/data/countryDataFiles";
import { soldierValueFromPopulation } from "@/domain/soldierValue";
import { soldiersText, type CountryChoice } from "@/lib/newGame";
import { deferred, fakeAuthService } from "./helpers/fakeAuth";

// Task 8.3: the new-game screen. The server is replaced by a fake fetch; the country list is the project's real data.

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/new-game",
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

const COUNTRIES: CountryChoice[] = loadCountryRecords()
  .map((c) => ({ code: c.code, name: c.name, continent: c.continent, population: c.population, soldierValue: c.soldierValue }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;
let handler: Handler;
let posts: { url: string; init?: RequestInit }[];

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  nav.replace.mockReset();
  nav.push.mockReset();
  posts = [];
  handler = (url, init) => {
    if (url === "/api/countries") return json(200, { countries: COUNTRIES });
    posts.push({ url, init });
    return json(201, { game: { id: "game-123" } });
  };
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => Promise.resolve(handler(url, init))));
});

async function open(signedIn = true) {
  const fake = fakeAuthService();
  fake.spies.getIdToken.mockResolvedValue("aaa.bbb.ccc");
  const view = render(
    <AuthProvider service={fake.service}>
      <NewGameScreen />
    </AuthProvider>,
  );
  act(() => fake.announce(signedIn ? ({ uid: "u", displayName: "Ada" } as never) : null));
  return { ...view, fake };
}

async function ready() {
  const utils = await open();
  await screen.findByRole("listbox", { name: "Nations" });
  return utils;
}

const option = (name: string) => screen.getByRole("option", { name: new RegExp(`^${name}`, "i") });
const startButton = () => screen.getByRole("button", { name: /start campaign/i });

describe("access", () => {
  it("a signed-out visitor is sent to log in and brought back here, and sees no picker", async () => {
    await open(false);
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fnew-game"));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("shows a loading state while it works out who is signed in", () => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <NewGameScreen />
      </AuthProvider>,
    );
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
  });
});

describe("the country list", () => {
  it("lists every country A to Z with the real count, and has a continent row built from the data", async () => {
    await ready();
    expect(screen.getByTestId("nation-count")).toHaveTextContent(`${COUNTRIES.length} NATIONS`);
    const names = screen.getAllByRole("option").map((o) => o.getAttribute("id"));
    expect(names).toHaveLength(COUNTRIES.length);
    const group = screen.getByRole("group", { name: "Continent" });
    const labels = within(group).getAllByRole("button").map((b) => b.textContent?.replace("SELECTED", "").trim());
    expect(labels).toEqual(["ALL", "Africa", "Asia", "Europe", "North America", "Oceania", "South America"]);
  });

  it("filters by the search words", async () => {
    const user = userEvent.setup();
    await ready();
    await user.type(screen.getByLabelText(/search nations/i), "south a");
    const expected = COUNTRIES.filter((c) => c.name.toLowerCase().includes("south a")).length;
    expect(expected).toBeGreaterThan(0);
    expect(screen.getAllByRole("option")).toHaveLength(expected);
    expect(screen.getByTestId("nation-count")).toHaveTextContent(`${expected} NATION`);
    await user.clear(screen.getByLabelText(/search nations/i));
    await user.type(screen.getByLabelText(/search nations/i), "zzzz");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByTestId("nation-count")).toHaveTextContent("0 NATIONS");
    expect(screen.getByText(/no nations match/i)).toBeInTheDocument();
  });

  it("combines the continent choice with the search", async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(within(screen.getByRole("group", { name: "Continent" })).getByRole("button", { name: /^Oceania/ }));
    const oceania = COUNTRIES.filter((c) => c.continent === "Oceania").length;
    expect(screen.getAllByRole("option")).toHaveLength(oceania);
    await user.type(screen.getByLabelText(/search nations/i), "new");
    const both = COUNTRIES.filter((c) => c.continent === "Oceania" && c.name.toLowerCase().includes("new")).length;
    expect(screen.getAllByRole("option")).toHaveLength(both);
    expect(screen.getByTestId("nation-count")).toHaveTextContent(`${both} NATION`);
  });

  it("keeps the chosen country selected and visible even when the filter would hide it", async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(option("South Africa"));
    await user.click(within(screen.getByRole("group", { name: "Continent" })).getByRole("button", { name: /^Europe/ }));
    const kept = option("South Africa");
    expect(kept).toHaveAttribute("aria-selected", "true");
    expect(kept).toHaveTextContent(/outside filter/i);
    const europe = COUNTRIES.filter((c) => c.continent === "Europe").length;
    expect(screen.getByTestId("nation-count")).toHaveTextContent(`${europe} NATIONS`); // the count is the matches only
    expect(screen.getAllByRole("option")).toHaveLength(europe + 1);
  });

  it("shows each row's flag file (or the three-letter box if the image fails)", async () => {
    await ready();
    const img = option("South Africa").querySelector("img");
    expect(img).toHaveAttribute("src", "/flags/za.svg");
    act(() => img!.dispatchEvent(new Event("error")));
    expect(within(option("South Africa")).getByTestId("flag-fallback")).toHaveTextContent("Sou");
  });
});

describe("choosing a nation", () => {
  it("shows the preview with the REAL starting soldiers from soldierValueFromPopulation", async () => {
    const user = userEvent.setup();
    await ready();
    expect(startButton()).toBeDisabled();
    expect(screen.getByText(/no nation chosen yet/i)).toBeInTheDocument();
    for (const name of ["Vatican City", "South Africa", "India", "United States"]) {
      const country = COUNTRIES.find((c) => c.name === name)!;
      await user.click(option(name));
      const preview = within(screen.getByTestId("preview"));
      expect(preview.getByText(country.name)).toBeInTheDocument();
      expect(preview.getByText(new Intl.NumberFormat("en-US").format(country.population))).toBeInTheDocument();
      expect(preview.getByText(soldiersText(soldierValueFromPopulation(country.population)))).toBeInTheDocument();
      expect(preview.getByText(/nine rivals will be drawn at random/i)).toBeInTheDocument();
    }
    expect(startButton()).toBeEnabled();
  });

  it("every country in the list shows the same soldier value the rules give", () => {
    for (const c of COUNTRIES) expect(c.soldierValue, c.name).toBe(soldierValueFromPopulation(c.population));
  });

  it("can be used with the keyboard: Tab enters the list, arrows move, Home/End jump, Enter chooses", async () => {
    const user = userEvent.setup();
    await ready();
    const options = screen.getAllByRole("option");
    expect(options.filter((o) => o.getAttribute("tabindex") === "0")).toHaveLength(1); // one tab stop
    options[0].focus();
    await user.keyboard("{ArrowDown}");
    expect(options[1]).toHaveFocus();
    await user.keyboard("{ArrowDown}{ArrowUp}");
    expect(options[1]).toHaveFocus();
    await user.keyboard("{End}");
    expect(options[options.length - 1]).toHaveFocus();
    await user.keyboard("{Home}");
    expect(options[0]).toHaveFocus();
    expect(startButton()).toBeDisabled();
    await user.keyboard("{ArrowDown}{Enter}");
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    expect(within(screen.getByTestId("preview")).getByText(COUNTRIES[1].name)).toBeInTheDocument();
    expect(startButton()).toBeEnabled();
  });

  it("rows are at least 44px tall (min-h-11) and nothing forces the page wider than a phone", async () => {
    await ready();
    expect(option("South Africa").className).toContain("min-h-11");
    expect(screen.getByRole("group", { name: "Continent" }).className).toContain("flex-wrap");
    expect(screen.getByRole("listbox").className).not.toMatch(/overflow-x-(auto|scroll)/);
  });
});

describe("the soldier plural", () => {
  it("says 1 SOLDIER and 2 SOLDIERS, through one helper, in the list rows and the briefing", async () => {
    expect(soldiersText(1)).toBe("1 SOLDIER");
    expect(soldiersText(2)).toBe("2 SOLDIERS");
    expect(soldiersText(9)).toBe("9 SOLDIERS");
    const user = userEvent.setup();
    await ready();
    const one = COUNTRIES.find((c) => c.soldierValue === 1)!;
    const two = COUNTRIES.find((c) => c.soldierValue === 2)!;
    expect(option(one.name)).toHaveTextContent("1 SOLDIER");
    expect(option(one.name)).not.toHaveTextContent("1 SOLDIERS");
    expect(option(two.name)).toHaveTextContent("2 SOLDIERS");
    await user.click(option(one.name));
    expect(within(screen.getByTestId("preview")).getByText("1 SOLDIER")).toBeInTheDocument();
  });
});

describe("difficulty", () => {
  it("offers easy, normal and hard as boxed choices with one line each, normal first selected", async () => {
    const user = userEvent.setup();
    await ready();
    const group = within(screen.getByRole("group", { name: "Difficulty" }));
    expect(group.getByRole("button", { name: /normal/i })).toHaveAttribute("aria-pressed", "true");
    expect(group.getByRole("button", { name: /easy/i })).toHaveAttribute("aria-pressed", "false");
    await user.click(group.getByRole("button", { name: /hard/i }));
    await user.click(option("South Africa"));
    await user.click(startButton());
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(JSON.parse(posts[0].init!.body as string)).toEqual({ countryCode: "ZA", difficulty: "hard" });
  });
});

describe("starting the campaign", () => {
  it("sends only the two choices and the sign-in token, then goes to the game page", async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(option("South Africa"));
    await user.click(startButton());
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/games/game-123"));
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe("/api/games");
    expect(posts[0].init!.method).toBe("POST");
    expect((posts[0].init!.headers as Record<string, string>).Authorization).toBe("Bearer aaa.bbb.ccc");
    expect(JSON.parse(posts[0].init!.body as string)).toEqual({ countryCode: "ZA", difficulty: "normal" });
  });

  it("shows > CONNECTING... with the bar, locks the form, and cannot be sent twice", async () => {
    const user = userEvent.setup();
    const gate = deferred<Response>();
    await ready();
    handler = (url, init) => {
      if (url === "/api/countries") return json(200, { countries: COUNTRIES });
      posts.push({ url, init });
      return gate.promise;
    };
    await user.click(option("South Africa"));
    await user.click(startButton());
    expect(await screen.findByText(/> CONNECTING\.\.\./)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Connecting" })).toBeInTheDocument();
    expect(startButton()).toBeDisabled();
    expect(screen.getByLabelText(/search nations/i)).toBeDisabled();
    expect(option("India")).toHaveAttribute("aria-disabled", "true");
    await user.click(option("India")); // locked: ignored
    expect(option("South Africa")).toHaveAttribute("aria-selected", "true");
    startButton().click();
    startButton().click();
    await act(async () => gate.resolve(json(201, { game: { id: "g9" } })));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/games/g9"));
    expect(posts).toHaveLength(1);
    expect(nav.push).toHaveBeenCalledTimes(1);
  });

  const cases: [string, () => Response | Promise<Response>, RegExp][] = [
    ["the server says 401", () => json(401, { error: "unauthorized", message: "Sign in to continue." }), /ERROR: YOU ARE SIGNED OUT/],
    ["the network fails", () => Promise.reject(new TypeError("Failed to fetch")), /ERROR: NO CONNECTION/],
    ["the server refuses with too many games", () => json(409, { error: "too_many_games", message: "secret detail" }), /ERROR: TOO MANY CAMPAIGNS IN PROGRESS/],
    ["the country is unknown", () => json(400, { error: "invalid_request", message: "We don't know that country." }), /ERROR: THAT NATION IS NOT AVAILABLE/],
    ["the server breaks", () => json(500, { error: "server_error", message: "Firestore exploded: key=AIza123" }), /ERROR: COULD NOT START CAMPAIGN\. TRY AGAIN\./],
    ["the answer is not JSON", () => new Response("<html>oops</html>", { status: 502 }), /ERROR: COULD NOT START CAMPAIGN/],
  ];
  it.each(cases)("%s: terse red copy in an aria-live region, no raw server text, the form unlocks", async (_name, respond, copy) => {
    const user = userEvent.setup();
    await ready();
    handler = (url, init) => {
      if (url === "/api/countries") return json(200, { countries: COUNTRIES });
      posts.push({ url, init });
      return respond();
    };
    await user.click(option("South Africa"));
    await user.click(startButton());
    const region = screen.getByTestId("start-error");
    expect(region).toHaveAttribute("aria-live", "assertive");
    await waitFor(() => expect(region).toHaveTextContent(copy));
    expect(region.querySelector("p")!.className).toContain("text-danger");
    expect(document.body.textContent).not.toMatch(/secret detail|Firestore|AIza|oops|Failed to fetch/);
    expect(nav.push).not.toHaveBeenCalled();
    expect(startButton()).toBeEnabled(); // may try again
    expect(screen.queryByText(/> CONNECTING/)).not.toBeInTheDocument();
  });

  it("a missing sign-in token is the signed-out error, with a log-in link back here", async () => {
    const user = userEvent.setup();
    const { fake } = await ready();
    fake.spies.getIdToken.mockResolvedValue(null);
    await user.click(option("South Africa"));
    await user.click(startButton());
    expect(await screen.findByText(/ERROR: YOU ARE SIGNED OUT/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /log in/i })).toHaveAttribute("href", "/login?next=%2Fnew-game");
    expect(posts).toHaveLength(0);
  });

  it("after an error, pressing start again works", async () => {
    const user = userEvent.setup();
    await ready();
    let fail = true;
    handler = (url, init) => {
      if (url === "/api/countries") return json(200, { countries: COUNTRIES });
      posts.push({ url, init });
      return fail ? json(500, {}) : json(201, { game: { id: "retry-1" } });
    };
    await user.click(option("South Africa"));
    await user.click(startButton());
    await screen.findByText(/COULD NOT START CAMPAIGN/);
    fail = false;
    await user.click(startButton());
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/games/retry-1"));
  });
});

describe("loading the country list", () => {
  it("shows a loading bar first", async () => {
    const gate = deferred<Response>();
    handler = () => gate.promise;
    await open();
    expect(screen.getByRole("progressbar", { name: "Loading nations" })).toBeInTheDocument();
    await act(async () => gate.resolve(json(200, { countries: COUNTRIES })));
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
  });

  it("shows an error and a retry when the list will not load, then recovers", async () => {
    const user = userEvent.setup();
    handler = () => json(500, {});
    await open();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("ERROR: COULD NOT LOAD NATIONS. TRY AGAIN.");
    handler = () => json(200, { countries: COUNTRIES });
    await user.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("listbox")).toBeInTheDocument();
  });
});
