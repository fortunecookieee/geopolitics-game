import { generateKeyPairSync } from "node:crypto";
import { cert, deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import type { Firestore } from "firebase-admin/firestore";
import { requireEmulator } from "./emulatorGuard.mts";

// Shared by the seed script and the emulator tests: a connection that can only ever reach the local
// Firestore emulator. requireEmulator() refuses unless the emulator is on this computer and the project is a
// "demo-" project, and the connection uses a throwaway key made on the spot, so it cannot find or use real credentials.

let cachedKey: string | undefined;
function throwawayKey(): string {
  cachedKey ??= generateKeyPairSync("rsa", {
    modulusLength: 2048,
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
    publicKeyEncoding: { type: "spki", format: "pem" },
  }).privateKey;
  return cachedKey;
}

export interface EmulatorConnection {
  db: Firestore;
  host: string;
  projectId: string;
  /** Deletes every document in the emulator. */
  clear(): Promise<void>;
  close(): Promise<void>;
}

export async function connectToEmulator(options: { clear?: boolean } = {}): Promise<EmulatorConnection> {
  const { host, projectId } = await requireEmulator();
  const app = initializeApp(
    { projectId, credential: cert({ projectId, clientEmail: `emulator@${projectId}.iam.gserviceaccount.com`, privateKey: throwawayKey() }) },
    `emulator-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const clear = async () => {
    const response = await fetch(`http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
    if (!response.ok) throw new Error(`Could not clear the emulator (${response.status})`);
  };
  if (options.clear) await clear();
  return { db: getFirestore(app), host, projectId, clear, close: () => deleteApp(app) };
}
