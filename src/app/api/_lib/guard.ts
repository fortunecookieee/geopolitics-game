import "server-only";
import { getAdminAuth } from "@/lib/firebase.admin";
import { AdminTokenVerifier } from "@/lib/tokenVerifier.admin";
import { AuthGuard, AuthError, type AuthenticatedUser } from "@/services/AuthGuard";
import type { AccessError } from "@/services/assertCanPlay";

// How the route handlers use the guard. A handler for any call that changes a game does:
//
//   export async function POST(request: Request) {
//     return withUser(request, async (user) => {
//       const record = await games.find(id);
//       try { assertCanPlay(user, record); } catch (e) { return accessFailureResponse(e as AccessError); }
//       ...play the move...; return Response.json(result);
//     });
//   }
//
// `withUser` runs the guard first and answers 401 or 503 itself; the handler only runs for a proven user.
// `assertCanPlay` then decides 404 / 403 / 409. A test (tests/architecture.test.ts) fails if a route that changes a game skips either.

let realGuard: AuthGuard | undefined;
function defaultGuard(): AuthGuard {
  return (realGuard ??= new AuthGuard(new AdminTokenVerifier(getAdminAuth())));
}

export function authFailureResponse(error: AuthError): Response {
  return Response.json(
    { error: error.status === 401 ? "unauthorized" : "unavailable", message: error.message },
    { status: error.status, headers: error.status === 401 ? { "WWW-Authenticate": "Bearer" } : {} },
  );
}

const ACCESS_NAMES = { 403: "forbidden", 404: "not_found", 409: "conflict" } as const;

export function accessFailureResponse(error: AccessError): Response {
  return Response.json({ error: ACCESS_NAMES[error.status], message: error.message }, { status: error.status });
}

export async function withUser(
  request: Request,
  handler: (user: AuthenticatedUser) => Promise<Response>,
  guard: () => AuthGuard = defaultGuard,
): Promise<Response> {
  let user: AuthenticatedUser;
  try {
    user = await guard().authenticate(request.headers.get("authorization"));
  } catch (error) {
    // Setting up the real guard can fail too (missing server settings): same generic answer, nothing else said.
    return authFailureResponse(error instanceof AuthError ? error : new AuthError(503));
  }
  return handler(user);
}
