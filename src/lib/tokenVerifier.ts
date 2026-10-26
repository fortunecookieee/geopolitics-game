// What the server's AuthGuard needs from "something that can check a login token". It names no database or Firebase
// package, so the guard can be tested with a fake. The real one is `tokenVerifier.admin.ts`.

/** The only things the guard reads out of a verified token. Everything else in the token is thrown away. */
export interface VerifiedToken {
  uid: string;
  name?: unknown;
}

export interface TokenVerifier {
  /**
   * Checks the signature and expiry, and (when `checkRevoked` is true) asks the auth system whether the account still
   * exists, is enabled, and has not had its sign-ins revoked.
   * Throws `TokenRejectedError` when the token itself is no good, and any other error when the check could not be made.
   */
  verify(idToken: string, options: { checkRevoked: boolean }): Promise<VerifiedToken>;
}

/** The token is missing, malformed, expired, forged, revoked, or belongs to a deleted or disabled account. */
export class TokenRejectedError extends Error {
  constructor() {
    super("The token was rejected."); // fixed text: never the token, never the reason
    this.name = "TokenRejectedError";
  }
}
