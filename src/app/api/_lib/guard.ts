import "server-only";
import { getAdminAuth } from "@/lib/firebase.admin";
import { AdminTokenVerifier } from "@/lib/tokenVerifier.admin";
import { AuthGuard, AuthError, type AuthenticatedUser } from "@/services/AuthGuard";

// How the route handlers use the guard. A handler for any call that changes a game does:
//
//   export async function POST(request: Request) {
//     return withUser(request, async (user) => { ...use user.uid ...; return Response.json(result); });
//   }
//
// `withUser` runs the guard first and answers 401 or 503 itself; the handler only runs for a proven user.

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
