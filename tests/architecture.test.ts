import { describe, expect, it } from "vitest";
import { routeFiles, routeProblems, realRouteProblems } from "./helpers/routeRules";
import { SRC, closure, importsOf, localImportsOf, names, read, rel, resolveLocal, sourceFiles, withoutComments } from "./helpers/importGraph";

// The layering rules from src/README.md, as tests. They read the real import statements, so a wrong
// import fails the build of the tests instead of being noticed in review.

type Layer = "domain" | "data" | "services" | "lib" | "components" | "app" | "api" | "root";

function layerOf(file: string): Layer {
  const path = rel(file);
  if (path.startsWith("app/api/")) return "api";
  const first = path.split("/")[0];
  return (["domain", "data", "services", "lib", "components", "app"] as const).find((l) => l === first) ?? "root";
}

/** Which layers each layer may import from (itself is always fine). */
const MAY_IMPORT: Record<Layer, readonly Layer[]> = {
  domain: ["domain"], //                                   pure rules: knows nothing else
  data: ["domain", "data"], //                             databases: get the Firestore object handed in
  services: ["domain", "services", "lib"], //              use the ports (interfaces), never a database class
  lib: ["lib"], //                                          shared setup
  components: ["components", "lib"],
  app: ["app", "components", "lib"], //                    pages
  api: ["api", "app", "services", "domain", "lib", "data"], // controllers: the only place the database classes are plugged in
  root: ["domain", "data", "services", "lib", "components", "app", "api", "root"],
};

const all = sourceFiles();
const inSrc = (files: string[]) => files.filter((f) => f.startsWith(SRC));

describe("architecture: who may import whom", () => {
  it("finds the layers it is meant to check", () => {
    const layers = new Set(all.map(layerOf));
    for (const layer of ["domain", "data", "lib", "components"] as const) expect(layers.has(layer), layer).toBe(true);
  });

  it("every file imports only from the layers it is allowed to", () => {
    const problems: string[] = [];
    for (const file of all) {
      const from = layerOf(file);
      for (const target of inSrc(localImportsOf(file))) {
        const to = layerOf(target);
        if (to !== from && !MAY_IMPORT[from].includes(to)) problems.push(`${rel(file)} (${from}) imports ${rel(target)} (${to})`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("the domain imports no outside package at all", () => {
    const problems: string[] = [];
    for (const file of all.filter((f) => layerOf(f) === "domain")) {
      for (const specifier of importsOf(read(file))) {
        if (!resolveLocal(file, specifier)) problems.push(`${rel(file)} imports "${specifier}"`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("the interfaces (domain/ports) name no database in their code (comments may explain why)", () => {
    const files = all.filter((f) => rel(f).startsWith("domain/ports/"));
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) expect(withoutComments(read(file)), rel(file)).not.toMatch(/firebase|firestore/i);
  });

  it("the in-memory fakes use no Firebase and no server-only code", () => {
    const fakes = all.filter((f) => rel(f).startsWith("data/memory/"));
    expect(fakes.length).toBeGreaterThan(0);
    for (const file of fakes) {
      const { packages } = closure(file);
      expect(packages.filter((p) => p.startsWith("firebase") || p === "server-only"), rel(file)).toEqual([]);
    }
  });

  it("services reach no database class and no Firebase package", () => {
    for (const file of all.filter((f) => layerOf(f) === "services")) {
      const { files, packages } = closure(file);
      expect(names(files).filter((f) => f.startsWith("data/")), rel(file)).toEqual([]);
      expect(packages.filter((p) => p.startsWith("firebase")), rel(file)).toEqual([]);
    }
  });

  it("pages and components reach no database class, no Firebase admin code and no server settings", () => {
    for (const file of all.filter((f) => ["app", "components"].includes(layerOf(f)))) {
      const { files, packages } = closure(file);
      expect(names(files).filter((f) => f.startsWith("data/") || f === "lib/firebase.admin.ts" || f === "lib/env.server.ts"), rel(file)).toEqual([]);
      expect(packages.filter((p) => p.startsWith("firebase-admin")), rel(file)).toEqual([]);
    }
  });
});

describe("architecture: only the data layer touches Firestore", () => {
  it("firebase-admin is imported only by lib/firebase.admin.ts and data/firestore", () => {
    const importers = all.filter((f) => importsOf(read(f)).some((s) => s.startsWith("firebase-admin")));
    expect(names(importers).filter((f) => !f.startsWith("data/firestore/"))).toEqual(["lib/firebase.admin.ts"]);
  });

  it("every file in data/firestore that imports firebase-admin carries the server-only guard", () => {
    const files = all.filter((f) => rel(f).startsWith("data/firestore/"));
    const usingFirebase = files.filter((f) => importsOf(read(f)).some((s) => s.startsWith("firebase-admin")));
    expect(usingFirebase.length).toBeGreaterThanOrEqual(4);
    for (const file of usingFirebase) expect(read(file), rel(file)).toMatch(/^import "server-only";/m);
  });

  it("the repositories take the Firestore object as an argument; none of them opens a connection", () => {
    for (const file of all.filter((f) => rel(f).startsWith("data/firestore/"))) {
      const code = withoutComments(read(file));
      expect(code, rel(file)).not.toMatch(/getFirestore\(|initializeApp\(|firebase\.admin|getAdminFirestore/);
    }
  });
});

describe("architecture: the country seeder (now in scripts/lib) stays inside the countries collection", () => {
  const SEEDER = `${SRC}/../scripts/lib/FirestoreCountrySeeder.mts`;

  it("names no collection except countries, and builds every reference from a plain code", () => {
    const code = withoutComments(read(SEEDER));
    const used = [...code.matchAll(/COLLECTIONS\.(\w+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    expect(new Set(used)).toEqual(new Set(["countries"]));
    expect(code).not.toMatch(/\.collection\(\s*["'`]|\.doc\(\s*["'`]|collectionGroup|\.doc\([^)]*\+/);
    expect(code).toMatch(/requireCountryId/);
  });

  it("uses the database object in exactly two ways: to open the countries collection, and to start a batch", () => {
    const code = withoutComments(read(SEEDER));
    const uses = [...code.matchAll(/this\.db\.(\w+)\(([^)]*)\)/g)].map((m) => `${m[1]}(${m[2].trim()})`);
    expect(uses.length).toBeGreaterThan(0);
    for (const use of uses) expect(["collection(COLLECTIONS.countries)", "batch()"], use).toContain(use);
  });
});

describe("architecture: the app contains no way to delete anything or to plant an event", () => {
  const SUPPORT = `${SRC}/../scripts/lib/smokeSupport.mts`;

  it("nothing under src/ imports anything from scripts/, or mentions the smoke-test support", () => {
    for (const file of all) {
      const source = read(file);
      for (const specifier of importsOf(source)) expect(specifier, `${rel(file)} imports ${specifier}`).not.toMatch(/scripts\/|smokeSupport|FirestoreCountrySeeder/);
      expect(source, rel(file)).not.toMatch(/SmokeSupport|FirestoreCountrySeeder|smoke-test-do-not-use|SMOKE_OWNER/);
    }
  });

  it("NO code in src/ can delete anything: zero delete paths, not even for countries", () => {
    const deleting = all.filter((f) => /recursiveDelete|\.delete\(|deleteDoc|deleteField|FieldValue\.delete/.test(withoutComments(read(f))));
    expect(names(deleting)).toEqual([]);
  });

  it("the tools that do delete live in scripts/lib, each guarded to its own collection or owner", () => {
    const seeder = withoutComments(read(`${SRC}/../scripts/lib/FirestoreCountrySeeder.mts`));
    expect(seeder).toMatch(/batch\.delete\(this\.countries\.doc\(id\)\)/);
    expect(withoutComments(read(SUPPORT))).toMatch(/batch\.delete\(/);
  });

  it("the smoke support refuses first: both of its writing methods begin by checking the game's owner", () => {
    const code = withoutComments(read(SUPPORT));
    const body = (name: string) => code.match(new RegExp(`async ${name}\\([^)]*\\)[^{]*\\{\\s*([^;]*;)`))?.[1] ?? "";
    expect(body("plantStrayEvent")).toMatch(/await this\.requireSmokeGame\(gameId\)/);
    expect(body("deleteGame")).toMatch(/await this\.requireSmokeGame\(gameId\)/);
    // and that check is the strict one: a plain id, an existing game, and the smoke owner
    expect(code).toMatch(/GAME_ID\.test\(gameId\)/);
    expect(code).toMatch(/snap\.get\("ownerUid"\) !== SMOKE_OWNER/);
    expect(code).toMatch(/export const SMOKE_OWNER = "smoke-test-do-not-use"/);
    // every write or delete in the file sits inside one of those two methods, after that check
    const writes = [...code.matchAll(/\.(create|set|update|delete)\(|batch\.delete\(/g)].length;
    expect(writes).toBeGreaterThan(0);
    const afterGuards = code.slice(code.indexOf("async plantStrayEvent"));
    expect([...afterGuards.matchAll(/\.(create|set|update|delete)\(|batch\.delete\(/g)].length).toBe(writes);
  });
});

describe("architecture: Firebase Authentication stays in lib/, and the email stays out of the sign-up path", () => {
  it("firebase/auth is imported only by lib/auth.client.ts and lib/firebase.client.ts", () => {
    const importers = all.filter((f) => importsOf(read(f)).some((s) => s === "firebase/auth" || s.startsWith("firebase/auth/")));
    expect(names(importers).sort()).toEqual(["lib/auth.client.ts", "lib/firebase.client.ts"]);
  });

  it("pages and components import no Firebase package at all (they go through lib/)", () => {
    for (const file of all.filter((f) => ["app", "components"].includes(layerOf(f)))) {
      expect(importsOf(read(file)).filter((s) => s === "firebase" || s.startsWith("firebase/") || s.startsWith("firebase-admin")), rel(file)).toEqual([]);
    }
  });

  it("only the display name goes into the profile: never the email, and the email is never read off the user", () => {
    const code = withoutComments(read(`${SRC}/lib/auth.client.ts`));
    expect(code).toMatch(/updateProfile\(credential\.user, \{ displayName \}\)/);
    expect(code).not.toMatch(/\.user\.email|currentUser\??\.email|user\.email|\.email\s*\?\?/);
    expect(code).toMatch(/FALLBACK_DISPLAY_NAME/);
  });

  it("the account strip and the provider never mention an email address", () => {
    for (const file of ["components/auth/AuthNav.tsx", "components/auth/AuthProvider.tsx"]) {
      expect(withoutComments(read(`${SRC}/${file}`)), file).not.toMatch(/email/i);
    }
  });

  it("the sign-up form shows the shared public-name notice", () => {
    expect(read(`${SRC}/components/auth/SignUpForm.tsx`)).toMatch(/hint=\{PUBLIC_NAME_NOTICE\}/);
  });
});

describe("architecture: browser code can only read", () => {
  const WRITE_FUNCTIONS = ["setDoc", "addDoc", "updateDoc", "deleteDoc", "writeBatch", "runTransaction", "deleteField", "increment", "arrayUnion", "arrayRemove"];

  it("no file imports a Firestore write function from the browser SDK", () => {
    const problems: string[] = [];
    for (const file of all) {
      for (const m of read(file).matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']firebase\/firestore(?:\/lite)?["']/g)) {
        const imported = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0].replace(/^type\s+/, ""));
        for (const name of imported.filter((n) => WRITE_FUNCTIONS.includes(n))) problems.push(`${rel(file)} imports ${name}`);
      }
      if (/import\s+\*\s+as\s+\w+\s+from\s+["']firebase\/firestore/.test(read(file))) problems.push(`${rel(file)} imports all of firebase/firestore`);
    }
    expect(problems).toEqual([]);
  });

  it("no 'use client' file can reach any database class or the server connection", () => {
    const clientFiles = all.filter((f) => /^\s*["']use client["']/.test(read(f)));
    for (const file of clientFiles) {
      const reachable = names(closure(file).files);
      expect(reachable.filter((f) => f.startsWith("data/") || f === "lib/firebase.admin.ts"), rel(file)).toEqual([]);
    }
  });
});

describe("architecture: every route that changes a game goes through the guard and the owner rule", () => {
  const ok = `import { withUser, accessFailureResponse } from "@/app/api/_lib/guard";
import { assertCanPlay } from "@/services/assertCanPlay";
export async function POST(request: Request) {
  return withUser(request, async (user) => { assertCanPlay(user, null); return Response.json({}); });
}`;

  it("all real routes follow the rule (today and whenever a new one is added)", () => {
    expect(realRouteProblems()).toEqual([]);
  });

  it("the checker accepts a correct move route and a correct create route", () => {
    expect(routeProblems("app/api/games/[id]/skip/route.ts", ok)).toEqual([]);
    expect(routeProblems("app/api/games/route.ts", ok.replace(/assertCanPlay/g, "x"))).toEqual([]); // creating a game has no game to own yet
    expect(routeProblems("app/api/games/route.ts", "export async function GET() { return Response.json([]); }")).toEqual([]);
  });

  it("the checker catches a route that skips withUser, or skips assertCanPlay", () => {
    const noGuard = ok.replace("withUser(request, async (user) => {", "(async (user) => {").replace("});\n}", ")(null as never);\n}");
    expect(routeProblems("app/api/games/[id]/skip/route.ts", noGuard)).toHaveLength(1);
    expect(routeProblems("app/api/games/route.ts", noGuard)).toHaveLength(1);
    const noOwner = ok.replace("assertCanPlay(user, null);", "");
    expect(routeProblems("app/api/games/[id]/attack/roll/route.ts", noOwner)).toHaveLength(1);
    expect(routeProblems("app/api/games/[id]/skip/route.ts", "export const POST = async () => Response.json({});")).toHaveLength(2);
    expect(routeProblems("app/api/games/[id]/skip/route.ts", "export { POST } from './elsewhere';")).toHaveLength(2);
  });

  it("naming the functions in a comment or a string does not count as using them", () => {
    const sneaky = `// withUser( assertCanPlay(
const note = "withUser( assertCanPlay(";
export async function POST() { return Response.json({}); }`;
    expect(routeProblems("app/api/games/[id]/skip/route.ts", sneaky)).toHaveLength(2);
  });

  it("advance (plays NPC turns) uses assertOwner and nothing else may; every other game route needs assertCanPlay", () => {
    const owner = ok.replace(/assertCanPlay/g, "assertOwner");
    expect(routeProblems("app/api/games/[id]/advance/route.ts", owner)).toEqual([]);
    expect(routeProblems("app/api/games/[id]/advance/route.ts", ok)).toHaveLength(1); // advance must prove ownership
    expect(routeProblems("app/api/games/[id]/resign/route.ts", owner)).toEqual([]); // resign is allowed on any turn, but only for the owner
    expect(routeProblems("app/api/games/[id]/resign/route.ts", ok)).toHaveLength(1);
    expect(routeProblems("app/api/games/[id]/skip/route.ts", owner)).toHaveLength(2); // nobody else may use the exception
    expect(routeProblems("app/api/games/[id]/attack/roll/route.ts", owner)).toHaveLength(2);
  });

  it("the real routes are the ones we expect, so a missing file cannot hide a missing rule", () => {
    const found = routeFiles().map((f) => rel(f).replace(/\\/g, "/")).sort();
    expect(found).toEqual(
      [
        "app/api/countries/route.ts",
        "app/api/games/[id]/advance/route.ts",
        "app/api/games/[id]/attack/roll/route.ts",
        "app/api/games/[id]/attack/start/route.ts",
        "app/api/games/[id]/attack/stop/route.ts",
        "app/api/games/[id]/conquest/route.ts",
        "app/api/games/[id]/events/route.ts",
        "app/api/games/[id]/reinforce/route.ts",
        "app/api/games/[id]/resign/route.ts",
        "app/api/games/[id]/route.ts",
        "app/api/games/[id]/skip/route.ts",
        "app/api/games/[id]/transfer/route.ts",
        "app/api/games/route.ts",
      ].sort(),
    );
  });

  it("routes that can play NPC turns declare the 60-second limit the time budget was sized for", () => {
    for (const name of ["games/[id]/advance", "games/[id]/skip", "games/[id]/attack/stop", "games"]) {
      const source = read(`${SRC}/app/api/${name}/route.ts`);
      expect(source, name).toMatch(/export const maxDuration = 60;/);
    }
  });

  it("only these routes are public (no sign-in): the reads", () => {
    const publicOnes = routeFiles()
      .filter((f) => !/\bwithUser\s*\(/.test(withoutComments(read(f))))
      .map((f) => rel(f).replace(/\\/g, "/"))
      .sort();
    expect(publicOnes).toEqual(["app/api/countries/route.ts", "app/api/games/[id]/events/route.ts", "app/api/games/[id]/route.ts"]); // the country list is static public data (8.3)
  });

  it("every method that changes things is covered: PUT, PATCH and DELETE too", () => {
    for (const method of ["PUT", "PATCH", "DELETE"]) {
      expect(routeProblems("app/api/games/[id]/x/route.ts", `export async function ${method}() { return Response.json({}); }`)).toHaveLength(2);
    }
  });
});

describe("architecture: the Gemini key and model, and the commentary", () => {
  const code = (f: string) => withoutComments(read(f));

  it("the key and model settings are named only by the settings check and the real client, and only that code calls the network", () => {
    const readsKey = all.filter((f) => /GEMINI_API_KEY|GEMINI_MODEL/.test(code(f)));
    expect(names(readsKey).sort()).toEqual(["lib/env.server.ts", "services/GeminiRestClient.ts"]); // compose.ts only hands process.env to geminiFromEnv
    const callsNetwork = all.filter((f) => /\bfetch\(|new XMLHttpRequest|generativelanguage/.test(code(f)));
    // lib/newGame.ts and lib/board.ts (the game board) only call our own /api routes (8.3), never another site.
    const ownApiCallers = ["lib/auth.client.ts", "lib/firebase.client.ts", "lib/newGame.ts", "lib/board.ts"];
    expect(names(callsNetwork).filter((f) => !ownApiCallers.includes(f))).toEqual(["services/GeminiRestClient.ts"]);
  });

  it("no model name is written in the code: the model comes from GEMINI_MODEL", () => {
    for (const file of all) expect(code(file), rel(file)).not.toMatch(/["'`]gemini-[\w.-]+["'`]/i);
  });

  it("the commentary planner, templates and prompt are pure domain code with no network and no clock", () => {
    for (const file of all.filter((f) => rel(f).startsWith("domain/commentary/"))) {
      expect(code(file), rel(file)).not.toMatch(/\bfetch\(|Date\.now|new Date|process\.env|Math\.random/);
    }
  });

  it("the commentary is run after the response, never awaited inside a move", () => {
    const compose = code(`${SRC}/app/api/_lib/compose.ts`);
    expect(compose).toMatch(/from "next\/server"/);
    expect(compose).toMatch(/after\(\(\) => writer\.run\(/);
    for (const file of ["services/GameService.ts", "services/NpcTurnService.ts"]) {
      expect(code(`${SRC}/${file}`), file).not.toMatch(/CommentaryService|attachCommentary|\.generate\(/);
    }
  });
});
