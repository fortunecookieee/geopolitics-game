import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUTH_EMULATOR_PROJECT_ID, checkAuthEmulatorEnv, requireAuthEmulator } from "../scripts/lib/authEmulator.mts";

// The Auth emulator tests must never touch real Auth users. These fast tests check the guard that decides.

describe("Auth emulator guard", () => {
  it("accepts a local emulator address with the demo project", () => {
    expect(checkAuthEmulatorEnv({ FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", GCLOUD_PROJECT: AUTH_EMULATOR_PROJECT_ID })).toEqual({
      ok: true,
      host: "127.0.0.1:9099",
      projectId: AUTH_EMULATOR_PROJECT_ID,
    });
    expect(checkAuthEmulatorEnv({ FIREBASE_AUTH_EMULATOR_HOST: "localhost:9099" })).toMatchObject({ ok: true, projectId: AUTH_EMULATOR_PROJECT_ID });
  });

  it("refuses, loudly, when no Auth emulator address is set", () => {
    const result = checkAuthEmulatorEnv({});
    expect(result).toMatchObject({ ok: false });
    expect((result as { problem: string }).problem).toMatch(/not running[\s\S]*npm run test:emulator/);
  });

  it("refuses an address that is not on this computer", () => {
    for (const host of ["identitytoolkit.googleapis.com:443", "10.0.0.5:9099", "example.com:9099", "127.0.0.1.evil.com:9099"]) {
      expect(checkAuthEmulatorEnv({ FIREBASE_AUTH_EMULATOR_HOST: host }), host).toMatchObject({ ok: false });
    }
  });

  it("refuses any project that is not a demo- project, such as the real one", () => {
    const real = checkAuthEmulatorEnv({ FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", GCLOUD_PROJECT: "frtdan017-geopolitics-game" });
    expect(real).toMatchObject({ ok: false });
    expect((real as { problem: string }).problem).toMatch(/demo-/);
    expect(checkAuthEmulatorEnv({ FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099", GOOGLE_CLOUD_PROJECT: "my-real-app" })).toMatchObject({ ok: false });
  });

  it("requireAuthEmulator throws, never skips, when nothing is set or nothing is answering", async () => {
    await expect(requireAuthEmulator({})).rejects.toThrow(/not running/);
    await expect(requireAuthEmulator({ FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:1" })).rejects.toThrow(/Nothing that looks like the Auth emulator/);
  });

  it("never reads the real app settings: no NEXT_PUBLIC values, no .env.local, no real keys", () => {
    const source = readFileSync(new URL("../scripts/lib/authEmulator.mts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    expect(source).not.toMatch(/NEXT_PUBLIC|getClientEnv|env\.local|FIREBASE_ADMIN|GEMINI|firebase\.client|process\.env\./);
    expect(source).toMatch(/apiKey: "demo-api-key-not-a-real-key"/);
  });
});
