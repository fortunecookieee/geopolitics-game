import { sanitizeDisplayName } from "@/lib/authSchemas";
import { TokenRejectedError, type TokenVerifier } from "@/lib/tokenVerifier";

// The server's front door. Every call that changes a game goes through `authenticate` first.
//
// - Accepts only `Authorization: Bearer <token>` (capital B, one space, a token shaped like a JWT). Nothing else counts.
// - The uid comes from the verified token and nowhere else: a uid or name sent by the browser is never read.
// - Always asks the auth system whether the account is still valid (revoked, disabled or deleted users are refused).
// - Hands back only the uid and the sanitised display name. The token is not kept, returned, logged or put in an error.
// - Every failure carries a fixed, generic message. 401 = who you are is not proven; 503 = we could not check.
//   ("Signed in but not allowed" is 403 and is decided later, by the ownership rule.)

export type AuthFailure = 401 | 503;

export class AuthError extends Error {
  constructor(readonly status: AuthFailure) {
    super(status === 401 ? "Sign in to continue." : "We couldn't check your sign-in right now. Please try again.");
    this.name = "AuthError";
  }
}

export interface AuthenticatedUser {
  readonly uid: string;
  readonly displayName: string;
}

const MAX_HEADER_LENGTH = 8192;
// Exactly "Bearer", one space, then three dot-separated URL-safe parts (the last may be empty: emulator tokens are unsigned).
const BEARER = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)$/;

export class AuthGuard {
  constructor(private readonly verifier: TokenVerifier) {}

  /** @param authorizationHeader the raw value of the request's Authorization header (null/undefined if absent) */
  async authenticate(authorizationHeader: string | null | undefined): Promise<AuthenticatedUser> {
    if (typeof authorizationHeader !== "string" || authorizationHeader.length > MAX_HEADER_LENGTH) throw new AuthError(401);
    const match = BEARER.exec(authorizationHeader);
    if (!match) throw new AuthError(401);

    let verified;
    try {
      verified = await this.verifier.verify(match[1], { checkRevoked: true });
    } catch (error) {
      throw new AuthError(error instanceof TokenRejectedError ? 401 : 503); // never pass the original error on
    }
    if (typeof verified.uid !== "string" || verified.uid.length === 0) throw new AuthError(401);
    return Object.freeze({ uid: verified.uid, displayName: sanitizeDisplayName(verified.name) });
  }
}
