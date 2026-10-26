import { withUser } from "../_lib/guard";
import { getServices } from "../_lib/compose";
import { errorResponse, parseWith, queryOf, readJson } from "../_lib/respond";
import { createGameSchema, listGamesSchema } from "@/services/moveSchemas";

// POST /api/games  { countryCode }  -> starts a game for the signed-in user (5.1)
// GET  /api/games?status=&search=&sort=  -> the signed-in user's own games (5.2)
// Creating a game has no existing game to own, so it uses withUser only; every route inside one game also uses assertCanPlay.

export const maxDuration = 60; // seconds; if an NPC goes first, its turns are played before answering

export async function POST(request: Request) {
  return withUser(request, async (user) => {
    try {
      const input = parseWith(createGameSchema, await readJson(request));
      return Response.json(await getServices().game.createGame(user, input), { status: 201 });
    } catch (error) {
      return errorResponse(error);
    }
  });
}

export async function GET(request: Request) {
  return withUser(request, async (user) => {
    try {
      const query = parseWith(listGamesSchema, queryOf(request));
      return Response.json({ games: await getServices().game.listGames(user, query) });
    } catch (error) {
      return errorResponse(error);
    }
  });
}
