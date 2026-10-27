// @vitest-environment jsdom
import "./helpers/dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { LogInForm } from "@/components/auth/LogInForm";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { PUBLIC_NAME_NOTICE } from "@/lib/authSchemas";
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

const firebaseError = (code: string) => Object.assign(new Error(`Firebase: Error (${code}).`), { code });

beforeEach(() => {
  nav.replace.mockReset();
  nav.push.mockReset();
  nav.search = "";
});

function renderWith(ui: React.ReactNode) {
  const fake = fakeAuthService();
  render(<AuthProvider service={fake.service}>{ui}</AuthProvider>);
  return fake;
}

async function fillSignUp(user: ReturnType<typeof userEvent.setup>, v: Partial<Record<"displayName" | "email" | "password" | "confirmPassword", string>> = {}) {
  const all = { displayName: "Ada L.", email: "ada@example.com", password: "correct horse", confirmPassword: "correct horse", ...v };
  if (all.displayName) await user.type(screen.getByLabelText("Display name"), all.displayName);
  if (all.email) await user.type(screen.getByLabelText("Email"), all.email);
  if (all.password) await user.type(screen.getByLabelText("Password"), all.password);
  if (all.confirmPassword) await user.type(screen.getByLabelText("Confirm password"), all.confirmPassword);
}

describe("sign-up form", () => {
  it("has four labelled boxes and says, right under the name box, that the name is public", () => {
    renderWith(<SignUpForm />);
    for (const label of ["Display name", "Email", "Password", "Confirm password"]) expect(screen.getByLabelText(label)).toBeInTheDocument();
    expect(screen.getByText(PUBLIC_NAME_NOTICE)).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toHaveAccessibleDescription(PUBLIC_NAME_NOTICE);
    expect(screen.getByText(/never shown to anyone/)).toBeInTheDocument();
  });

  it("tells the browser what each box is for (so password managers and phones help)", () => {
    renderWith(<SignUpForm />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByLabelText("Confirm password")).toHaveAttribute("autocomplete", "new-password");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  });

  it("an empty form shows a message under every box, marks them invalid, focuses the first, and sends nothing", async () => {
    const user = userEvent.setup();
    const { spies } = renderWith(<SignUpForm />);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Choose a display name.")).toBeInTheDocument();
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Use at least 8 characters.")).toBeInTheDocument();
    expect(screen.getByLabelText("Display name")).toBeInvalid();
    expect(screen.getByLabelText("Display name")).toHaveFocus();
    expect(spies.signUp).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["a bad email", { email: "nope" }, "Enter a valid email address, like name@example.com."],
    ["a short password", { password: "short", confirmPassword: "short" }, "Use at least 8 characters."],
    ["passwords that differ", { confirmPassword: "correct horsE" }, "The two passwords don't match."],
    ["a name with an @", { displayName: "ada@example.com" }, "Display names are public, so they can't contain @ (it might be an email address)."],
    ["a name that is too long", { displayName: "x".repeat(41) }, "Use at most 40 characters."],
  ])("refuses %s, with a plain message", async (_label, change, message) => {
    const user = userEvent.setup();
    const { spies } = renderWith(<SignUpForm />);
    await fillSignUp(user, change);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(spies.signUp).not.toHaveBeenCalled();
  });

  it("keeps the messages up to date as the person fixes things", async () => {
    const user = userEvent.setup();
    renderWith(<SignUpForm />);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    expect(screen.queryByText("Enter your email address.")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeValid();
  });

  it("sends the checked, trimmed values, then goes to the page they came from", async () => {
    const user = userEvent.setup();
    nav.search = "next=/games/abc123";
    const { spies } = renderWith(<SignUpForm />);
    spies.signUp.mockResolvedValue({ uid: "u1", displayName: "Ada L." });
    await fillSignUp(user, { displayName: "  Ada L.  ", email: " ada@example.com " });
    await user.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/games/abc123"));
    expect(spies.signUp).toHaveBeenCalledTimes(1);
    expect(spies.signUp).toHaveBeenCalledWith({ displayName: "Ada L.", email: "ada@example.com", password: "correct horse" });
    expect(spies.signUp.mock.calls[0][0]).not.toHaveProperty("confirmPassword");
  });

  it("goes home when there is no ?next=, and ignores one that leads to another site", async () => {
    for (const search of ["", "next=//evil.com", "next=https://evil.com", "next=/login"]) {
      nav.replace.mockReset();
      nav.search = search;
      const user = userEvent.setup();
      const { spies } = renderWith(<SignUpForm />);
      spies.signUp.mockResolvedValue({ uid: "u1", displayName: "Ada L." });
      await fillSignUp(user);
      await user.click(screen.getByRole("button", { name: "Create account" }));
      await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"), { timeout: 2000 });
      document.body.innerHTML = "";
    }
  });

  it("shows a loading state while it works, blocks a double submit, and goes on when done", async () => {
    const user = userEvent.setup();
    const { spies } = renderWith(<SignUpForm />);
    const pending = deferred<{ uid: string; displayName: string }>();
    spies.signUp.mockReturnValue(pending.promise);
    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const busy = await screen.findByRole("button", { name: "Creating account…" });
    expect(busy).toBeDisabled();
    expect(screen.getByLabelText("Email")).toBeDisabled();
    await user.click(busy);
    expect(spies.signUp).toHaveBeenCalledTimes(1);

    // even a submit that does not come from the button (Enter key, a script) is ignored while one is already in flight
    fireEvent.submit(document.querySelector("form")!);
    fireEvent.submit(document.querySelector("form")!);
    expect(spies.signUp).toHaveBeenCalledTimes(1);

    await act(async () => pending.resolve({ uid: "u1", displayName: "Ada L." }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
  });

  it("when sign-up fails it shows a friendly message (never a raw code), keeps what was typed, and lets them try again", async () => {
    const user = userEvent.setup();
    const { spies } = renderWith(<SignUpForm />);
    spies.signUp.mockRejectedValue(firebaseError("auth/email-already-in-use"));
    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("An account with this email already exists. Try logging in instead.");
    expect(alert.textContent).not.toMatch(/auth\/|Firebase/);
    expect(screen.getByLabelText("Email")).toHaveValue("ada@example.com");
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("explains it when sign-in is not set up on this site", async () => {
    const user = userEvent.setup();
    const fake = fakeAuthService();
    const { AuthFlowError } = await import("@/lib/authErrors");
    render(
      <AuthProvider service={fake.service}>
        <SignUpForm />
      </AuthProvider>,
    );
    fake.spies.signUp.mockRejectedValue(new AuthFlowError("not-configured", "Signing in isn't set up on this site yet."));
    await fillSignUp(user);
    await user.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Signing in isn't set up on this site yet.");
  });

  it("can show and hide both passwords", async () => {
    const user = userEvent.setup();
    renderWith(<SignUpForm />);
    const toggle = screen.getByRole("button", { name: "Show passwords" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await user.click(toggle);
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Confirm password")).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide passwords" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Hide passwords" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
  });

  it("links to log in, keeping the page they were heading to", () => {
    nav.search = "next=/games/abc";
    renderWith(<SignUpForm />);
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login?next=%2Fgames%2Fabc");
  });
});

describe("log-in form", () => {
  async function fillLogIn(user: ReturnType<typeof userEvent.setup>, email = "ada@example.com", password = "correct horse") {
    if (email) await user.type(screen.getByLabelText("Email"), email);
    if (password) await user.type(screen.getByLabelText("Password"), password);
  }

  it("has two labelled boxes with the right browser hints, and no public-name notice", () => {
    renderWith(<LogInForm />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Password")).toHaveAttribute("autocomplete", "current-password");
    expect(screen.queryByText(PUBLIC_NAME_NOTICE)).not.toBeInTheDocument();
  });

  it("an empty form shows messages and sends nothing", async () => {
    const user = userEvent.setup();
    const { spies } = renderWith(<LogInForm />);
    await user.click(screen.getByRole("button", { name: "Log in" }));
    expect(screen.getByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveFocus();
    expect(spies.logIn).not.toHaveBeenCalled();
  });

  it("logs in with the checked values and goes where they were heading", async () => {
    const user = userEvent.setup();
    nav.search = "next=/games/abc123";
    const { spies } = renderWith(<LogInForm />);
    spies.logIn.mockResolvedValue({ uid: "u1", displayName: "Ada L." });
    await fillLogIn(user, " ada@example.com ", "correct horse");
    await user.click(screen.getByRole("button", { name: "Log in" }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/games/abc123"));
    expect(spies.logIn).toHaveBeenCalledWith({ email: "ada@example.com", password: "correct horse" });
  });

  it("a wrong password and an unknown email show the SAME message", async () => {
    const shown: string[] = [];
    for (const code of ["auth/wrong-password", "auth/user-not-found", "auth/invalid-credential"]) {
      const user = userEvent.setup();
      const { spies } = renderWith(<LogInForm />);
      spies.logIn.mockRejectedValue(firebaseError(code));
      await fillLogIn(user);
      await user.click(screen.getByRole("button", { name: "Log in" }));
      shown.push((await screen.findByRole("alert")).textContent ?? "");
      document.body.innerHTML = "";
    }
    expect(new Set(shown)).toEqual(new Set(["Email or password is incorrect."]));
  });

  it.each([
    ["auth/too-many-requests", "Too many attempts. Please wait a few minutes and try again."],
    ["auth/network-request-failed", "We couldn't reach the server. Check your internet connection and try again."],
    ["auth/something-new", "Something went wrong. Please try again."],
  ])("shows a plain message for %s", async (code, message) => {
    const user = userEvent.setup();
    const { spies } = renderWith(<LogInForm />);
    spies.logIn.mockRejectedValue(firebaseError(code));
    await fillLogIn(user);
    await user.click(screen.getByRole("button", { name: "Log in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("shows a loading state and blocks a double submit", async () => {
    const user = userEvent.setup();
    const { spies } = renderWith(<LogInForm />);
    const pending = deferred<{ uid: string; displayName: string }>();
    spies.logIn.mockReturnValue(pending.promise);
    await fillLogIn(user);
    await user.click(screen.getByRole("button", { name: "Log in" }));
    const busy = await screen.findByRole("button", { name: "Logging in…" });
    expect(busy).toBeDisabled();
    await user.click(busy);
    fireEvent.submit(document.querySelector("form")!); // a submit that does not come from the button is ignored too
    expect(spies.logIn).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve({ uid: "u1", displayName: "Ada L." }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"));
  });

  it("can show and hide the password, and links to sign up", async () => {
    const user = userEvent.setup();
    nav.search = "next=/games/abc";
    renderWith(<LogInForm />);
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute("href", "/signup?next=%2Fgames%2Fabc");
  });
});
