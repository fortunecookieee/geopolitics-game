import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { redact } from "@/lib/redact";

// Task 3.2: the Firebase connection files. Nothing here talks to Firebase: the Firebase libraries are
// replaced by fakes, and the live connection test is task 3.6.

const SRC = resolve(__dirname, "../src");
const read = (file: string) => readFileSync(file, "utf8");

// ------------------------------------------------------------ import-graph helpers

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

function importsOf(source: string): string[] {
  const found = new Set<string>();
  for (const m of source.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
    found.add(m[1] ?? m[2] ?? m[3]);
  }
  return [...found];
}

function resolveLocal(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/") ? join(SRC, specifier.slice(2)) : specifier.startsWith(".") ? resolve(dirname(from), specifier) : null;
  if (!base) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every project file reachable from `entry`, and every outside package it (indirectly) imports. */
function closure(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    for (const specifier of importsOf(read(file))) {
      const local = resolveLocal(file, specifier);
      if (local) visit(local);
      else if (!specifier.startsWith(".") && !specifier.startsWith("@/")) packages.add(specifier);
    }
  };
  visit(entry);
  return { files: [...files], packages: [...packages] };
}

const ADMIN = join(SRC, "lib/firebase.admin.ts");
const CLIENT = join(SRC, "lib/firebase.client.ts");
const names = (files: string[]) => files.map((f) => f.slice(SRC.length + 1));

// ------------------------------------------------------------ static guards

describe("guards you can see in the code", () => {
  it("the browser file never imports the admin file or any secret-holding module, directly or indirectly", () => {
    const { files, packages } = closure(CLIENT);
    expect(names(files)).toEqual(expect.arrayContaining(["lib/firebase.client.ts", "lib/env.client.ts"]));
    expect(names(files)).not.toContain("lib/firebase.admin.ts");
    expect(names(files)).not.toContain("lib/env.server.ts");
    expect(names(files)).not.toContain("lib/env.ts"); // the file that mentions both kinds of setting
    expect(packages.filter((p) => p.startsWith("firebase-admin") || p === "server-only")).toEqual([]);
    for (const file of files) {
      expect(read(file), `${file} mentions a server secret`).not.toMatch(/FIREBASE_ADMIN|GEMINI|PRIVATE_KEY/);
    }
  });

  it("the browser file reads only NEXT_PUBLIC settings", () => {
    const { files } = closure(CLIENT);
    for (const file of files.filter((f) => f.startsWith(SRC))) {
      for (const m of read(file).matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
        expect(m[1], `${file} reads ${m[1]}`).toMatch(/^NEXT_PUBLIC_/);
      }
    }
  });

  it("the admin file carries both guards: the server-only package and a browser check", () => {
    const source = read(ADMIN);
    expect(source).toMatch(/^import "server-only";/m);
    expect(source).toMatch(/typeof window !== "undefined"/);
    expect(closure(ADMIN).packages).toContain("server-only");
  });

  it("no 'use client' file can reach the admin file or the server settings", () => {
    const clientFiles = sourceFiles(SRC).filter((f) => /^\s*["']use client["']/.test(read(f)));
    for (const file of clientFiles) {
      const reachable = names(closure(file).files);
      expect(reachable, `${file} reaches server-only code`).not.toContain("lib/firebase.admin.ts");
      expect(reachable, `${file} reaches server settings`).not.toContain("lib/env.server.ts");
    }
  });

  it("only the admin file imports firebase-admin", () => {
    const importers = sourceFiles(SRC).filter((f) => importsOf(read(f)).some((s) => s.startsWith("firebase-admin")));
    expect(names(importers)).toEqual(["lib/firebase.admin.ts"]);
  });

  it("neither connection file contains a write to Firebase", () => {
    for (const file of [ADMIN, CLIENT]) {
      expect(read(file), file).not.toMatch(/\b(setDoc|addDoc|updateDoc|deleteDoc|writeBatch|runTransaction|createUser|setCustomUserClaims)\b|\.(set|add|update|delete|create|commit)\(/);
    }
  });

  it("no connection file logs anything", () => {
    for (const file of [ADMIN, CLIENT]) expect(read(file), file).not.toMatch(/console\.|logger/);
  });
});

// ------------------------------------------------------------ redact

describe("redact", () => {
  const body = "MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC7VJTUt9Us8cKj";
  const key = `-----BEGIN PRIVATE KEY-----\n${body}\nxyzXYZ0123456789abcdef\n-----END PRIVATE KEY-----\n`;

  it("hides the whole key, its escaped form and each of its lines", () => {
    for (const text of [`oops ${key}`, `oops ${key.replace(/\n/g, "\\n")}`, `line only: ${body}`, "x xyzXYZ0123456789abcdef y"]) {
      const out = redact(text, [key]);
      expect(out).not.toContain(body);
      expect(out).not.toContain("xyzXYZ0123456789abcdef");
      expect(out).not.toContain("BEGIN PRIVATE KEY");
      expect(out).toContain("[hidden]");
    }
  });

  it("hides long key-like strings even when it was not told the secret, and leaves normal text alone", () => {
    expect(redact(`token ${"A1b2".repeat(15)} end`)).toBe("token [hidden] end");
    expect(redact("Error: Failed to parse the service account")).toBe("Error: Failed to parse the service account");
  });
});

// ------------------------------------------------------------ admin file at run time (Firebase faked)

const fake = vi.hoisted(() => ({
  app: { name: "geopolitics-admin" } as { name: string },
  db: { kind: "firestore" },
  auth: { kind: "auth" },
  registry: [] as { name: string }[],
  initializeApp: vi.fn(),
  cert: vi.fn(),
  getFirestore: vi.fn(),
  getAuth: vi.fn(),
}));

vi.mock("firebase-admin/app", () => ({
  initializeApp: fake.initializeApp,
  getApps: () => fake.registry,
  cert: fake.cert,
}));
vi.mock("firebase-admin/firestore", () => ({ getFirestore: fake.getFirestore }));
vi.mock("firebase-admin/auth", () => ({ getAuth: fake.getAuth }));

const PEM_BODY = "MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC7VJTUt9Us8cKj";
const SECRET_KEY_AS_STORED = `-----BEGIN PRIVATE KEY-----\\n${PEM_BODY}\\n-----END PRIVATE KEY-----\\n`; // as written in .env.local: "\n" typed out
const CACHE_KEY = Symbol.for("geopolitics.firebaseAdminApp");

function stubServerEnv() {
  vi.stubEnv("FIREBASE_ADMIN_PROJECT_ID", "demo-project");
  vi.stubEnv("FIREBASE_ADMIN_CLIENT_EMAIL", "admin@demo-project.iam.gserviceaccount.com");
  vi.stubEnv("FIREBASE_ADMIN_PRIVATE_KEY", SECRET_KEY_AS_STORED);
  vi.stubEnv("GEMINI_API_KEY", "gemini-test-key");
  vi.stubEnv("GEMINI_MODEL", "test-model");
}

async function loadAdmin() {
  return import("@/lib/firebase.admin");
}

describe("firebase.admin at run time (Firebase faked)", () => {
  const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));

  beforeEach(() => {
    vi.resetModules();
    fake.registry.length = 0;
    delete (globalThis as Record<symbol, unknown>)[CACHE_KEY];
    fake.initializeApp.mockReset().mockReturnValue(fake.app);
    fake.cert.mockReset().mockImplementation((value: unknown) => ({ credential: value }));
    fake.getFirestore.mockReset().mockReturnValue(fake.db);
    fake.getAuth.mockReset().mockReturnValue(fake.auth);
    consoleSpies.forEach((s) => s.mockClear());
    stubServerEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("importing it connects to nothing", async () => {
    await loadAdmin();
    expect(fake.initializeApp).not.toHaveBeenCalled();
    expect(fake.cert).not.toHaveBeenCalled();
    expect(fake.getFirestore).not.toHaveBeenCalled();
    expect(fake.getAuth).not.toHaveBeenCalled();
  });

  it("importing it does not even read the settings (works with none set)", async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("FIREBASE_ADMIN_PRIVATE_KEY", "");
    await expect(loadAdmin()).resolves.toBeDefined();
  });

  it("connects on first use, once, and reuses the same app", async () => {
    const admin = await loadAdmin();
    expect(admin.getAdminApp()).toBe(fake.app);
    expect(admin.getAdminApp()).toBe(fake.app);
    admin.getAdminFirestore();
    admin.getAdminAuth();
    expect(fake.initializeApp).toHaveBeenCalledTimes(1);
    expect(fake.getFirestore).toHaveBeenCalledWith(fake.app);
    expect(fake.getAuth).toHaveBeenCalledWith(fake.app);
  });

  it("creates no second app when the file is reloaded, as happens during development", async () => {
    const first = await loadAdmin();
    first.getAdminApp();
    vi.resetModules(); // a hot reload runs the file again from scratch
    const second = await loadAdmin();
    expect(second).not.toBe(first);
    expect(second.getAdminApp()).toBe(fake.app);
    expect(fake.initializeApp).toHaveBeenCalledTimes(1);
  });

  it("reuses an app that is already registered under its name", async () => {
    fake.registry.push({ name: "geopolitics-admin" });
    const admin = await loadAdmin();
    expect(admin.getAdminApp()).toBe(fake.registry[0]);
    expect(fake.initializeApp).not.toHaveBeenCalled();
  });

  it("gives the private key real line breaks, as the env helper does", async () => {
    const admin = await loadAdmin();
    admin.getAdminApp();
    const passed = fake.cert.mock.calls[0][0] as { projectId: string; clientEmail: string; privateKey: string };
    expect(passed.privateKey).toBe(`-----BEGIN PRIVATE KEY-----\n${PEM_BODY}\n-----END PRIVATE KEY-----\n`);
    expect(passed.privateKey).not.toContain("\\n");
    expect(passed.projectId).toBe("demo-project");
    expect(passed.clientEmail).toBe("admin@demo-project.iam.gserviceaccount.com");
  });

  it("logs nothing, on success or on failure", async () => {
    const admin = await loadAdmin();
    admin.getAdminApp();
    fake.initializeApp.mockImplementation(() => {
      throw new Error("boom");
    });
    delete (globalThis as Record<symbol, unknown>)[CACHE_KEY];
    expect(() => admin.getAdminApp()).toThrow();
    for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
  });

  it("scrubs the private key out of a failure, and does not chain the original error", async () => {
    const realKey = `-----BEGIN PRIVATE KEY-----\n${PEM_BODY}\n-----END PRIVATE KEY-----\n`;
    fake.initializeApp.mockImplementation(() => {
      throw new Error(`Failed to parse private key: ${realKey} and ${SECRET_KEY_AS_STORED}`);
    });
    const admin = await loadAdmin();
    let caught: Error | undefined;
    try {
      admin.getAdminApp();
    } catch (error) {
      caught = error as Error;
    }
    expect(caught?.message).toMatch(/^Could not set up the Firebase Admin connection/);
    expect(caught?.message).not.toContain(PEM_BODY);
    expect(caught?.message).not.toContain("PRIVATE KEY");
    expect(caught?.message).toContain("[hidden]");
    expect(caught?.cause).toBeUndefined();
    for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
  });

  it("names a missing setting without showing any value, and connects to nothing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    vi.stubEnv("FIREBASE_ADMIN_CLIENT_EMAIL", "");
    const admin = await loadAdmin();
    let message = "";
    try {
      admin.getAdminApp();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/FIREBASE_ADMIN_CLIENT_EMAIL/);
    expect(message).toMatch(/GEMINI_API_KEY/);
    expect(message).not.toContain(PEM_BODY);
    expect(fake.initializeApp).not.toHaveBeenCalled();
  });

  it("refuses to load in a browser context, before doing anything", async () => {
    vi.stubGlobal("window", {});
    await expect(loadAdmin()).rejects.toThrow(/must never be imported into browser code/);
    expect(fake.initializeApp).not.toHaveBeenCalled();
    expect(fake.getFirestore).not.toHaveBeenCalled();
  });
});
