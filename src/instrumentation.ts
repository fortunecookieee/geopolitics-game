import { envProblemReport, findEnvProblems } from "@/lib/env";

// Runs once when the Next.js server starts.
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const problems = findEnvProblems();
  if (problems.length === 0) return;

  const report = envProblemReport(problems);
  if (process.env.NODE_ENV === "production") {
    throw new Error(report);
  }
  console.warn(`\n⚠️  ${report}\n   (Development server keeps running; production will refuse to start.)\n`);
}
