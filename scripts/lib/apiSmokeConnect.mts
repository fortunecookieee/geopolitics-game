import { connectToEmulator } from "./emulatorConnection.mts";
import { requireAuthEmulator, createEmulatorAdminAuth } from "./authEmulator.mts";
import { realProjectId } from "./connect.mts";
import type { ApiSmokeTarget } from "./apiSmoke.mts";

/**
 * Where the API smoke test connects. If BOTH emulators' addresses are set (`firebase emulators:exec` sets them) it uses the
 * emulators only and never reads .env.local credentials. Otherwise it is the real project named in .env.local.
 */
export async function connectApiSmokeTarget(env: Record<string, string | undefined>): Promise<ApiSmokeTarget> {
  if (env.FIRESTORE_EMULATOR_HOST || env.FIREBASE_AUTH_EMULATOR_HOST) {
    const { host: authHost } = await requireAuthEmulator(env);
    const firestore = await connectToEmulator();
    const adminAuth = await createEmulatorAdminAuth();
    return {
      kind: "emulator",
      label: `EMULATORS (project ${firestore.projectId}). These are local test databases, not your real project.`,
      projectId: firestore.projectId,
      apiKey: "demo-api-key-not-a-real-key",
      authBase: `http://${authHost}/identitytoolkit.googleapis.com/v1`,
      admin: { auth: adminAuth.auth, db: firestore.db },
      close: async () => {
        await adminAuth.close();
        await firestore.close();
      },
    };
  }
  const projectId = realProjectId(env);
  const apiKey = env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (!apiKey) throw new Error("NEXT_PUBLIC_FIREBASE_API_KEY is not set. Run this with the npm script, which reads .env.local.");
  const { getAdminAuth, getAdminFirestore } = await import("@/lib/firebase.admin"); // loaded only when it is needed
  const db = getAdminFirestore();
  return {
    kind: "real",
    label: `REAL PROJECT ${projectId}`,
    projectId,
    apiKey,
    authBase: "https://identitytoolkit.googleapis.com/v1",
    admin: { auth: getAdminAuth(), db },
    close: () => db.terminate(),
  };
}
