import { describe, expect, it } from "vitest";
import { findEnvProblems } from "@/lib/env";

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
