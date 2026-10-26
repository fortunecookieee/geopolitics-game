import { generateKeyPairSync } from "node:crypto";
import { cert } from "firebase-admin/app";
import { afterEach, describe, expect, it, vi } from "vitest";
import { findEnvProblems, getServerEnv } from "@/lib/env";
import { cleanPrivateKey } from "@/lib/env.server";

const complete = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "demo.appspot.com",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "123",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:123:web:abc",
  FIREBASE_ADMIN_PROJECT_ID: "demo",
  FIREBASE_ADMIN_CLIENT_EMAIL: "admin@demo.iam.gserviceaccount.com",
  FIREBASE_ADMIN_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n",
  GEMINI_API_KEY: "gemini",
  GEMINI_MODEL: "some-model",
};

describe("findEnvProblems", () => {
  it("reports nothing when every variable is set", () => {
    expect(findEnvProblems(complete)).toEqual([]);
  });

  it("names each missing variable", () => {
    const partial = { ...complete, GEMINI_API_KEY: undefined, NEXT_PUBLIC_FIREBASE_APP_ID: undefined };
    expect(findEnvProblems(partial)).toEqual([
      "NEXT_PUBLIC_FIREBASE_APP_ID is missing",
      "GEMINI_API_KEY is missing",
    ]);
  });

  it("treats blank values as missing", () => {
    expect(findEnvProblems({ ...complete, GEMINI_MODEL: "  " })).toEqual(["GEMINI_MODEL is missing"]);
  });

  it("rejects a malformed private key", () => {
    expect(findEnvProblems({ ...complete, FIREBASE_ADMIN_PRIVATE_KEY: "oops" })).toEqual([
      "FIREBASE_ADMIN_PRIVATE_KEY does not look like a private key",
    ]);
  });
});

describe("the private key can be pasted with or without quotes (Vercel and .env.local)", () => {
  const pem = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } }).privateKey;
  const escaped = pem.trimEnd().replace(/\n/g, "\\n"); // how the key looks in the downloaded JSON and in .env.local
  const variants: Record<string, string> = {
    "escaped, no quotes": escaped,
    "escaped, double quotes": `"${escaped}"`,
    "escaped, double quotes and spaces around": `  "${escaped}"  `,
    "escaped, with a trailing \\n inside the quotes": `"${escaped}\\n"`,
    "real line breaks, no quotes": pem,
    "real line breaks, double quotes": `"${pem}"`,
    "real line breaks, double quotes and a newline after": `"${pem.trimEnd()}"\n`,
  };

  afterEach(() => vi.unstubAllEnvs());

  it.each(Object.entries(variants))("%s gives the same, usable key", async (_name, value) => {
    for (const [name, v] of Object.entries({ ...complete, FIREBASE_ADMIN_PRIVATE_KEY: value })) vi.stubEnv(name, v);
    const key = getServerEnv().FIREBASE_ADMIN_PRIVATE_KEY;
    expect(key).toBe(pem); // identical to the real key: begins and ends correctly, no quote left, real line breaks
    expect(key.startsWith("-----BEGIN PRIVATE KEY-----\n")).toBe(true);
    expect(key.endsWith("-----END PRIVATE KEY-----\n")).toBe(true);
    expect(key).not.toContain('"');
    expect(key).not.toContain("\\n");
    // The Firebase Admin library itself accepts it (it checks that the text is a real private key). Nothing connects.
    expect(() => cert({ projectId: "demo", clientEmail: "a@demo.iam.gserviceaccount.com", privateKey: key })).not.toThrow();
  });

  it("the quotes are what used to break it: the Admin library refuses the key with its quotes left on", () => {
    expect(() => cert({ projectId: "demo", clientEmail: "a@demo.iam.gserviceaccount.com", privateKey: `"${pem}"` })).toThrow();
  });

  it("a key that is not a key is still reported, quotes or not", () => {
    expect(findEnvProblems({ ...complete, FIREBASE_ADMIN_PRIVATE_KEY: '"oops"' })).toEqual(["FIREBASE_ADMIN_PRIVATE_KEY does not look like a private key"]);
    expect(cleanPrivateKey('"')).toBe("\n");
  });

  it("the key is never shown in the problem report", () => {
    const report = findEnvProblems({ ...complete, GEMINI_API_KEY: undefined, FIREBASE_ADMIN_PRIVATE_KEY: `"${escaped}"` }).join("\n");
    expect(report).not.toContain("PRIVATE KEY-----\\n");
    expect(report).not.toContain(escaped.slice(40, 80));
  });
});
