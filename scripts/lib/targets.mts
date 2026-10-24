import type { Firestore } from "firebase-admin/firestore";

// Shared by the seed script and the smoke test: how a script talks to the person, where it connects, and
// the typed confirmation that stands between a script and a real project.

export interface ScriptIo {
  log(line?: string): void;
  /** Asks the person a question and returns what they typed. */
  ask(question: string): Promise<string>;
  /** False when there is no person at a keyboard (a pipe, a script, a test). */
  interactive: boolean;
}

export interface ScriptTarget {
  kind: "emulator" | "real";
  /** The first line shown to the person, e.g. "REAL PROJECT frtdan017-geopolitics-game". */
  label: string;
  projectId: string;
  db: Firestore;
  close(): Promise<void>;
  /**
   * Where a stranger's (signed-out) request would go, for scripts that check the deployed rules from outside.
   * `apiKey` is the PUBLIC web key from the app's settings. It is never printed.
   */
  publicApi?: { baseUrl: string; apiKey?: string };
}

/** Makes the person type the project ID. Anything else cancels. Refuses when nobody is at the keyboard. */
export async function confirmProjectId(io: ScriptIo, target: ScriptTarget, what: string): Promise<boolean> {
  io.log("");
  if (!io.interactive) {
    io.log(`This would ${what} in the REAL project ${target.projectId}, and needs you to type a confirmation, so it must be run in an interactive terminal. Nothing was changed.`);
    return false;
  }
  io.log(`You are about to ${what} in the REAL project ${target.projectId}.`);
  const typed = (await io.ask(`Type the project ID (${target.projectId}) to confirm, or just press Enter to cancel: `)).trim();
  if (typed !== target.projectId) {
    io.log("Cancelled. Nothing was changed.");
    return false;
  }
  return true;
}
