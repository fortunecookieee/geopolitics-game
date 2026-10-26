import { assertCanPlay } from "@/services/assertCanPlay";
import { revisionOnlySchema } from "@/services/moveSchemas";
import { getServices } from "../../../../_lib/compose";
import { withUser } from "../../../../_lib/guard";
import { errorResponse, parseWith, readJson } from "../../../../_lib/respond";

// POST /api/games/{id}/attack/stop: the owner, on their turn, in a game in progress. The body carries the revision
// the browser last saw; a stale one is refused (409) and nothing is applied.

export const maxDuration = 60; // seconds; see NPC_ROUTE_MAX_DURATION_SECONDS: this move may be followed by NPC turns

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withUser(request, async (user) => {
    try {
      const { id } = await params;
      const { game } = getServices();
      const record = await game.find(id);
      assertCanPlay(user, record);
      const input = parseWith(revisionOnlySchema, await readJson(request));
      return Response.json(await game.stopAttack(user, record, input));
    } catch (error) {
      return errorResponse(error);
    }
  });
}
