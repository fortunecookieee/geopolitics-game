"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { HeaderLink } from "@/components/header/HeaderLink";
import { Button, ButtonLink } from "@/components/ui/button";
import { useAuth } from "./AuthProvider";

/**
 * The account strip in the header (DESIGN.md 9.8b): "Log in" (a grey outlined box, so it looks clickable) and "Sign up"
 * (a green box with black text), or the signed-in name and "Log out". 14px, at least 44px tall, 16px apart; on phones it
 * is the header's second row, the two items side by side. It never shows an email address.
 */
const label = "text-sm font-normal";

export function AuthNav({ compactOnPhone = false }: { compactOnPhone?: boolean }) {
  const { state, getService } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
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
      <div aria-busy="true" aria-label="Checking whether you are signed in" className="h-11 w-full animate-pulse bg-surface-2 md:w-48" />
    );
  }

  if (state.status === "signedOut") {
    return (
      <nav aria-label="Account" className={compactOnPhone ? "flex items-center gap-4" : "grid grid-cols-2 gap-4 md:flex md:items-center"}>
        <ButtonLink
          href="/login"
          variant="secondary"
          className={`${label} px-4 text-text`}
          aria-current={pathname === "/login" ? "page" : undefined}
        >
          Log in
        </ButtonLink>
        <ButtonLink href="/signup" className={`${label} px-4 ${compactOnPhone ? "max-md:hidden" : ""}`} aria-current={pathname === "/signup" ? "page" : undefined}>
          Sign up
        </ButtonLink>
      </nav>
    );
  }

  return (
    <nav aria-label="Account" className="flex items-center justify-between gap-4 md:justify-end">
      <span className={`min-w-0 truncate font-mono text-sm uppercase tracking-[0.08em] text-text ${compactOnPhone ? "max-md:sr-only" : ""}`} title={state.user.displayName}>
        Signed in as <strong className="font-medium">{state.user.displayName}</strong>
      </span>
      {/* On the game board a phone keeps one small control; the board has its own "My games" link. */}
      <div className={compactOnPhone ? "max-md:hidden" : undefined}>
        <HeaderLink href="/games" current={pathname === "/games"} className="px-0">
          My games
        </HeaderLink>
      </div>
      <Button type="button" variant="secondary" className={`${label} px-4 text-text`} onClick={logOut} disabled={leaving}>
        {leaving ? "Logging out…" : "Log out"}
      </Button>
    </nav>
  );
}
