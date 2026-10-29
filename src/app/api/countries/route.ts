import { getServices } from "../_lib/compose";
import { withPublicRead } from "../_lib/guard";
import { errorResponse } from "../_lib/respond";

// GET /api/countries: the countries a player can pick from (name, continent, population, starting soldiers).
// Public, read-only and the same for everyone, so no sign-in is needed. It holds no game and no user data.

export async function GET(request: Request) {
  return withPublicRead(request, async () => {
    try {
      return Response.json({ countries: await getServices().game.listCountries() });
    } catch (error) {
      return errorResponse(error);
    }
  });
}
