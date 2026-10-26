import { getServices } from "../../_lib/compose";
import { errorResponse } from "../../_lib/respond";

// GET /api/games/{id}: the public view of one game. No sign-in needed: anyone with the link may watch.

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return Response.json({ game: await getServices().game.getGame(id) });
  } catch (error) {
    return errorResponse(error);
  }
}
