import { describe, expect, it } from "vitest";
import { EMULATOR_PROJECT_ID, checkEmulatorEnv, requireEmulator } from "../scripts/lib/emulatorGuard.mts";

// The emulator tests must never run against a real project. These tests (part of the normal, fast run)
// check the guard that decides.

describe("emulator guard", () => {
  it("accepts a local emulator address with the demo project", () => {
    expect(checkEmulatorEnv({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8085", GCLOUD_PROJECT: EMULATOR_PROJECT_ID })).toEqual({
      ok: true,
      host: "127.0.0.1:8085",
      projectId: EMULATOR_PROJECT_ID,
    });
    expect(checkEmulatorEnv({ FIRESTORE_EMULATOR_HOST: "localhost:8080" })).toMatchObject({ ok: true, projectId: EMULATOR_PROJECT_ID });
  });

  it("refuses, loudly, when no emulator address is set", () => {
    const result = checkEmulatorEnv({});
    expect(result).toMatchObject({ ok: false });
    expect((result as { problem: string }).problem).toMatch(/not running[\s\S]*npm run test:emulator/);
  });

  it("refuses an address that is not on this computer", () => {
    for (const host of ["firestore.googleapis.com:443", "10.0.0.5:8080", "example.com:8080", "127.0.0.1.evil.com:8080"]) {
      expect(checkEmulatorEnv({ FIRESTORE_EMULATOR_HOST: host }), host).toMatchObject({ ok: false });
    }
  });

  it("refuses any project that is not a demo- project, such as the real one", () => {
    const real = checkEmulatorEnv({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8085", GCLOUD_PROJECT: "frtdan017-geopolitics-game" });
    expect(real).toMatchObject({ ok: false });
    expect((real as { problem: string }).problem).toMatch(/demo-/);
    expect(checkEmulatorEnv({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:8085", GOOGLE_CLOUD_PROJECT: "my-real-app" })).toMatchObject({ ok: false });
  });

  it("requireEmulator throws, never skips, when nothing is set or nothing is answering", async () => {
    await expect(requireEmulator({})).rejects.toThrow(/not running/);
    await expect(requireEmulator({ FIRESTORE_EMULATOR_HOST: "127.0.0.1:1" })).rejects.toThrow(/Nothing that looks like the Firestore emulator/);
  });
});
