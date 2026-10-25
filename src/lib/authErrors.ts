// Turns what Firebase Authentication reports into a sentence a player can read. Raw error codes never reach the screen.

/** A problem the sign-up or log-in code raised itself (as opposed to one Firebase reported). Its message is safe to show. */
export class AuthFlowError extends Error {
  constructor(
    readonly kind: "invalid-input" | "profile" | "not-configured",
    message: string,
  ) {
    super(message);
    this.name = "AuthFlowError";
  }
}

export const WRONG_LOGIN_MESSAGE = "Email or password is incorrect.";
export const TOO_SLOW_MESSAGE = "This is taking too long. Check your connection and try again.";
export const GENERIC_AUTH_MESSAGE = "Something went wrong. Please try again.";

const MESSAGES: Record<string, string> = {
  "auth/email-already-in-use": "An account with this email already exists. Try logging in instead.",
  "auth/invalid-email": "Enter a valid email address, like name@example.com.",
  "auth/weak-password": "That password is too easy to guess. Use at least 8 characters.",
  // Wrong password and unknown email deliberately give the SAME message, so the screen never reveals which emails have accounts.
  "auth/invalid-credential": WRONG_LOGIN_MESSAGE,
  "auth/wrong-password": WRONG_LOGIN_MESSAGE,
  "auth/user-not-found": WRONG_LOGIN_MESSAGE,
  "auth/invalid-login-credentials": WRONG_LOGIN_MESSAGE,
  "auth/too-many-requests": "Too many attempts. Please wait a few minutes and try again.",
  "auth/network-request-failed": "We couldn't reach the server. Check your internet connection and try again.",
  "auth/user-disabled": "This account has been disabled.",
  "auth/operation-not-allowed": "Signing in with an email and password isn't available on this site right now.",
  "auth/internal-error": GENERIC_AUTH_MESSAGE,
};

export function friendlyAuthMessage(error: unknown): string {
  if (error instanceof AuthFlowError) return error.message;
  const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "";
  return MESSAGES[code] ?? GENERIC_AUTH_MESSAGE;
}
