import { z } from "zod";

// The three env files (env.shared, env.client, env.server) import each other with ".ts" so that plain
// Node scripts such as `npm run check-env` can load them too.

export const required = z.string().trim().min(1, "is missing");

export function formatProblems(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const name = String(issue.path[0]);
    const message = issue.code === "invalid_type" ? "is missing" : issue.message;
    return `${name} ${message}`;
  });
}

export function envProblemReport(problems: string[]): string {
  return [
    "Environment variables are not set up correctly:",
    ...problems.map((p) => `  - ${p}`),
    "Copy .env.example to .env.local and fill in the values (see README).",
  ].join("\n");
}
