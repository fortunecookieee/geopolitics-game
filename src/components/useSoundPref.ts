"use client";

import { useSyncExternalStore } from "react";
import { readSoundPref, subscribeSoundPref, type SoundPref } from "@/lib/sound";

/** The saved sound choice ("on", meaning "if the browser allows", until the visitor turns it off). */
export function useSoundPref(): SoundPref {
  return useSyncExternalStore(subscribeSoundPref, readSoundPref, () => "on");
}
