import { describe, expect, it, vi } from "vitest";
import type { Auth } from "firebase/auth";
import { AuthService, type AuthSdk } from "@/lib/auth.client";
import { AuthFlowError, friendlyAuthMessage } from "@/lib/authErrors";

// The auth service against a stand-in for Firebase, so the ORDER of calls and what is (not) passed can be checked.

function makeSdk(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const user = {
    uid: "u1",
    email: "ada@example.com",
    displayName: null as string | null,
    getIdToken: vi.fn(async (force?: boolean) => {
      calls.push(`getIdToken(${String(force)})`);
      return "token";
    }),
  };
  const base = {
    createUserWithEmailAndPassword: vi.fn(async () => {
      calls.push("create");
      return { user };
    }),
    updateProfile: vi.fn(async (_user: unknown, profile: { displayName?: string | null }) => {
      calls.push("updateProfile");
      user.displayName = profile.displayName ?? null;
    }),
    signInWithEmailAndPassword: vi.fn(async () => {
      calls.push("signIn");
      return { user };
    }),
    signOut: vi.fn(async () => void calls.push("signOut")),
    onIdTokenChanged: vi.fn((_auth: unknown, listener: (u: unknown) => void) => {
      listener(null);
      listener(user);
      return () => void calls.push("unsubscribe");
    }),
  };
  const sdk = { ...base, ...overrides } as typeof base;
  const auth = { currentUser: user } as unknown as Auth;
  return { service: new AuthService(auth, sdk as unknown as AuthSdk), sdk, user, calls, auth };
}

describe("AuthService.signUp", () => {
  it("creates the account, saves the display name, then refreshes the token so it carries the name (in that order)", async () => {
    const { service, calls } = makeSdk();
    const result = await service.signUp({ displayName: "  Ada L. ", email: " ada@example.com ", password: "correct horse" });
    expect(calls).toEqual(["create", "updateProfile", "getIdToken(true)"]);
    expect(result).toEqual({ uid: "u1", displayName: "Ada L." });
  });

  it("sends the trimmed email and the password to Firebase, and ONLY the display name into the profile (never the email)", async () => {
    const { service, sdk } = makeSdk();
    await service.signUp({ displayName: "Ada L.", email: " ada@example.com ", password: "correct horse" });
    expect(sdk.createUserWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), "ada@example.com", "correct horse");
    expect(sdk.updateProfile).toHaveBeenCalledTimes(1);
    expect(sdk.updateProfile.mock.calls[0][1]).toEqual({ displayName: "Ada L." });
    expect(JSON.stringify(sdk.updateProfile.mock.calls.map((call) => call[1]))).not.toContain("ada@example.com"); // the profile being saved, not the user it belongs to
  });

  it("never returns the email, and never uses it as the name", async () => {
    const { service } = makeSdk();
    const result = await service.signUp({ displayName: "Ada L.", email: "ada@example.com", password: "correct horse" });
    expect(JSON.stringify(result)).not.toContain("ada@example.com");
    expect(result.displayName).not.toBe("ada@example.com");
  });

  it("checks the input again itself, and talks to Firebase about nothing if it is wrong", async () => {
    const { service, sdk } = makeSdk();
    for (const bad of [
      { displayName: "", email: "ada@example.com", password: "correct horse" },
      { displayName: "ada@example.com", email: "ada@example.com", password: "correct horse" },
      { displayName: "Ada", email: "not an email", password: "correct horse" },
      { displayName: "Ada", email: "ada@example.com", password: "short" },
    ]) {
      await expect(service.signUp(bad)).rejects.toBeInstanceOf(AuthFlowError);
    }
    expect(sdk.createUserWithEmailAndPassword).not.toHaveBeenCalled();
    expect(sdk.updateProfile).not.toHaveBeenCalled();
  });

  it("lets Firebase's own error through untouched (so its code can be turned into a friendly message)", async () => {
    const taken = Object.assign(new Error("Firebase: Error (auth/email-already-in-use)."), { code: "auth/email-already-in-use" });
    const { service, sdk } = makeSdk({ createUserWithEmailAndPassword: vi.fn().mockRejectedValue(taken) });
    const error = await service.signUp({ displayName: "Ada", email: "ada@example.com", password: "correct horse" }).catch((e) => e);
    expect(error).toBe(taken);
    expect(friendlyAuthMessage(error)).toMatch(/already exists/);
    expect(sdk.updateProfile).not.toHaveBeenCalled();
  });

  it("if the name cannot be saved after the account was made, says so plainly", async () => {
    const { service } = makeSdk({ updateProfile: vi.fn().mockRejectedValue(new Error("network down")) });
    const error = await service.signUp({ displayName: "Ada", email: "ada@example.com", password: "correct horse" }).catch((e) => e);
    expect(error).toBeInstanceOf(AuthFlowError);
    expect(error.kind).toBe("profile");
    expect(friendlyAuthMessage(error)).toBe("Your account was created, but we couldn't save your display name. Please try again in a moment.");
    expect(error.message).not.toContain("network down");
  });
});

describe("AuthService.logIn / logOut / onUserChange", () => {
  it("logs in with the trimmed email and the password as typed", async () => {
    const { service, sdk, user } = makeSdk();
    user.displayName = "Ada L.";
    expect(await service.logIn({ email: " ada@example.com ", password: " pass with spaces " })).toEqual({ uid: "u1", displayName: "Ada L." });
    expect(sdk.signInWithEmailAndPassword).toHaveBeenCalledWith(expect.anything(), "ada@example.com", " pass with spaces ");
  });

  it("refuses an empty password without asking Firebase", async () => {
    const { service, sdk } = makeSdk();
    await expect(service.logIn({ email: "ada@example.com", password: "" })).rejects.toBeInstanceOf(AuthFlowError);
    expect(sdk.signInWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it("shows 'Player' for someone with no display name, never their email", async () => {
    const { service } = makeSdk();
    const result = await service.logIn({ email: "ada@example.com", password: "x" });
    expect(result).toEqual({ uid: "u1", displayName: "Player" });
  });

  it("logs out through Firebase", async () => {
    const { service, calls } = makeSdk();
    await service.logOut();
    expect(calls).toEqual(["signOut"]);
  });

  it("tells a listener who is signed in (no email) or null, and can stop listening", () => {
    const { service, user, calls } = makeSdk();
    user.displayName = "Ada L.";
    const seen: unknown[] = [];
    const stop = service.onUserChange((u) => seen.push(u));
    expect(seen).toEqual([null, { uid: "u1", displayName: "Ada L." }]);
    expect(JSON.stringify(seen)).not.toContain("ada@example.com");
    stop();
    expect(calls).toContain("unsubscribe");
  });

  it("while signing up, nobody is told 'signed in as Player'; once it is done they hear the finished profile, once", async () => {
    const { service, sdk, user, auth } = makeSdk();
    let notify!: (u: unknown) => void;
    sdk.onIdTokenChanged.mockImplementation((_auth: unknown, listener: (u: unknown) => void) => {
      notify = listener;
      return () => {};
    });
    const seen: unknown[] = [];
    service.onUserChange((u) => seen.push(u));
    sdk.createUserWithEmailAndPassword.mockImplementation(async () => {
      notify(user); // Firebase announces the new account straight away, before the name is saved
      return { user };
    });
    sdk.updateProfile.mockImplementation(async (_u: unknown, profile: { displayName?: string | null }) => {
      user.displayName = profile.displayName ?? null;
    });
    await service.signUp({ displayName: "Ada L.", email: "ada@example.com", password: "correct horse" });
    expect(seen).toEqual([{ uid: "u1", displayName: "Ada L." }]);
    void auth;
    notify(null); // later changes are passed on normally
    expect(seen.at(-1)).toBeNull();
  });

  it("if the account could not be made, listeners hear that nobody is signed in (and the hold on announcements is lifted)", async () => {
    const boom = Object.assign(new Error("taken"), { code: "auth/email-already-in-use" });
    const { service, auth, sdk } = makeSdk({ createUserWithEmailAndPassword: vi.fn().mockRejectedValue(boom) });
    (auth as unknown as { currentUser: unknown }).currentUser = null;
    const seen: unknown[] = [];
    service.onUserChange((u) => seen.push(u));
    await expect(service.signUp({ displayName: "Ada", email: "ada@example.com", password: "correct horse" })).rejects.toBe(boom);
    expect(seen.at(-1)).toBeNull();
    let notify!: (u: unknown) => void;
    sdk.onIdTokenChanged.mockImplementation((_a: unknown, l: (u: unknown) => void) => ((notify = l), () => {}));
    service.onUserChange((u) => seen.push(u));
    notify({ uid: "u9", displayName: "Grace" });
    expect(seen.at(-1)).toEqual({ uid: "u9", displayName: "Grace" });
  });

  it("gives out the current ID token to send to the server, or null when nobody is signed in", async () => {
    const { service, user, auth } = makeSdk();
    expect(await service.getIdToken()).toBe("token");
    expect(user.getIdToken).toHaveBeenCalled();
    (auth as unknown as { currentUser: unknown }).currentUser = null;
    expect(await service.getIdToken()).toBeNull();
  });
});
