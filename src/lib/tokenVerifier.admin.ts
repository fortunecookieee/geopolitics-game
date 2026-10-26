import { TokenRejectedError, type TokenVerifier, type VerifiedToken } from "./tokenVerifier";

// The real token check, using the Firebase Admin SDK's Auth object. It is handed that object (see
// `app/api/_lib/guard.ts`), so this file imports no Firebase package and connects to nothing by itself.

export interface AdminAuthLike {
  verifyIdToken(idToken: string, checkRevoked?: boolean): Promise<{ uid: string; name?: unknown }>;
}

/** Error codes the Admin SDK uses when the token (or its account) is the problem, as opposed to a network or setup problem. */
const TOKEN_PROBLEMS = new Set([
  "auth/argument-error",
  "auth/invalid-id-token",
  "auth/id-token-expired",
  "auth/id-token-revoked",
  "auth/user-disabled",
  "auth/user-not-found",
  "auth/invalid-user-token",
  "auth/user-token-expired",
]);

export class AdminTokenVerifier implements TokenVerifier {
  constructor(private readonly auth: AdminAuthLike) {}

  async verify(idToken: string, options: { checkRevoked: boolean }): Promise<VerifiedToken> {
    try {
      const decoded = await this.auth.verifyIdToken(idToken, options.checkRevoked);
      return { uid: decoded.uid, name: decoded.name };
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
      if (TOKEN_PROBLEMS.has(code)) throw new TokenRejectedError();
      // Not about the token (network, setup). Say nothing about it here: the SDK's message could quote the token.
      throw new Error("The token could not be checked.");
    }
  }
}
