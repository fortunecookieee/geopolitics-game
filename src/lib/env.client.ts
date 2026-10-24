import { z } from "zod";
import { envProblemReport, formatProblems, required } from "./env.shared.ts";

// Only the public NEXT_PUBLIC_* settings live here. This file is safe to use in browser code
// and must never mention a secret.

export const clientSchema = z.object({
  NEXT_PUBLIC_FIREBASE_API_KEY: required,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: required,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: required,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: required,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: required,
  NEXT_PUBLIC_FIREBASE_APP_ID: required,
});

export type ClientEnv = z.infer<typeof clientSchema>;

// Next.js only inlines NEXT_PUBLIC_* values into the browser bundle when they
// are referenced literally, so each one is listed by name here.
export function readClientEnv(): Record<keyof ClientEnv, string | undefined> {
  return {
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
}

export function getClientEnv(): ClientEnv {
  const parsed = clientSchema.safeParse(readClientEnv());
  if (!parsed.success) throw new Error(envProblemReport(formatProblems(parsed.error)));
  return parsed.data;
}
