// Loads the 234 countries into the "countries" collection. See scripts/README.md.
//   npm run seed:countries                    preview, offline
//   npm run seed:countries -- --compare       read the target, write nothing
//   npm run seed:countries -- --write         write, after you type the project ID
import { createInterface } from "node:readline/promises";
import { connectToTarget } from "./lib/connect.mts";
import { runSeed } from "./lib/seedCountries.mts";

const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);

process.exitCode = await runSeed({
  argv: process.argv.slice(2),
  env: process.env,
  connect: connectToTarget,
  io: {
    interactive,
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
