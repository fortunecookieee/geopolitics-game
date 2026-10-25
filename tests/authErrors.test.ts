import { describe, expect, it } from "vitest";
import { AuthFlowError, GENERIC_AUTH_MESSAGE, WRONG_LOGIN_MESSAGE, friendlyAuthMessage } from "@/lib/authErrors";

const firebaseError = (code: string) => Object.assign(new Error(`Firebase: Error (${code}).`), { code, name: "FirebaseError" });

describe("friendlyAuthMessage", () => {
  it.each([
    ["auth/email-already-in-use", "An account with this email already exists. Try logging in instead."],
    ["auth/invalid-email", "Enter a valid email address, like name@example.com."],
    ["auth/weak-password", "That password is too easy to guess. Use at least 8 characters."],
    ["auth/too-many-requests", "Too many attempts. Please wait a few minutes and try again."],
    ["auth/network-request-failed", "We couldn't reach the server. Check your internet connection and try again."],
    ["auth/user-disabled", "This account has been disabled."],
    ["auth/operation-not-allowed", "Signing in with an email and password isn't available on this site right now."],
  ])("%s -> a plain sentence", (code, expected) => {
    expect(friendlyAuthMessage(firebaseError(code))).toBe(expected);
  });

  it("gives wrong password, unknown email and the newer 'invalid credential' the SAME message, so accounts cannot be probed", () => {
    for (const code of ["auth/wrong-password", "auth/user-not-found", "auth/invalid-credential", "auth/invalid-login-credentials"]) {
      expect(friendlyAuthMessage(firebaseError(code)), code).toBe(WRONG_LOGIN_MESSAGE);
    }
    expect(WRONG_LOGIN_MESSAGE).toBe("Email or password is incorrect.");
  });

  it("shows our own flow errors as they are written", () => {
    expect(friendlyAuthMessage(new AuthFlowError("profile", "Your account was created, but we couldn't save your display name."))).toBe(
      "Your account was created, but we couldn't save your display name.",
    );
  });

  it("never shows a raw Firebase code or message for something unknown", () => {
    for (const odd of [firebaseError("auth/some-new-code"), new Error("boom: secret details"), "a string", null, undefined, 42, {}]) {
      const message = friendlyAuthMessage(odd);
      expect(message).toBe(GENERIC_AUTH_MESSAGE);
      expect(message).not.toMatch(/auth\/|boom|secret|Firebase/);
    }
  });

  it("no message on the list contains a raw code or the word Firebase", () => {
    for (const code of ["auth/email-already-in-use", "auth/invalid-email", "auth/weak-password", "auth/invalid-credential", "auth/too-many-requests", "auth/network-request-failed", "auth/user-disabled", "auth/operation-not-allowed", "auth/internal-error"]) {
      expect(friendlyAuthMessage(firebaseError(code)), code).not.toMatch(/auth\/|Firebase/i);
    }
  });
});
