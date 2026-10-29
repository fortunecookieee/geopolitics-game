import { getServices } from "../../_lib/compose";
import { withPublicRead } from "../../_lib/guard";
import { errorResponse } from "../../_lib/respond";

// GET /api/games/{id}: the public view of one game. No sign-in needed: anyone with the link may watch (looser limit per IP).

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withPublicRead(request, async () => {
    try {
      const { id } = await params;
      return Response.json({ game: await getServices().game.getGame(id) });
    } catch (error) {
      return errorResponse(error);
    }
  });
}
