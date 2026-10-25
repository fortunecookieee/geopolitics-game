"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AuthService, defaultAuthService, type AuthUser } from "@/lib/auth.client";

// Keeps track of who is signed in, for every page. It starts as "loading" (so nothing flickers between
// "logged out" and "logged in"), and it only talks to Firebase in the browser, never while the page is built.

type AuthState =
  | { status: "loading"; user: null }
  | { status: "signedOut"; user: null }
  | { status: "signedIn"; user: AuthUser };

interface AuthContextValue {
  state: AuthState;
  /** The service the forms use. Throws an `AuthFlowError` if sign-in is not set up on this site. */
  getService: () => AuthService;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children, service }: { children: ReactNode; service?: AuthService }) {
  const [state, setState] = useState<AuthState>({ status: "loading", user: null });
  const cached = useRef<AuthService | null>(null);

  const getService = useCallback((): AuthService => (cached.current ??= service ?? defaultAuthService()), [service]);

  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    try {
      stop = getService().onUserChange((user) => {
        if (active) setState(user ? { status: "signedIn", user } : { status: "signedOut", user: null });
      });
    } catch {
      // Sign-in is not set up on this site: carry on as "signed out"; the forms explain it when someone tries.
      queueMicrotask(() => active && setState({ status: "signedOut", user: null }));
    }
    return () => {
      active = false;
      stop?.();
    };
  }, [getService]);

  const value = useMemo(() => ({ state, getService }), [state, getService]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

/**
 * For pages only a signed-in person may use: once we know nobody is signed in, send them to the log-in page and
 * bring them back afterwards. Returns the signed-in user, or null while we are still finding out.
 */
export function useRequireUser(here: string): AuthUser | null {
  const { state } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (state.status === "signedOut") router.replace(`/login?next=${encodeURIComponent(here)}`);
  }, [state.status, router, here]);
  return state.status === "signedIn" ? state.user : null;
}
