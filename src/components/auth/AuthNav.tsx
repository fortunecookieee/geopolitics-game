"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "./AuthProvider";

/** The little "Log in / Sign up" or "name, Log out" strip at the top of every page. It never shows an email address. */
export function AuthNav() {
  const { state, getService } = useAuth();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  async function logOut() {
    setLeaving(true);
    try {
      await getService().logOut();
      router.push("/");
    } finally {
      setLeaving(false);
    }
  }

  if (state.status === "loading") {
    return (
      <div aria-busy="true" aria-label="Checking whether you are signed in" className="h-8 w-40 animate-pulse rounded-lg bg-muted" />
    );
  }

  if (state.status === "signedOut") {
    return (
      <nav aria-label="Account" className="flex items-center gap-2">
        <Link href="/login" className="rounded-lg px-2.5 py-1 text-sm font-medium hover:bg-muted">
          Log in
        </Link>
        <Link href="/signup" className="rounded-lg bg-primary px-2.5 py-1 text-sm font-medium text-primary-foreground hover:bg-primary/80">
          Sign up
        </Link>
      </nav>
    );
  }

  return (
    <nav aria-label="Account" className="flex items-center gap-3">
      <span className="max-w-[10rem] truncate text-sm" title={state.user.displayName}>
        Signed in as <strong>{state.user.displayName}</strong>
      </span>
      <Button type="button" variant="outline" size="sm" onClick={logOut} disabled={leaving}>
        {leaving ? "Logging out…" : "Log out"}
      </Button>
    </nav>
  );
}
