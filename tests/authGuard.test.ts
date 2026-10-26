import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminTokenVerifier } from "@/lib/tokenVerifier.admin";
import { TokenRejectedError, type TokenVerifier } from "@/lib/tokenVerifier";
import { AuthError, AuthGuard } from "@/services/AuthGuard";
import { authFailureResponse, withUser } from "@/app/api/_lib/guard";

// Task 4.2: the server's front door, with a fake token checker (the real one is proved on the Auth emulator).

const TOKEN = "aaaa1111.bbbb2222secretpart.cccc3333";
const fakeVerifier = (impl?: TokenVerifier["verify"]) => {
  const verify = vi.fn(impl ?? (async () => ({ uid: "uid-1", name: "Ada L." })));
  return { verifier: { verify } as TokenVerifier, verify };
};
const status = async (guard: AuthGuard, header: string | null | undefined) =>
  guard.authenticate(header).then(
    () => 200,
    (e) => (e instanceof AuthError ? e.status : -1),
  );

afterEach(() => vi.restoreAllMocks());

describe("AuthGuard: the header", () => {
  it("accepts exactly 'Bearer <token>' and returns only the uid and display name", async () => {
    const { verifier, verify } = fakeVerifier();
    const user = await new AuthGuard(verifier).authenticate(`Bearer ${TOKEN}`);
    expect(user).toEqual({ uid: "uid-1", displayName: "Ada L." });
    expect(Object.keys(user).sort()).toEqual(["displayName", "uid"]);
    expect(Object.isFrozen(user)).toBe(true);
    expect(verify).toHaveBeenCalledWith(TOKEN, { checkRevoked: true }); // revoked/deleted/disabled accounts are always checked
  });

  it.each([
    ["missing", null],
    ["undefined", undefined],
    ["empty", ""],
    ["only the scheme", "Bearer"],
    ["scheme and a space", "Bearer "],
    ["lowercase scheme", `bearer ${TOKEN}`],
    ["upper-case scheme", `BEARER ${TOKEN}`],
    ["Basic scheme", `Basic ${TOKEN}`],
    ["Token scheme", `Token ${TOKEN}`],
    ["no scheme", TOKEN],
    ["two spaces", `Bearer  ${TOKEN}`],
    ["a tab", `Bearer\t${TOKEN}`],
    ["leading space", ` Bearer ${TOKEN}`],
    ["trailing space", `Bearer ${TOKEN} `],
    ["trailing newline", `Bearer ${TOKEN}\n`],
    ["two tokens", `Bearer ${TOKEN} ${TOKEN}`],
    ["comma-joined", `Bearer ${TOKEN}, Bearer ${TOKEN}`],
    ["garbage", "Bearer not-a-token"],
    ["two parts only", "Bearer aaa.bbb"],
    ["four parts", "Bearer aaa.bbb.ccc.ddd"],
    ["odd characters", "Bearer aaa.b b.ccc"],
    ["quotes", `Bearer "${TOKEN}"`],
    ["huge", `Bearer ${"a".repeat(9000)}.b.c`],
  ])("%s is a 401 and the checker is never asked", async (_name, header) => {
    const { verifier, verify } = fakeVerifier();
    expect(await status(new AuthGuard(verifier), header)).toBe(401);
    expect(verify).not.toHaveBeenCalled();
  });

  it("an unsigned-style token (empty last part) still goes to the checker, which decides", async () => {
    const { verifier, verify } = fakeVerifier();
    await new AuthGuard(verifier).authenticate("Bearer aaa.bbb.");
    expect(verify).toHaveBeenCalledOnce();
  });
});

describe("AuthGuard: what the checker says", () => {
  it("a rejected token is a 401", async () => {
    const { verifier } = fakeVerifier(async () => { throw new TokenRejectedError(); });
    expect(await status(new AuthGuard(verifier), `Bearer ${TOKEN}`)).toBe(401);
  });

  it("a checker that could not check (network, setup) is a 503, not a 401, and still lets nobody in", async () => {
    const { verifier } = fakeVerifier(async () => { throw new Error(`boom with ${TOKEN} inside`); });
    expect(await status(new AuthGuard(verifier), `Bearer ${TOKEN}`)).toBe(503);
  });

  it("a checker that answers without a uid lets nobody in", async () => {
    for (const bad of [{}, { uid: "" }, { uid: 5 }, { uid: null }]) {
      const { verifier } = fakeVerifier(async () => bad as never);
      expect(await status(new AuthGuard(verifier), `Bearer ${TOKEN}`)).toBe(401);
    }
  });

  it("the display name is the sanitised verified name: never an email, never missing", async () => {
    for (const [name, expected] of [["ada@example.com", "Player"], [undefined, "Player"], ["", "Player"], [{ x: 1 }, "Player"], ["  Ada  ", "Ada"], ["x".repeat(41), "Player"]] as const) {
      const { verifier } = fakeVerifier(async () => ({ uid: "u", name }));
      expect((await new AuthGuard(verifier).authenticate(`Bearer ${TOKEN}`)).displayName).toBe(expected);
    }
  });

  it("ignores any uid or name the request sends elsewhere: only the guard's input is the header", async () => {
    const { verifier } = fakeVerifier(async () => ({ uid: "real-uid", name: "Real" }));
    const guard = new AuthGuard(verifier);
    const user = await withUser(
      new Request("http://x/api?uid=evil", { method: "POST", headers: { authorization: `Bearer ${TOKEN}`, "x-uid": "evil", "x-user-id": "evil" }, body: JSON.stringify({ uid: "evil", ownerUid: "evil", displayName: "Evil" }) }),
      async (u) => Response.json(u),
      () => guard,
    ).then((r) => r.json());
    expect(user).toEqual({ uid: "real-uid", displayName: "Real" });
  });
});

describe("AuthGuard: nothing leaks", () => {
  it("errors and responses carry only fixed generic text: no token, no part of one, no reason", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const kinds = [
      async () => { throw new TokenRejectedError(); },
      async () => { throw new Error(`SDK says: bad token ${TOKEN}`); },
      async () => { throw Object.assign(new Error(`expired ${TOKEN}`), { code: "auth/id-token-expired" }); },
    ];
    const seen: string[] = [];
    for (const kind of kinds) {
      const guard = new AuthGuard(fakeVerifier(kind).verifier);
      for (const header of [`Bearer ${TOKEN}`, `bearer ${TOKEN}`]) {
        const response = await withUser(new Request("http://x", { headers: { authorization: header } }), async () => Response.json({}), () => guard);
        seen.push(await response.text(), JSON.stringify([...response.headers]));
      }
      const error = await guard.authenticate(`Bearer ${TOKEN}`).catch((e: AuthError) => e);
      seen.push(String((error as Error).message), String((error as Error).stack), JSON.stringify(error), String((error as { cause?: unknown }).cause));
    }
    for (const text of seen) for (const piece of [TOKEN, "bbbb2222", "secretpart", "cccc3333", "aaaa1111"]) expect(text).not.toContain(piece);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it("401 and 503 answers have the documented shape; 401 asks for a Bearer token", async () => {
    const r401 = authFailureResponse(new AuthError(401));
    expect(r401.status).toBe(401);
    expect(r401.headers.get("www-authenticate")).toBe("Bearer");
    expect(await r401.json()).toEqual({ error: "unauthorized", message: "Sign in to continue." });
    const r503 = authFailureResponse(new AuthError(503));
    expect(r503.status).toBe(503);
    expect(r503.headers.get("www-authenticate")).toBeNull();
  });

  it("the handler does not run at all unless the guard says yes; a guard that cannot even be set up is a generic 503", async () => {
    const handler = vi.fn(async () => Response.json({ ok: true }));
    const refused = new AuthGuard(fakeVerifier(async () => { throw new TokenRejectedError(); }).verifier);
    expect((await withUser(new Request("http://x"), handler, () => refused)).status).toBe(401);
    const broken = await withUser(new Request("http://x", { headers: { authorization: `Bearer ${TOKEN}` } }), handler, () => { throw new Error("missing FIREBASE_ADMIN_PRIVATE_KEY=secret"); });
    expect(broken.status).toBe(503);
    expect(await broken.text()).not.toContain("secret");
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("AdminTokenVerifier: which SDK errors mean 'bad token'", () => {
  const failing = (code?: string) => new AdminTokenVerifier({ verifyIdToken: async () => { throw Object.assign(new Error(`SDK detail ${TOKEN}`), code ? { code } : {}); } });

  it.each(["auth/argument-error", "auth/invalid-id-token", "auth/id-token-expired", "auth/id-token-revoked", "auth/user-disabled", "auth/user-not-found"])("%s is a rejected token", async (code) => {
    await expect(failing(code).verify(TOKEN, { checkRevoked: true })).rejects.toBeInstanceOf(TokenRejectedError);
  });

  it.each(["auth/internal-error", "app/network-error", "ECONNREFUSED", undefined])("%s is 'could not check' with a message that quotes nothing", async (code) => {
    const error = await failing(code).verify(TOKEN, { checkRevoked: true }).catch((e: Error) => e);
    expect(error).not.toBeInstanceOf(TokenRejectedError);
    expect((error as Error).message).not.toContain(TOKEN);
    expect((error as { cause?: unknown }).cause).toBeUndefined();
  });

  it("passes the revocation flag to the SDK and keeps only uid and name", async () => {
    const verifyIdToken = vi.fn(async () => ({ uid: "u", name: "N", email: "a@b.c", iss: "x" }));
    const out = await new AdminTokenVerifier({ verifyIdToken }).verify(TOKEN, { checkRevoked: true });
    expect(verifyIdToken).toHaveBeenCalledWith(TOKEN, true);
    expect(out).toEqual({ uid: "u", name: "N" });
  });
});
