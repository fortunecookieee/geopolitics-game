import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthService } from "@/lib/auth.client";
import { AdminTokenVerifier } from "@/lib/tokenVerifier.admin";
import { AuthError, AuthGuard } from "@/services/AuthGuard";
import { createEmulatorAdminAuth, createEmulatorAuth, type EmulatorAdminAuth, type EmulatorAuth } from "../../scripts/lib/authEmulator.mts";

// Task 4.2, proved with the real Firebase Admin SDK checking real tokens from the local Auth emulator.
// Same guards as the other Auth tests: local emulator only, demo- project only, no real key, nothing real is reachable.

let client: EmulatorAuth;
let admin: EmulatorAdminAuth;
let service: AuthService;
let guard: AuthGuard;

beforeAll(async () => {
  client = await createEmulatorAuth();
  admin = await createEmulatorAdminAuth();
  service = new AuthService(client.auth);
  guard = new AuthGuard(new AdminTokenVerifier(admin.auth));
});
afterAll(async () => {
  await client?.close();
  await admin?.close();
});
beforeEach(async () => {
  await client.auth.signOut();
  await client.clearAccounts();
});

const ada = { displayName: "Ada L.", email: "ada@example.com", password: "correct horse battery" };
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
/** A hand-made token with no signature. The emulator (and only the emulator) accepts these, which lets us pick the expiry. */
function unsignedToken(claims: { uid: string; name?: string; expiresInSeconds: number }) {
  const now = Math.floor(Date.now() / 1000);
  return [
    b64({ alg: "none", typ: "JWT" }),
    b64({
      iss: `https://securetoken.google.com/${admin.projectId}`,
      aud: admin.projectId,
      auth_time: now, // not earlier than the account was created, or the emulator calls the token revoked
      user_id: claims.uid,
      sub: claims.uid,
      iat: now,
      exp: now + claims.expiresInSeconds,
      name: claims.name,
      firebase: { identities: {}, sign_in_provider: "password" },
    }),
    "",
  ].join(".");
}
const outcome = (header: string | null) =>
  guard.authenticate(header).then(
    (user) => ({ status: 200, user }),
    (error) => ({ status: error instanceof AuthError ? error.status : -1, user: undefined }),
  );

describe("AuthGuard against the Auth emulator", () => {
  it("a valid token gives the uid and the verified display name (and only those)", async () => {
    const signedUp = await service.signUp(ada);
    const token = (await service.getIdToken())!;
    const { status, user } = await outcome(`Bearer ${token}`);
    expect(status).toBe(200);
    expect(user).toEqual({ uid: signedUp.uid, displayName: "Ada L." });
    expect(JSON.stringify(user)).not.toContain(ada.email);
  });

  it("an account whose name is an email address gets the safe fallback name, not the email", async () => {
    const created = await admin.auth.createUser({ email: "x@example.com", password: "whatever123", displayName: "x@example.com" });
    const { status, user } = await outcome(`Bearer ${unsignedToken({ uid: created.uid, name: "x@example.com", expiresInSeconds: 600 })}`);
    expect(status).toBe(200);
    expect(user?.displayName).toBe("Player");
  });

  it("no header, a wrong scheme and garbage are all 401", async () => {
    await service.signUp(ada);
    const token = (await service.getIdToken())!;
    for (const header of [null, "", `Basic ${token}`, `bearer ${token}`, token, "Bearer garbage", "Bearer a.b.c", `Bearer ${token}x.`]) {
      expect((await outcome(header)).status, String(header).slice(0, 12)).toBe(401);
    }
  });

  it("an expired token is a 401, while the same hand-made token with time left is accepted (so the expiry is the reason)", async () => {
    const created = await admin.auth.createUser({ email: "e@example.com", password: "whatever123", displayName: "Eve" });
    expect((await outcome(`Bearer ${unsignedToken({ uid: created.uid, name: "Eve", expiresInSeconds: 600 })}`)).status).toBe(200);
    expect((await outcome(`Bearer ${unsignedToken({ uid: created.uid, name: "Eve", expiresInSeconds: -60 })}`)).status).toBe(401);
  });

  it("a token for a deleted user is a 401 (only the revocation check catches this)", async () => {
    const signedUp = await service.signUp(ada);
    const token = (await service.getIdToken())!;
    expect((await outcome(`Bearer ${token}`)).status).toBe(200);
    await admin.auth.deleteUser(signedUp.uid);
    expect((await outcome(`Bearer ${token}`)).status).toBe(401);
  });

  it("a disabled user, and a user whose sign-ins were revoked, are refused", async () => {
    const signedUp = await service.signUp(ada);
    const token = (await service.getIdToken())!;
    await admin.auth.updateUser(signedUp.uid, { disabled: true });
    expect((await outcome(`Bearer ${token}`)).status).toBe(401);
    await admin.auth.updateUser(signedUp.uid, { disabled: false });
    expect((await outcome(`Bearer ${token}`)).status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 1100)); // revocation is measured in whole seconds
    await admin.auth.revokeRefreshTokens(signedUp.uid);
    expect((await outcome(`Bearer ${token}`)).status).toBe(401);
  });

  it("a token edited to claim somebody else's uid does not get in as them (that uid has no account)", async () => {
    await service.signUp(ada);
    const [header, payload] = (await service.getIdToken())!.split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
    const forged = [header, b64({ ...claims, user_id: "someone-else", sub: "someone-else" }), ""].join(".");
    expect((await outcome(`Bearer ${forged}`)).status).toBe(401);
  });

  it("the check does not print anything, even for bad tokens", async () => {
    const spies = (["log", "info", "warn", "error"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    await service.signUp(ada);
    const token = (await service.getIdToken())!;
    await outcome(`Bearer ${token}x.y`);
    await outcome(`Bearer ${unsignedToken({ uid: "nobody", expiresInSeconds: -5 })}`);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});
