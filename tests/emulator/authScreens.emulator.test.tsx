// @vitest-environment jsdom
import "../helpers/dom";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthService } from "@/lib/auth.client";
import { NextLikeApp, nav } from "../helpers/NextLikeApp";
import { createEmulatorAuth, type EmulatorAuth } from "../../scripts/lib/authEmulator.mts";

// The 4.1b bug, replayed with the REAL sign-up / log-in / log-out code talking to the local Auth emulator
// (never your real project): sign in, sign out, arrive at /login and /signup, and each form must be empty and usable.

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

let emulator: EmulatorAuth;

beforeAll(async () => {
  emulator = await createEmulatorAuth();
});
afterAll(async () => {
  await emulator?.close();
});
beforeEach(async () => {
  nav.search = "";
  await emulator.auth.signOut();
  await emulator.clearAccounts();
});

// Pages you have left stay in the DOM (hidden), so look only inside the page with this heading.
const page = (heading: string) => within(screen.getByRole("heading", { name: heading }).closest("main")!);

describe("sign in, sign out, arrive at the form again (real service, Auth emulator)", () => {
  it("sign-up, then log out, then /signup and /login are both empty and usable; then logging in works", async () => {
    const user = userEvent.setup();
    render(<NextLikeApp service={new AuthService(emulator.auth)} start="/signup" />);

    await user.type(await screen.findByLabelText("Display name"), "Ada L.");
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct horse battery");
    await user.type(screen.getByLabelText("Confirm password"), "correct horse battery");
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(screen.getByText("Home page")).toBeVisible(), { timeout: 10_000 });

    await user.click(await screen.findByRole("button", { name: "Log out" }));
    await waitFor(() => expect(emulator.auth.currentUser).toBeNull());

    act(() => nav.go("/signup"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Create your account" })).toBeVisible());
    const signUp = page("Create your account");
    for (const label of ["Display name", "Email", "Password", "Confirm password"]) {
      expect(signUp.getByLabelText(label), label).toHaveValue("");
      expect(signUp.getByLabelText(label), label).toBeEnabled();
    }
    expect(signUp.getByRole("button", { name: "Create account" })).toBeEnabled();

    act(() => nav.go("/login"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible());
    const logIn = page("Log in");
    expect(logIn.getByLabelText("Email")).toHaveValue("");
    expect(logIn.getByLabelText("Password")).toHaveValue("");
    expect(logIn.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(logIn.getByLabelText("Email")).toBeEnabled();
    expect(logIn.getByRole("button", { name: "Log in" })).toBeEnabled();

    await user.type(logIn.getByLabelText("Email"), "ada@example.com");
    await user.type(logIn.getByLabelText("Password"), "correct horse battery");
    await user.click(logIn.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(emulator.auth.currentUser?.displayName).toBe("Ada L."), { timeout: 10_000 });
    await waitFor(() => expect(screen.getByText("Home page")).toBeVisible());

    // and the whole round trip again: log out, arrive at /login, still clean
    await user.click(await screen.findByRole("button", { name: "Log out" }));
    await waitFor(() => expect(emulator.auth.currentUser).toBeNull());
    act(() => nav.go("/login"));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible());
    expect(page("Log in").getByLabelText("Email")).toHaveValue("");
    expect(page("Log in").getByLabelText("Password")).toHaveValue("");
    expect(page("Log in").getByRole("button", { name: "Log in" })).toBeEnabled();
  }, 60_000);
});
