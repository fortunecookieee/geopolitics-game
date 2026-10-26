// The live API smoke test (task 5.10 / 4.2b). See scripts/README.md.
//   npm run smoke:api                                  preview, offline
//   npm run smoke:api -- --run --url https://...       run it against the deployed site (you type the project ID first)
//   npm run smoke:api -- --cleanup-only                delete throwaway accounts and games left by an interrupted run
import { createInterface } from "node:readline/promises";
import { runApiSmoke } from "./lib/apiSmoke.mts";
import { connectApiSmokeTarget } from "./lib/apiSmokeConnect.mts";

process.exitCode = await runApiSmoke({
  argv: process.argv.slice(2),
  env: process.env,
  connect: connectApiSmokeTarget,
  io: {
    interactive: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    log: (line = "") => console.log(line),
    async ask(question) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    },
  },
});
