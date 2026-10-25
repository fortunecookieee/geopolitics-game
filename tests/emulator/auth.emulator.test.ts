import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from "firebase/auth";
import { AuthService, type AuthUser } from "@/lib/auth.client";
import { AuthFlowError, WRONG_LOGIN_MESSAGE, friendlyAuthMessage } from "@/lib/authErrors";
import { sanitizeDisplayName } from "@/lib/authSchemas";
import { createEmulatorAuth, type EmulatorAuth } from "../../scripts/lib/authEmulator.mts";

// Task 4.1, proved against the real Firebase Authentication library talking to the local Auth emulator.
// `npm run test:emulator` starts the emulators, runs this, and stops them. Nothing here can reach your real Auth
// users: createEmulatorAuth() refuses anything but a local emulator and a demo- project, with made-up settings.

let emulator: EmulatorAuth;
let service: AuthService;

beforeAll(async () => {
  emulator = await createEmulatorAuth();
  service = new AuthService(emulator.auth);
});

afterAll(async () => {
  await emulator?.close();
});

beforeEach(async () => {
  await emulator.auth.signOut();
  await emulator.clearAccounts();
});

const ada = { displayName: "Ada L.", email: "ada@example.com", password: "correct horse battery" };
const claims = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")) as Record<string, unknown>;
const codeOf = (error: unknown) => (error as { code?: string }).code;

describe("sign up", () => {
  it("creates the account, signs the person in, and puts the display name in the Firebase profile", async () => {
    const user = await service.signUp(ada);
    expect(user.displayName).toBe("Ada L.");
    expect(user.uid).toMatch(/\S{10,}/);
    expect(emulator.auth.currentUser?.uid).toBe(user.uid);
    expect(emulator.auth.currentUser?.displayName).toBe("Ada L.");
  });

  it("the ID token the server will receive carries the display name, and the display name is not the email", async () => {
    await service.signUp(ada);
    const token = (await service.getIdToken())!;
    const payload = claims(token);
    expect(payload.name).toBe("Ada L.");
    expect(payload.name).not.toBe(ada.email);
    expect(payload.user_id ?? payload.sub).toBe(emulator.auth.currentUser?.uid);
    expect(sanitizeDisplayName(payload.name)).toBe("Ada L."); // exactly what the server will publish in task 5.1
  });

  it("trims the name and email the person typed", async () => {
    const user = await service.signUp({ displayName: "  Ada L.  ", email: "  ada@example.com ", password: ada.password });
    expect(user.displayName).toBe("Ada L.");
    await service.logOut();
    expect((await service.logIn({ email: "ada@example.com", password: ada.password })).displayName).toBe("Ada L.");
  });

  it("an email already in use is refused with the real Firebase code, shown as a friendly sentence", async () => {
    await service.signUp(ada);
    await service.logOut();
    const error = await service.signUp({ ...ada, displayName: "Someone Else" }).catch((e) => e);
    expect(codeOf(error)).toBe("auth/email-already-in-use");
    expect(friendlyAuthMessage(error)).toBe("An account with this email already exists. Try logging in instead.");
    expect(emulator.auth.currentUser).toBeNull();
  });

  it("our own rules stop bad input before anything is created (no account appears)", async () => {
    for (const bad of [
      { ...ada, displayName: "ada@example.com" },
      { ...ada, displayName: "   " },
      { ...ada, email: "not-an-email" },
      { ...ada, password: "short" },
    ]) {
      await expect(service.signUp(bad)).rejects.toBeInstanceOf(AuthFlowError);
    }
    await expect(service.logIn({ email: ada.email, password: ada.password })).rejects.toMatchObject({ code: expect.stringMatching(/^auth\/(invalid-credential|user-not-found)$/) });
  });

  it("the real Firebase codes for a weak password and a malformed email map to friendly sentences", async () => {
    const weak = await createUserWithEmailAndPassword(emulator.auth, "weak@example.com", "abc").catch((e) => e);
    expect(codeOf(weak)).toBe("auth/weak-password");
    expect(friendlyAuthMessage(weak)).toBe("That password is too easy to guess. Use at least 8 characters.");
    const badEmail = await createUserWithEmailAndPassword(emulator.auth, "not-an-email", "abcdefgh").catch((e) => e);
    expect(codeOf(badEmail)).toBe("auth/invalid-email");
    expect(friendlyAuthMessage(badEmail)).toBe("Enter a valid email address, like name@example.com.");
  });
});

describe("log in and log out", () => {
  it("logs in with the right password, and the display name comes back", async () => {
    await service.signUp(ada);
    await service.logOut();
    expect(emulator.auth.currentUser).toBeNull();
    const user = await service.logIn({ email: ada.email, password: ada.password });
    expect(user.displayName).toBe("Ada L.");
    expect(emulator.auth.currentUser?.uid).toBe(user.uid);
  });

  it("a wrong password and an unknown email give the SAME friendly message, so accounts cannot be probed", async () => {
    await service.signUp(ada);
    await service.logOut();
    const wrongPassword = await service.logIn({ email: ada.email, password: "wrong password!" }).catch((e) => e);
    const unknownEmail = await service.logIn({ email: "nobody@example.com", password: "whatever it is" }).catch((e) => e);
    expect(friendlyAuthMessage(wrongPassword)).toBe(WRONG_LOGIN_MESSAGE);
    expect(friendlyAuthMessage(unknownEmail)).toBe(WRONG_LOGIN_MESSAGE);
    // (The emulator reports two different codes here, where the real project reports one for both. Either way the screen says the same thing.)
    expect(["auth/wrong-password", "auth/invalid-credential"]).toContain(codeOf(wrongPassword));
    expect(["auth/user-not-found", "auth/invalid-credential"]).toContain(codeOf(unknownEmail));
    expect(emulator.auth.currentUser).toBeNull();
  });

  it("logging out signs the person out", async () => {
    await service.signUp(ada);
    await service.logOut();
    expect(emulator.auth.currentUser).toBeNull();
    expect(await service.getIdToken()).toBeNull();
  });

  it("announces who is signed in as it changes: the name arrives with the sign-up (never a 'Player' flash, never the email)", async () => {
    const seen: (AuthUser | null)[] = [];
    const stop = service.onUserChange((u) => seen.push(u));
    await new Promise((resolve) => setTimeout(resolve, 50)); // let the first "nobody yet" announcement arrive
    seen.length = 0;

    await service.signUp(ada);
    expect(seen.at(-1)).toEqual({ uid: emulator.auth.currentUser!.uid, displayName: "Ada L." }); // already right when sign-up returns
    expect(seen.some((u) => u?.displayName === "Player")).toBe(false);

    await service.logOut();
    await new Promise((resolve) => setTimeout(resolve, 50));
    stop();
    expect(seen.at(-1)).toBeNull();
    expect(JSON.stringify(seen)).not.toContain("ada@example.com");
  });

  it("a different person logging in gets their own name, not the previous person's", async () => {
    await service.signUp(ada);
    await service.logOut();
    await service.signUp({ displayName: "Grace H.", email: "grace@example.com", password: "another good one" });
    await service.logOut();
    expect((await service.logIn({ email: ada.email, password: ada.password })).displayName).toBe("Ada L.");
    await service.logOut();
    expect((await service.logIn({ email: "grace@example.com", password: "another good one" })).displayName).toBe("Grace H.");
  });
});

describe("the emulator is a separate world from the real project", () => {
  it("talks to the local emulator only, with made-up settings", () => {
    expect(emulator.host).toMatch(/^(127\.0\.0\.1|localhost):\d+$/);
    expect(emulator.projectId.startsWith("demo-")).toBe(true);
    expect(emulator.auth.config.apiKey).toBe("demo-api-key-not-a-real-key");
    expect(emulator.auth.emulatorConfig?.host).toMatch(/^(127\.0\.0\.1|localhost)$/);
  });

  it("an account made here can be found by signing in directly through the library too", async () => {
    await service.signUp(ada);
    await service.logOut();
    const direct = await signInWithEmailAndPassword(emulator.auth, ada.email, ada.password);
    expect(direct.user.displayName).toBe("Ada L.");
  });
});
