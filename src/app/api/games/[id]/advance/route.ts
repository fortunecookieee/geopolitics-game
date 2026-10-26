import { assertOwner } from "@/services/assertCanPlay";
import { getServices } from "../../../_lib/compose";
import { withUser } from "../../../_lib/guard";
import { errorResponse } from "../../../_lib/respond";

// POST /api/games/{id}/advance: plays any NPC turns that are waiting. This is how an interrupted NPC chain resumes.
//
// Owner only, but it is allowed DURING NPC turns, so it uses assertOwner and not the "human's turn" check. It takes no
// body, does nothing when it is already the human's turn (or the game is over), and is safe to call twice: two calls
// can never play the same NPC turn, because every NPC turn is saved from the revision it was read at.

export const maxDuration = 60; // seconds; see NPC_ROUTE_MAX_DURATION_SECONDS

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withUser(request, async (user) => {
    try {
      const { id } = await params;
      const { game } = getServices();
      const record = await game.find(id);
      assertOwner(user, record);
      return Response.json(await game.advance(user, record));
    } catch (error) {
      return errorResponse(error);
    }
  });
}
