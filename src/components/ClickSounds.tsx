"use client";

import { useEffect } from "react";
import { playSfx } from "@/lib/sfx";

/**
 * The soft click on the main buttons (task 8.12): one listener on the page for presses on a Button, a ButtonLink or a boxed `>`
 * choice that is not disabled. It draws nothing. Silent unless the SOUND toggle is ON and the browser allows audio (a press is
 * an interaction, so it does); the boot screen's own buttons are left out, since the boot has its own sound.
 */
export function ClickSounds() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target.closest('[data-slot="button"], .terminal-choice') : null;
      if (!target || target.closest(".boot-overlay")) return;
      if ((target as HTMLButtonElement).disabled || target.getAttribute("aria-disabled") === "true") return;
      playSfx("click");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
