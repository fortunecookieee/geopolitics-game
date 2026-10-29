import { getServices } from "../../../_lib/compose";
import { withPublicRead } from "../../../_lib/guard";
import { errorResponse, parseWith, queryOf } from "../../../_lib/respond";
import { eventsQuerySchema } from "@/services/moveSchemas";

// GET /api/games/{id}/events?after=N&limit=M: the public event log, in order, so a screen can catch up.

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withPublicRead(request, async () => {
    try {
      const { id } = await params;
      const query = parseWith(eventsQuerySchema, queryOf(request));
      return Response.json(await getServices().game.listEvents(id, query));
    } catch (error) {
      return errorResponse(error);
    }
  });
}
