"use client";

import { headerText } from "@/components/header/HeaderLink";
import { useSoundPref } from "@/components/useSoundPref";
import { playBlip, writeSoundPref } from "@/lib/sound";
import { cn } from "cn";

/**
 * The header's SOUND: ON / SOUND: OFF switch (DESIGN.md 9.11): a text button with a pressed state (aria-pressed), the
 * same size and contrast as the other header links. Turning it on is a click, so a confirmation blip may play.
 */
export function SoundToggle({ className }: { className?: string }) {
  const pref = useSoundPref();
  const on = pref === "on";
  return (
    <span className="cut-host">
      <button
        type="button"
        aria-pressed={on}
        data-sound-toggle
        data-short={on ? "ON" : "OFF"}
        onClick={() => {
          writeSoundPref(on ? "off" : "on");
          if (!on) playBlip();
        }}
        className={cn(headerText, "whitespace-nowrap", className)}
      >
        Sound: {on ? "On" : "Off"}
      </button>
    </span>
  );
}
