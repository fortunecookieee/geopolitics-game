"use client";

import { useSoundPref } from "@/components/useSoundPref";
import { playBlip, writeSoundPref } from "@/lib/sound";

/** The header's SOUND ON/OFF switch (DESIGN.md 9.11). Turning it on is a click, so a confirmation blip may play. */
export function SoundToggle() {
  const pref = useSoundPref();
  const on = pref === "on";
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "Sound is on. Turn sound off" : "Sound is off. Turn sound on"}
      onClick={() => {
        writeSoundPref(on ? "off" : "on");
        if (!on) playBlip();
      }}
      className="t-micro min-h-11 whitespace-nowrap px-1 font-mono sm:px-2 uppercase tracking-[0.08em] text-muted-foreground outline-none hover:text-text"
    >
      <span className="sm:hidden">SND </span>
      <span className="hidden sm:inline">Sound </span>
      <span className={on ? "text-phosphor" : "text-muted-foreground"}>{on ? "ON" : "OFF"}</span>
    </button>
  );
}
