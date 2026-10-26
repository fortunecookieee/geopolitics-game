import { z } from "zod";
import { envProblemReport, formatProblems, required } from "./env.shared.ts";

// Server-only secrets. Never import this from code that runs in the browser.
// (It deliberately does not use the `server-only` package, so startup checks and Node scripts can load it.
// The guard that protects the secrets in practice is `firebase.admin.ts`.)

export const serverSchema = z.object({
  FIREBASE_ADMIN_PROJECT_ID: required,
  FIREBASE_ADMIN_CLIENT_EMAIL: z.email("is not a valid email"),
  FIREBASE_ADMIN_PRIVATE_KEY: required.refine(
    (key) => key.includes("BEGIN PRIVATE KEY"),
    "does not look like a private key",
  ),
  GEMINI_API_KEY: required,
  GEMINI_MODEL: required,
});

export type ServerEnv = z.infer<typeof serverSchema>;

/**
 * Tidies a private key as it arrives from an environment-variable box:
 *  - surrounding double quotes are removed (people paste the key with the quotes it has in `.env.local`, and some
 *    hosts keep them as part of the value),
 *  - the two characters `\` `n` become real line breaks (the way the key is written in the downloaded JSON file).
 * A key that is already tidy comes back the same (ending in one line break).
 */
export function cleanPrivateKey(raw: string): string {
  let key = raw.trim();
  if (key.startsWith('"')) key = key.slice(1);
  if (key.endsWith('"')) key = key.slice(0, -1);
  return key.replace(/\\n/g, "\n").trim() + "\n"; // a PEM key ends with exactly one line break
}

/** The checked server settings. The private key is tidied with `cleanPrivateKey`. */
export function getServerEnv(): ServerEnv {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) throw new Error(envProblemReport(formatProblems(parsed.error)));
  return {
    ...parsed.data,
    FIREBASE_ADMIN_PRIVATE_KEY: cleanPrivateKey(parsed.data.FIREBASE_ADMIN_PRIVATE_KEY),
  };
}
