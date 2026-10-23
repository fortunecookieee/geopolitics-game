import { z } from "zod";

const required = z.string().trim().min(1, "is missing");

const clientSchema = z.object({
  NEXT_PUBLIC_FIREBASE_API_KEY: required,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: required,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: required,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: required,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: required,
  NEXT_PUBLIC_FIREBASE_APP_ID: required,
});

const serverSchema = z.object({
  FIREBASE_ADMIN_PROJECT_ID: required,
  FIREBASE_ADMIN_CLIENT_EMAIL: z.email("is not a valid email"),
  FIREBASE_ADMIN_PRIVATE_KEY: required.refine(
    (key) => key.includes("BEGIN PRIVATE KEY"),
    "does not look like a private key",
  ),
  GEMINI_API_KEY: required,
  GEMINI_MODEL: required,
});

export type ClientEnv = z.infer<typeof clientSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

// Next.js only inlines NEXT_PUBLIC_* values into the browser bundle when they
// are referenced literally, so each one is listed by name here.
function readClientEnv(): Record<keyof ClientEnv, string | undefined> {
  return {
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
}

function formatProblems(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const name = String(issue.path[0]);
    const message = issue.code === "invalid_type" ? "is missing" : issue.message;
    return `${name} ${message}`;
  });
}

/** Lists every missing or malformed variable. An empty list means all is well. */
export function findEnvProblems(source: Record<string, string | undefined> = process.env): string[] {
  const client = clientSchema.safeParse(source === process.env ? readClientEnv() : source);
  const server = serverSchema.safeParse(source);
  return [
    ...(client.success ? [] : formatProblems(client.error)),
    ...(server.success ? [] : formatProblems(server.error)),
  ];
}

export function envProblemReport(problems: string[]): string {
  return [
    "Environment variables are not set up correctly:",
    ...problems.map((p) => `  - ${p}`),
    "Copy .env.example to .env.local and fill in the values (see README).",
  ].join("\n");
}

export function getClientEnv(): ClientEnv {
  const parsed = clientSchema.safeParse(readClientEnv());
  if (!parsed.success) throw new Error(envProblemReport(formatProblems(parsed.error)));
  return parsed.data;
}

/** Server-only secrets. Never call this from code that runs in the browser. */
export function getServerEnv(): ServerEnv {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) throw new Error(envProblemReport(formatProblems(parsed.error)));
  return {
    ...parsed.data,
    FIREBASE_ADMIN_PRIVATE_KEY: parsed.data.FIREBASE_ADMIN_PRIVATE_KEY.replace(/\\n/g, "\n"),
  };
}
