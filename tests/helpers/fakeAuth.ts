import { vi } from "vitest";
import type { AuthService, AuthUser } from "@/lib/auth.client";

/** A stand-in for the real auth service, for screen tests: every method is a spy, and tests can announce who is signed in. */
export function fakeAuthService() {
  const listeners = new Set<(user: AuthUser | null) => void>();
  const service = {
    signUp: vi.fn(),
    logIn: vi.fn(),
    logOut: vi.fn().mockResolvedValue(undefined),
    getIdToken: vi.fn().mockResolvedValue(null),
    onUserChange: vi.fn((listener: (user: AuthUser | null) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    }),
  };
  return {
    service: service as unknown as AuthService,
    spies: service,
    /** Tell every listener who is signed in now (null = nobody). */
    announce: (user: AuthUser | null) => listeners.forEach((l) => l(user)),
  };
}

/** A promise the test settles by hand, to look at the screen while something is "in flight". */
export function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
