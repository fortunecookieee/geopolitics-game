// Strict check: `npm run check-env` exits with an error if anything is missing.
import { envProblemReport, findEnvProblems } from "../src/lib/env.ts";

const problems = findEnvProblems();
if (problems.length > 0) {
  console.error(envProblemReport(problems));
  process.exit(1);
}
console.log("All environment variables are set.");
