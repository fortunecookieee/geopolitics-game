"use client";

import { useSyncExternalStore } from "react";
import { readSoundPref, subscribeSoundPref, type SoundPref } from "@/lib/sound";

/** The saved sound choice ("off" on the server and before the visitor chooses). */
export function useSoundPref(): SoundPref {
  return useSyncExternalStore(subscribeSoundPref, readSoundPref, () => "off");
}
