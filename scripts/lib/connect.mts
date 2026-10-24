import { readFileSync } from "node:fs";
import { connectToEmulator } from "./emulatorConnection.mts";
import type { ScriptTarget } from "./targets.mts";

/**
 * Checks that the project in .env.local is the project this folder is set up for, and returns its id.
 * Project IDs are public, so they may be shown; nothing else from .env.local is ever read out.
 */
export function realProjectId(env: Record<string, string | undefined>, firebasercPath: URL = new URL("../../.firebaserc", import.meta.url)): string {
  const id = env.FIREBASE_ADMIN_PROJECT_ID?.trim();
  if (!id) throw new Error("FIREBASE_ADMIN_PROJECT_ID is not set. Run this with the npm script, which reads .env.local.");
  if (id.startsWith("demo-")) throw new Error(`"${id}" is a demo project, not a real one.`);
  const publicId = env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (publicId !== id) throw new Error(`The two project IDs in .env.local disagree ("${id}" and "${publicId ?? "(missing)"}"). Refusing to continue.`);
  const defaultProject = (JSON.parse(readFileSync(firebasercPath, "utf8")) as { projects?: { default?: string } }).projects?.default;
  if (defaultProject !== id) throw new Error(`.env.local says "${id}" but .firebaserc says "${defaultProject ?? "(none)"}". Refusing to continue.`);
  return id;
}

/**
 * Picks where to connect. If the Firestore emulator's address is set (`firebase emulators:exec` sets it), it
 * connects to the emulator ONLY, never reads .env.local credentials. Otherwise it is the real project.
 */
export async function connectToTarget(env: Record<string, string | undefined>): Promise<ScriptTarget> {
  if (env.FIRESTORE_EMULATOR_HOST) {
    const emulator = await connectToEmulator();
    return {
      kind: "emulator",
      label: `EMULATOR (${emulator.host}, project ${emulator.projectId}). This is a local test database, not your real project.`,
      projectId: emulator.projectId,
      db: emulator.db,
      close: emulator.close,
      publicApi: { baseUrl: `http://${emulator.host}/v1/projects/${emulator.projectId}/databases/(default)/documents` },
    };
  }
  const projectId = realProjectId(env);
  const { getAdminFirestore } = await import("@/lib/firebase.admin"); // loaded only when it is needed
  const db = getAdminFirestore();
  return {
    kind: "real",
    label: `REAL PROJECT ${projectId}`,
    projectId,
    db,
    close: () => db.terminate(),
    publicApi: {
      baseUrl: `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`,
      apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || undefined,
    },
  };
}
