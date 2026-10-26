import { deleteApp as deleteAdminApp, initializeApp as initializeAdminApp } from "firebase-admin/app";
import { getAuth as getAdminAuth, type Auth as AdminAuth } from "firebase-admin/auth";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";

// A connection that can only ever reach the local Firebase Authentication emulator. For tests and nothing else.
//
// It refuses unless the emulator is on this computer and the project is a "demo-" project, and it uses
// made-up app settings. It never reads NEXT_PUBLIC_* values, .env.local or any real key, so it cannot touch
// your real Auth users (`firebase emulators:exec` sets the two environment variables it needs).

export const AUTH_EMULATOR_PROJECT_ID = "demo-geopolitics-test";
const LOCAL_ADDRESS = /^(127\.0\.0\.1|localhost|\[::1\]):\d+$/;

export type AuthEmulatorCheck = { ok: true; host: string; projectId: string } | { ok: false; problem: string };

export function checkAuthEmulatorEnv(env: Record<string, string | undefined>): AuthEmulatorCheck {
  const host = env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host) {
    return {
      ok: false,
      problem:
        "FIREBASE_AUTH_EMULATOR_HOST is not set, so the Auth emulator is not running. " +
        "Run `npm run test:emulator`: it starts the emulators, runs these tests and stops them again. " +
        "These tests never run against anything else.",
    };
  }
  if (!LOCAL_ADDRESS.test(host)) {
    return { ok: false, problem: `FIREBASE_AUTH_EMULATOR_HOST is "${host}", which is not on this computer. Refusing to run.` };
  }
  const projectId = env.GCLOUD_PROJECT ?? env.GOOGLE_CLOUD_PROJECT ?? AUTH_EMULATOR_PROJECT_ID;
  if (!projectId.startsWith("demo-")) {
    return { ok: false, problem: `The project is "${projectId}", but Auth emulator tests only run on a "demo-" project. Refusing to run.` };
  }
  return { ok: true, host, projectId };
}

/** Like `checkAuthEmulatorEnv`, but also proves the Auth emulator really answers at that address. Throws if not. */
export async function requireAuthEmulator(env: Record<string, string | undefined> = process.env): Promise<{ host: string; projectId: string }> {
  const check = checkAuthEmulatorEnv(env);
  if (!check.ok) throw new Error(check.problem);
  try {
    const response = await fetch(`http://${check.host}/`, { signal: AbortSignal.timeout(10_000) });
    const body = (await response.json()) as { authEmulator?: { ready?: boolean } };
    if (!response.ok || body.authEmulator?.ready !== true) throw new Error("it did not say it is ready");
  } catch (error) {
    throw new Error(
      `Nothing that looks like the Auth emulator is answering at ${check.host} (${error instanceof Error ? error.message : String(error)}). Run \`npm run test:emulator\`.`,
    );
  }
  return { host: check.host, projectId: check.projectId };
}

export interface EmulatorAuth {
  auth: Auth;
  host: string;
  projectId: string;
  /** Deletes every account in the emulator. */
  clearAccounts(): Promise<void>;
  close(): Promise<void>;
}

export async function createEmulatorAuth(): Promise<EmulatorAuth> {
  const { host, projectId } = await requireAuthEmulator();
  const app = initializeApp(
    { apiKey: "demo-api-key-not-a-real-key", authDomain: `${projectId}.firebaseapp.com`, projectId },
    `auth-emulator-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${host}`, { disableWarnings: true });
  return {
    auth,
    host,
    projectId,
    async clearAccounts() {
      const response = await fetch(`http://${host}/emulator/v1/projects/${projectId}/accounts`, { method: "DELETE" });
      if (!response.ok) throw new Error(`Could not clear the Auth emulator (${response.status})`);
    },
    close: () => deleteApp(app),
  };
}

export interface EmulatorAdminAuth {
  auth: AdminAuth;
  projectId: string;
  close(): Promise<void>;
}

/**
 * The server's side (the Admin SDK), pointed at the local Auth emulator only. Same guards as above, and it uses no
 * service-account key: with FIREBASE_AUTH_EMULATOR_HOST set the Admin SDK talks to the emulator and needs none.
 */
export async function createEmulatorAdminAuth(): Promise<EmulatorAdminAuth> {
  const { projectId } = await requireAuthEmulator();
  const app = initializeAdminApp({ projectId }, `admin-emulator-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  return { auth: getAdminAuth(app), projectId, close: () => deleteAdminApp(app) };
}
