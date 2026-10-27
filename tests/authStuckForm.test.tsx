// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextLikeApp, nav } from "./helpers/NextLikeApp";
import { deferred, fakeAuthService } from "./helpers/fakeAuth";
import { TOO_SLOW_MESSAGE, WRONG_LOGIN_MESSAGE } from "@/lib/authErrors";

// The bug found while trying 4.1b on the real project: log in, log out, arrive at /login again, and the form showed the
// old email and password, greyed out, with the button stuck on "Logging in…". Next.js keeps a page you have left
// (hidden), so a form that is not reset still has all its old state when you come back.
// These tests reproduce that exact sequence, in a harness that keeps hidden pages the way Next.js does.

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: (p: string) => nav.go(p), replace: (p: string) => nav.go(p) }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return {
    default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) =>
      React.createElement("a", { href, ...rest, onClick: (e: { preventDefault(): void }) => (e.preventDefault(), nav.go(href)) }, children),
  };
});

const ADA = { uid: "u1", displayName: "Ada L." };

beforeEach(() => {
  nav.search = "";
});

function start(page: "/login" | "/signup") {
  const fake = fakeAuthService();
  // like the real service: logging in or out tells everyone who is signed in
  fake.spies.logIn.mockImplementation(async () => (act(() => fake.announce(ADA)), ADA));
  fake.spies.signUp.mockImplementation(async () => (act(() => fake.announce(ADA)), ADA));
  fake.spies.logOut.mockImplementation(async () => void act(() => fake.announce(null)));
  render(<NextLikeApp service={fake.service} start={page} />);
  act(() => fake.announce(null)); // we now know nobody is signed in
  return fake;
}

async function expectCleanLogInForm() {
  const email = screen.getByLabelText("Email");
  const password = screen.getByLabelText("Password");
  expect(email).toHaveValue("");
  expect(password).toHaveValue("");
  expect(password).toHaveAttribute("type", "password");
  expect(email).toBeEnabled();
  expect(password).toBeEnabled();
  expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}

async function expectCleanSignUpForm() {
  for (const label of ["Display name", "Email", "Password", "Confirm password"]) {
    expect(screen.getByLabelText(label), label).toHaveValue("");
    expect(screen.getByLabelText(label), label).toBeEnabled();
  }
  expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  expect(screen.getByLabelText("Confirm password")).toHaveAttribute("type", "password");
  expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
}

describe("the bug from 4.1b: sign in, sign out, arrive at /login", () => {
  it("the log-in form is empty, enabled and usable", async () => {
    const user = userEvent.setup();
    const fake = start("/login");

    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByRole("button", { name: "Show password" })); // the password was visible as text in the report
    await user.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(screen.getByText("Home page")).toBeVisible());

    await user.click(screen.getByRole("button", { name: "Log out" }));
    await user.click(await screen.findByRole("link", { name: "Log in" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible());

    await expectCleanLogInForm();

    // and it can really be used again
    await user.type(screen.getByLabelText("Email"), "grace@example.com");
    await user.type(screen.getByLabelText("Password"), "another good one");
    await user.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(fake.spies.logIn).toHaveBeenCalledTimes(2));
    expect(fake.spies.logIn).toHaveBeenLastCalledWith({ email: "grace@example.com", password: "another good one" });
  });

  it("the sign-up form is empty, enabled and usable (it had the same problem)", async () => {
    const user = userEvent.setup();
    const fake = start("/signup");

    await user.type(screen.getByLabelText("Display name"), "Ada L.");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.type(screen.getByLabelText("Confirm password"), "correct horse");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByText("Home page")).toBeVisible());

    await user.click(screen.getByRole("button", { name: "Log out" }));
    await user.click(await screen.findByRole("link", { name: "Sign up" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Create your account" })).toBeVisible());

    await expectCleanSignUpForm();

    await user.type(screen.getByLabelText("Display name"), "Grace H.");
    await user.type(screen.getByLabelText("Email"), "grace@example.com");
    await user.type(screen.getByLabelText("Password"), "another good one");
    await user.type(screen.getByLabelText("Confirm password"), "another good one");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(fake.spies.signUp).toHaveBeenCalledTimes(2));
  });

  it("the back-button case: back to /login after logging in, then log out, still gives a clean form", async () => {
    const user = userEvent.setup();
    start("/login");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(screen.getByText("Home page")).toBeVisible());

    act(() => nav.back()); // the browser's Back button
    await waitFor(() => expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible());
    await user.click(screen.getByRole("button", { name: "Log out" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument());
    act(() => nav.back()); // logging out sent them to the home page; Back returns to the old /login screen
    await waitFor(() => expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible());
    await expectCleanLogInForm();
  });
});

describe("a form can never stay stuck", () => {
  async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByRole("button", { name: "Log in" }));
  }

  it("after 15 seconds of no answer it says so and can be used again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const fake = start("/login");
      fake.spies.logIn.mockImplementation(() => new Promise(() => {})); // never answers
      await fillAndSubmit(user);
      expect(screen.getByRole("button", { name: "Logging in…" })).toBeDisabled();

      await act(() => vi.advanceTimersByTimeAsync(14_000));
      expect(screen.getByRole("button", { name: "Logging in…" })).toBeDisabled();
      expect(screen.queryByText(TOO_SLOW_MESSAGE)).not.toBeInTheDocument();

      await act(() => vi.advanceTimersByTimeAsync(1_500));
      expect(screen.getByRole("alert")).toHaveTextContent(TOO_SLOW_MESSAGE);
      expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
      expect(screen.getByLabelText("Email")).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("an answer that arrives after the time limit does not move the page or change the screen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const fake = start("/login");
      const late = deferred<typeof ADA>();
      fake.spies.logIn.mockImplementation(() => late.promise);
      await fillAndSubmit(user);
      await act(() => vi.advanceTimersByTimeAsync(15_500));
      await act(async () => late.resolve(ADA));
      expect(screen.getByRole("alert")).toHaveTextContent(TOO_SLOW_MESSAGE);
      expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a failed log-in leaves the submitting state, shows the message, and keeps what was typed so it can be fixed", async () => {
    const user = userEvent.setup();
    const fake = start("/login");
    fake.spies.logIn.mockRejectedValue({ code: "auth/invalid-credential" });
    await fillAndSubmit(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(WRONG_LOGIN_MESSAGE);
    expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
  });

  it("leaving the page while it is waiting clears the form, and the late answer changes nothing", async () => {
    const user = userEvent.setup();
    const fake = start("/login");
    const late = deferred<typeof ADA>();
    fake.spies.logIn.mockImplementation(() => late.promise);
    await fillAndSubmit(user);
    expect(screen.getByRole("button", { name: "Logging in…" })).toBeDisabled();

    act(() => nav.go("/signup")); // the person clicks away
    await waitFor(() => expect(screen.getByRole("heading", { name: "Create your account" })).toBeVisible());
    act(() => nav.back());
    await waitFor(() => expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible());
    await expectCleanLogInForm();

    await act(async () => late.resolve(ADA)); // the old answer turns up now
    expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible(); // no jump to the home page
    await expectCleanLogInForm();
  });

  it("on success the form is released and emptied straight away, even if the page change is slow", async () => {
    const user = userEvent.setup();
    start("/login");
    nav.go = () => {}; // the move to the next page has not happened yet
    await fillAndSubmit(user);
    await waitFor(() => expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled());
    await expectCleanLogInForm();
  });

  it("a page restored from the browser's back/forward cache is cleared too", async () => {
    const user = userEvent.setup();
    start("/login");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    await expectCleanLogInForm();
  });

  it("the sign-up form also leaves the submitting state when it fails, and times out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const fake = start("/signup");
      fake.spies.signUp.mockRejectedValueOnce({ code: "auth/email-already-in-use" }).mockImplementation(() => new Promise(() => {}));
      const fill = async () => {
        await user.clear(screen.getByLabelText("Display name"));
        await user.type(screen.getByLabelText("Display name"), "Ada L.");
        await user.clear(screen.getByLabelText("Email"));
        await user.type(screen.getByLabelText("Email"), "ada@example.com");
        await user.clear(screen.getByLabelText("Password"));
        await user.type(screen.getByLabelText("Password"), "correct horse");
        await user.clear(screen.getByLabelText("Confirm password"));
        await user.type(screen.getByLabelText("Confirm password"), "correct horse");
        await user.click(screen.getByRole("button", { name: "Create account" }));
      };
      await fill();
      expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
      expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();

      await fill();
      await act(() => vi.advanceTimersByTimeAsync(15_500));
      expect(screen.getByRole("alert")).toHaveTextContent(TOO_SLOW_MESSAGE);
      expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });
});
