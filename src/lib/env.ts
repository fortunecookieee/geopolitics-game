import { clientSchema, readClientEnv } from "./env.client.ts";
import { formatProblems } from "./env.shared.ts";
import { serverSchema } from "./env.server.ts";

// Startup and script checks that look at every setting at once. Code that needs only the public
// settings should import "@/lib/env.client", and server code "@/lib/env.server".

export { envProblemReport } from "./env.shared.ts";
export { getClientEnv, type ClientEnv } from "./env.client.ts";
export { getServerEnv, type ServerEnv } from "./env.server.ts";

/** Lists every missing or malformed variable. An empty list means all is well. */
export function findEnvProblems(source: Record<string, string | undefined> = process.env): string[] {
  const client = clientSchema.safeParse(source === process.env ? readClientEnv() : source);
  const server = serverSchema.safeParse(source);
  return [
    ...(client.success ? [] : formatProblems(client.error)),
    ...(server.success ? [] : formatProblems(server.error)),
  ];
}
