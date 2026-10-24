/** The only project the emulator tests may use. "demo-" projects can never reach a real Firebase project. */
export const EMULATOR_PROJECT_ID = "demo-geopolitics-test";

export type EmulatorCheck = { ok: true; host: string; projectId: string } | { ok: false; problem: string };

/**
 * Decides, from the environment alone, whether it is safe to run the emulator tests.
 * They refuse unless the Firestore emulator's address is set and is on this computer, and the project is a
 * "demo-" project. (`firebase emulators:exec` sets both.)
 */
export function checkEmulatorEnv(env: Record<string, string | undefined>): EmulatorCheck {
  const host = env.FIRESTORE_EMULATOR_HOST;
  if (!host) {
    return {
      ok: false,
      problem:
        "FIRESTORE_EMULATOR_HOST is not set, so the Firestore emulator is not running. " +
        "Run `npm run test:emulator`: it starts the emulator, runs these tests and stops it again. " +
        "These tests never run against anything else.",
    };
  }
  if (!/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host)) {
    return { ok: false, problem: `FIRESTORE_EMULATOR_HOST is "${host}", which is not on this computer. Refusing to run.` };
  }
  const projectId = env.GCLOUD_PROJECT ?? env.GOOGLE_CLOUD_PROJECT ?? EMULATOR_PROJECT_ID;
  if (!projectId.startsWith("demo-")) {
    return { ok: false, problem: `The project is "${projectId}", but emulator tests only run on a "demo-" project. Refusing to run.` };
  }
  return { ok: true, host, projectId };
}

/** Like `checkEmulatorEnv`, but also proves that the Firestore emulator really answers at that address. Throws if not. */
export async function requireEmulator(env: Record<string, string | undefined> = process.env): Promise<{ host: string; projectId: string }> {
  const check = checkEmulatorEnv(env);
  if (!check.ok) throw new Error(check.problem);
  try {
    const response = await fetch(`http://${check.host}/`);
    const body = (await response.text()).trim();
    if (!response.ok || body !== "Ok") throw new Error(`unexpected answer "${body.slice(0, 40)}"`);
  } catch (error) {
    throw new Error(
      `Nothing that looks like the Firestore emulator is answering at ${check.host} (${error instanceof Error ? error.message : String(error)}). ` +
        "Run `npm run test:emulator`.",
    );
  }
  return { host: check.host, projectId: check.projectId };
}
