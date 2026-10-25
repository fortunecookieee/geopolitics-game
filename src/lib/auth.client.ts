import {
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from "firebase/auth";
import { AuthFlowError } from "./authErrors";
import { FALLBACK_DISPLAY_NAME, logInSchema, signUpInputSchema, type LogInInput, type SignUpInput } from "./authSchemas";
import { getClientAuth } from "./firebase.client";

// The browser's sign-up, log-in and log-out. This is the ONLY place the app imports Firebase Authentication,
// so components never touch it. It works with an `Auth` object handed to it, so tests can use a local emulator.

/** What the rest of the app may know about the signed-in person: never the email. */
export interface AuthUser {
  uid: string;
  displayName: string;
}

/** The pieces of Firebase Authentication used here, so a test can swap one out. */
export interface AuthSdk {
  createUserWithEmailAndPassword: typeof createUserWithEmailAndPassword;
  signInWithEmailAndPassword: typeof signInWithEmailAndPassword;
  updateProfile: typeof updateProfile;
  signOut: typeof signOut;
  onIdTokenChanged: typeof onIdTokenChanged;
}

const realSdk: AuthSdk = { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, signOut, onIdTokenChanged };

function toAuthUser(user: User): AuthUser {
  return { uid: user.uid, displayName: user.displayName?.trim() || FALLBACK_DISPLAY_NAME };
}

export class AuthService {
  private listeners: ((user: AuthUser | null) => void)[] = [];
  private signUpsInFlight = 0;

  constructor(
    private readonly auth: Auth,
    private readonly sdk: AuthSdk = realSdk,
  ) {}

  /** Creates the account, saves the display name in the Firebase profile, and refreshes the token so it carries the name. */
  async signUp(input: SignUpInput): Promise<AuthUser> {
    const parsed = signUpInputSchema.safeParse(input);
    if (!parsed.success) throw new AuthFlowError("invalid-input", parsed.error.issues[0]?.message ?? "Check the details you entered.");
    const { email, password, displayName } = parsed.data;

    // While we are part-way through (the account exists, but its name is not saved yet) nobody is told "signed in as Player".
    this.signUpsInFlight += 1;
    try {
      const credential = await this.sdk.createUserWithEmailAndPassword(this.auth, email, password);
      try {
        await this.sdk.updateProfile(credential.user, { displayName }); // the display name, and never the email
        await credential.user.getIdToken(true);
      } catch {
        throw new AuthFlowError("profile", "Your account was created, but we couldn't save your display name. Please try again in a moment.");
      }
      return toAuthUser(credential.user);
    } finally {
      this.signUpsInFlight -= 1;
      // Say who is signed in now (or that nobody is, if the account could not be made), once, with the finished profile.
      const current = this.auth.currentUser;
      for (const listener of [...this.listeners]) listener(current ? toAuthUser(current) : null);
    }
  }

  async logIn(input: LogInInput): Promise<AuthUser> {
    const parsed = logInSchema.safeParse(input);
    if (!parsed.success) throw new AuthFlowError("invalid-input", parsed.error.issues[0]?.message ?? "Check the details you entered.");
    const credential = await this.sdk.signInWithEmailAndPassword(this.auth, parsed.data.email, parsed.data.password);
    return toAuthUser(credential.user);
  }

  async logOut(): Promise<void> {
    await this.sdk.signOut(this.auth);
  }

  /**
   * Calls `listener` now and whenever the person signs in, signs out, or their token is refreshed (which is when a
   * freshly saved display name shows up). Returns a function that stops listening.
   */
  onUserChange(listener: (user: AuthUser | null) => void): () => void {
    this.listeners = [...this.listeners, listener];
    const stop = this.sdk.onIdTokenChanged(this.auth, (user) => {
      if (this.signUpsInFlight > 0) return;
      listener(user ? toAuthUser(user) : null);
    });
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
      stop();
    };
  }

  /** A short-lived token that proves who the person is, to send to our server (verified there in task 4.2). */
  async getIdToken(): Promise<string | null> {
    return (await this.auth.currentUser?.getIdToken()) ?? null;
  }
}

let shared: AuthService | undefined;

/** The service for the real project, made the first time it is needed (never on the server, never at import). */
export function defaultAuthService(): AuthService {
  try {
    return (shared ??= new AuthService(getClientAuth()));
  } catch (error) {
    throw new AuthFlowError("not-configured", `Signing in isn't set up on this site yet. (${error instanceof Error ? error.message.split("\n")[0] : "unknown"})`);
  }
}
