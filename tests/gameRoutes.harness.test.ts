import { beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryGameRepository, InMemoryStore } from "@/data/memory";
import { TokenRejectedError, type TokenVerifier } from "@/lib/tokenVerifier";
import { AuthGuard } from "@/services/AuthGuard";
import { assertCanPlay, type AccessError } from "@/services/assertCanPlay";
import { accessFailureResponse, withUser } from "@/app/api/_lib/guard";
import { newGame } from "./helpers/games";

// Task 4.4 (the API half): a stand-in route built exactly the way Phase 5 routes must be built
// (withUser -> load the game -> assertCanPlay -> do the move), called like a browser would call it.
// The visitor-sees-no-controls half is a screen test and lives in tasks 8.6 and 8.10.

const TOKENS: Record<string, { uid: string; name: string }> = {
  "owner.token.sig": { uid: "owner-uid", name: "Olive" },
  "other.token.sig": { uid: "other-uid", name: "Otto" },
};
const verifier: TokenVerifier = {
  async verify(token) {
    const user = TOKENS[token];
    if (!user) throw new TokenRejectedError();
    return user;
  },
};
const guard = new AuthGuard(verifier);

let store: InMemoryStore;
let games: InMemoryGameRepository;
let gameId: string;
const moves = vi.fn();

/** What a Phase 5 move route looks like. */
async function POST(request: Request, id: string): Promise<Response> {
  return withUser(
    request,
    async (user) => {
      const record = await games.find(id);
      try {
        assertCanPlay(user, record);
      } catch (error) {
        return accessFailureResponse(error as AccessError);
      }
      moves(user.uid, id);
      return Response.json({ ok: true });
    },
    () => guard,
  );
}

const call = (token: string | null, body: unknown = {}) =>
  POST(
    new Request("http://x/api/games/g/skip", {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(body),
    }),
    gameId,
  );

beforeEach(async () => {
  moves.mockClear();
  store = new InMemoryStore();
  games = new InMemoryGameRepository(store);
  const saved = await games.create({
    ownerUid: "owner-uid",
    ownerName: "Olive",
    game: newGame(3), // the human is p3 and goes first
    initialEvents: [{ type: "game_created", round: 1, actorId: null, payload: {} }],
  });
  gameId = saved.record.id;
});

describe("a move route, called over the API", () => {
  it("a visitor with no token gets 401 and nothing happens", async () => {
    const response = await call(null);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(moves).not.toHaveBeenCalled();
  });

  it("a garbage or unknown token gets 401", async () => {
    expect((await call("garbage")).status).toBe(401);
    expect((await call("nobody.token.sig")).status).toBe(401);
    expect(moves).not.toHaveBeenCalled();
  });

  it("a different signed-in user gets 403 and nothing happens", async () => {
    const response = await call("other.token.sig");
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden", message: "Only the person who started this game can play it." });
    expect(moves).not.toHaveBeenCalled();
  });

  it("the owner is allowed", async () => {
    const response = await call("owner.token.sig");
    expect(response.status).toBe(200);
    expect(moves).toHaveBeenCalledWith("owner-uid", gameId);
  });

  it("claiming to be the owner in the body, query or headers does not help another user", async () => {
    const response = await POST(
      new Request(`http://x/api/games/g?ownerUid=owner-uid&uid=owner-uid`, {
        method: "POST",
        headers: { authorization: "Bearer other.token.sig", "x-uid": "owner-uid" },
        body: JSON.stringify({ uid: "owner-uid", ownerUid: "owner-uid", userId: "owner-uid" }),
      }),
      gameId,
    );
    expect(response.status).toBe(403);
    expect(moves).not.toHaveBeenCalled();
  });

  it("the owner gets 409 when it is not the human's turn", async () => {
    store.games.get(gameId)!.currentPlayerId = "p5";
    const response = await call("owner.token.sig");
    expect(response.status).toBe(409);
    expect((await response.json()).message).toBe("It isn't your turn.");
    expect(moves).not.toHaveBeenCalled();
  });

  it("the owner gets 409 when the game is finished (won or lost)", async () => {
    for (const status of ["won", "lost"] as const) {
      store.games.get(gameId)!.status = status;
      expect((await call("owner.token.sig")).status).toBe(409);
    }
    expect(moves).not.toHaveBeenCalled();
  });

  it("a game that does not exist is 404, only after the caller is proven", async () => {
    const missing = await POST(new Request("http://x", { method: "POST", headers: { authorization: "Bearer owner.token.sig" } }), "no-such-game");
    expect(missing.status).toBe(404);
    const visitor = await POST(new Request("http://x", { method: "POST" }), "no-such-game");
    expect(visitor.status).toBe(401);
  });

  it("a stranger is told 403 (not 409) even for a finished game, so a game's state is not probed through the API", async () => {
    store.games.get(gameId)!.status = "won";
    expect((await call("other.token.sig")).status).toBe(403);
  });
});
