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

/** The checked server settings. The private key's "\n" text is turned into real line breaks. */
export function getServerEnv(): ServerEnv {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) throw new Error(envProblemReport(formatProblems(parsed.error)));
  return {
    ...parsed.data,
    FIREBASE_ADMIN_PRIVATE_KEY: parsed.data.FIREBASE_ADMIN_PRIVATE_KEY.replace(/\\n/g, "\n"),
  };
}
