// @vitest-environment jsdom
import "./helpers/dom";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthNav } from "@/components/auth/AuthNav";
import { AuthProvider, useAuth, useRequireUser } from "@/components/auth/AuthProvider";
import type { AuthService } from "@/lib/auth.client";
import { deferred, fakeAuthService } from "./helpers/fakeAuth";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: nav.replace, push: nav.push }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: (props: { href: string; children: React.ReactNode }) => React.createElement("a", props) };
});

beforeEach(() => {
  nav.replace.mockReset();
  nav.push.mockReset();
});

describe("the account strip at the top of every page", () => {
  it("shows a loading placeholder (not 'logged out') until it knows", () => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <AuthNav />
      </AuthProvider>,
    );
    expect(screen.getByLabelText("Checking whether you are signed in")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
    expect(screen.queryByText("Log out")).not.toBeInTheDocument();
  });

  it("offers Log in and Sign up to someone who is signed out", () => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <AuthNav />
      </AuthProvider>,
    );
    act(() => fake.announce(null));
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
    expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
  });

  it("shows the display name and a Log out button to someone who is signed in, and never an email", () => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <AuthNav />
      </AuthProvider>,
    );
    act(() => fake.announce({ uid: "u1", displayName: "Ada L." }));
    expect(screen.getByText("Ada L.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My games" })).toHaveAttribute("href", "/games");
    expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/@/);
  });

  it("logs out when the button is pressed, shows that it is working, then goes home", async () => {
    const user = userEvent.setup();
    const fake = fakeAuthService();
    const pending = deferred();
    fake.spies.logOut.mockReturnValue(pending.promise);
    render(
      <AuthProvider service={fake.service}>
        <AuthNav />
      </AuthProvider>,
    );
    act(() => fake.announce({ uid: "u1", displayName: "Ada L." }));
    await user.click(screen.getByRole("button", { name: "Log out" }));
    expect(screen.getByRole("button", { name: "Logging out…" })).toBeDisabled();
    await act(async () => pending.resolve());
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/"));
    expect(fake.spies.logOut).toHaveBeenCalledTimes(1);
  });

  it("changes as people sign in and out, and stops listening when it goes away", () => {
    const fake = fakeAuthService();
    const { unmount } = render(
      <AuthProvider service={fake.service}>
        <AuthNav />
      </AuthProvider>,
    );
    act(() => fake.announce({ uid: "u1", displayName: "Ada L." }));
    expect(screen.getByText("Ada L.")).toBeInTheDocument();
    act(() => fake.announce(null));
    expect(screen.getByRole("link", { name: "Log in" })).toBeInTheDocument();
    unmount();
    expect(() => fake.announce({ uid: "u2", displayName: "Late" })).not.toThrow();
  });

  it("carries on as 'signed out' if signing in is not set up on this site", async () => {
    const broken = {
      onUserChange: () => {
        throw new Error("Environment variables are not set up correctly");
      },
    } as unknown as AuthService;
    render(
      <AuthProvider service={broken}>
        <AuthNav />
      </AuthProvider>,
    );
    expect(await screen.findByRole("link", { name: "Log in" })).toBeInTheDocument();
  });
});

describe("useAuth and useRequireUser", () => {
  it("useAuth refuses to be used outside the provider", () => {
    function Bad() {
      useAuth();
      return null;
    }
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Bad />)).toThrow(/inside <AuthProvider>/);
    spy.mockRestore();
  });

  function Probe({ here }: { here: string }) {
    const user = useRequireUser(here);
    return <p>{user ? `hello ${user.displayName}` : "waiting"}</p>;
  }

  it("waits while loading, lets a signed-in person through, and sends a signed-out one to log in and back", () => {
    const fake = fakeAuthService();
    render(
      <AuthProvider service={fake.service}>
        <Probe here="/games/abc" />
      </AuthProvider>,
    );
    expect(screen.getByText("waiting")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();

    act(() => fake.announce({ uid: "u1", displayName: "Ada L." }));
    expect(screen.getByText("hello Ada L.")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();

    act(() => fake.announce(null));
    expect(nav.replace).toHaveBeenCalledWith("/login?next=%2Fgames%2Fabc");
  });
});
