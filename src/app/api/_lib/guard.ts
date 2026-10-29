import "server-only";
import { getGuard, getLimiter } from "./compose";
import type { RateLimiter } from "@/services/RateLimiter";
import { RATE_CREATE, RATE_MOVE, RATE_READ_IP, RATE_READ_USER, type RateRule } from "@/services/limits";
import { AuthError, type AuthGuard, type AuthenticatedUser } from "@/services/AuthGuard";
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

const defaultGuard = (): AuthGuard => getGuard();
const defaultLimiter = (): RateLimiter => getLimiter();

/** The 429 answer: a plain sentence and a Retry-After header (whole seconds). */
export function rateLimitedResponse(retryAfterSeconds: number): Response {
  const seconds = Math.max(1, retryAfterSeconds);
  return Response.json(
    { error: "rate_limited", message: `You are doing that too fast. Please wait ${seconds} second${seconds === 1 ? "" : "s"} and try again.`, retryAfter: seconds },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}

/** Which limit a signed-in request falls under: starting a game, any other change, or reading the user's own list. */
function ruleFor(request: Request): RateRule {
  if (request.method === "GET" || request.method === "HEAD") return RATE_READ_USER;
  return request.method === "POST" && new URL(request.url).pathname.replace(/\/+$/, "") === "/api/games" ? RATE_CREATE : RATE_MOVE;
}

/** The caller's address as the host (Vercel) reports it; "unknown" shares one counter, which is the safe side. */
export function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

/** Returns the 429 answer if this subject is over the rule, else null. Never throws: a broken limiter lets the request through. */
async function refusal(limiter: () => RateLimiter, rule: RateRule, subject: string): Promise<Response | null> {
  try {
    const verdict = await limiter().check(rule, subject);
    return verdict.allowed ? null : rateLimitedResponse(verdict.retryAfterSeconds);
  } catch {
    return null; // fail open (also when the limiter could not even be built)
  }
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
  limiter: () => RateLimiter = defaultLimiter,
): Promise<Response> {
  let user: AuthenticatedUser;
  try {
    user = await guard().authenticate(request.headers.get("authorization"));
  } catch (error) {
    // Setting up the real guard can fail too (missing server settings): same generic answer, nothing else said.
    return authFailureResponse(error instanceof AuthError ? error : new AuthError(503));
  }
  const limited = await refusal(limiter, ruleFor(request), user.uid);
  return limited ?? handler(user);
}

/** For the public reads (no sign-in): a looser limit per IP address, then the handler. */
export async function withPublicRead(request: Request, handler: () => Promise<Response>, limiter: () => RateLimiter = defaultLimiter): Promise<Response> {
  const limited = await refusal(limiter, RATE_READ_IP, clientAddress(request));
  return limited ?? handler();
}
