import { assertCanPlay } from "@/services/assertCanPlay";
import { attackStartSchema } from "@/services/moveSchemas";
import { getServices } from "../../../../_lib/compose";
import { withUser } from "../../../../_lib/guard";
import { errorResponse, parseWith, readJson } from "../../../../_lib/respond";

// POST /api/games/{id}/attack/start: the owner, on their turn, in a game in progress. The body carries the revision
// the browser last saw; a stale one is refused (409) and nothing is applied.

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withUser(request, async (user) => {
    try {
      const { id } = await params;
      const { game } = getServices();
      const record = await game.find(id);
      assertCanPlay(user, record);
      const input = parseWith(attackStartSchema, await readJson(request));
      return Response.json(await game.startAttack(user, record, input));
    } catch (error) {
      return errorResponse(error);
    }
  });
}
