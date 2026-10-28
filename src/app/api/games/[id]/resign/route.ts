import { assertOwner } from "@/services/assertCanPlay";
import { revisionOnlySchema } from "@/services/moveSchemas";
import { getServices } from "../../../_lib/compose";
import { withUser } from "../../../_lib/guard";
import { errorResponse, parseWith, readJson } from "../../../_lib/respond";

// POST /api/games/{id}/resign: the owner gives the game up. It uses assertOwner and not the "human's turn" check, because
// resigning is allowed on any turn (it is how a game left in the middle of NPC turns, or of an attack, can be ended). The
// body carries the revision the browser last saw; a stale one is refused (409) and nothing is applied. A finished game is
// refused (409). The game ends as a loss with no winner; no rule, dice or NPC behaviour changes.

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withUser(request, async (user) => {
    try {
      const { id } = await params;
      const { game } = getServices();
      const record = await game.find(id);
      assertOwner(user, record);
      const input = parseWith(revisionOnlySchema, await readJson(request));
      return Response.json(await game.resign(user, record, input));
    } catch (error) {
      return errorResponse(error);
    }
  });
}
