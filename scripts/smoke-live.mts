// The live smoke test (task 3.6). See scripts/README.md.
//   npm run smoke:live                  preview, offline
//   npm run smoke:live -- --run         run it (on a real project: you type the project ID first)
//   npm run smoke:live -- --cleanup-only  delete throwaway games left by an interrupted run
import { createInterface } from "node:readline/promises";
import { connectToTarget } from "./lib/connect.mts";
import { runSmoke } from "./lib/smokeTest.mts";

process.exitCode = await runSmoke({
  argv: process.argv.slice(2),
  env: process.env,
  connect: connectToTarget,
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
