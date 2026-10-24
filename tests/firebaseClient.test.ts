import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Task 3.2: the browser's Firebase file, with the Firebase libraries replaced by fakes. Nothing connects.

const fake = vi.hoisted(() => ({
  app: { name: "[DEFAULT]" },
  registry: [] as { name: string }[],
  initializeApp: vi.fn(),
  getApp: vi.fn(),
  getAuth: vi.fn(),
  getFirestore: vi.fn(),
}));

vi.mock("firebase/app", () => ({
  initializeApp: fake.initializeApp,
  getApps: () => fake.registry,
  getApp: fake.getApp,
}));
vi.mock("firebase/auth", () => ({ getAuth: fake.getAuth }));
vi.mock("firebase/firestore", () => ({ getFirestore: fake.getFirestore }));

const PUBLIC = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "public-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-project",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "demo.appspot.com",
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "123456",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:123456:web:abcdef",
};
const SECRETS = {
  FIREBASE_ADMIN_PROJECT_ID: "secret-project-id",
  FIREBASE_ADMIN_CLIENT_EMAIL: "secret@demo.iam.gserviceaccount.com",
  FIREBASE_ADMIN_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nSECRETBODY\\n-----END PRIVATE KEY-----\\n",
  GEMINI_API_KEY: "secret-gemini-key",
  GEMINI_MODEL: "secret-model",
};

describe("firebase.client (Firebase faked)", () => {
  beforeEach(() => {
    vi.resetModules();
    fake.registry.length = 0;
    fake.initializeApp.mockReset().mockReturnValue(fake.app);
    fake.getApp.mockReset().mockReturnValue(fake.app);
    fake.getAuth.mockReset().mockReturnValue({ kind: "auth" });
    fake.getFirestore.mockReset().mockReturnValue({ kind: "firestore" });
    for (const [key, value] of Object.entries({ ...PUBLIC, ...SECRETS })) vi.stubEnv(key, value);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("importing it connects to nothing", async () => {
    await import("@/lib/firebase.client");
    expect(fake.initializeApp).not.toHaveBeenCalled();
    expect(fake.getAuth).not.toHaveBeenCalled();
    expect(fake.getFirestore).not.toHaveBeenCalled();
  });

  it("starts the app from the six public settings only, and never sees a secret", async () => {
    const { getFirebaseApp } = await import("@/lib/firebase.client");
    expect(getFirebaseApp()).toBe(fake.app);
    expect(fake.initializeApp).toHaveBeenCalledTimes(1);
    const config = fake.initializeApp.mock.calls[0][0] as Record<string, string>;
    expect(config).toEqual({
      apiKey: "public-api-key",
      authDomain: "demo.firebaseapp.com",
      projectId: "demo-project",
      storageBucket: "demo.appspot.com",
      messagingSenderId: "123456",
      appId: "1:123456:web:abcdef",
    });
    const everything = JSON.stringify(fake.initializeApp.mock.calls);
    for (const secret of Object.values(SECRETS)) expect(everything).not.toContain(secret);
  });

  it("reuses an existing app instead of starting a second one (also across development reloads)", async () => {
    fake.registry.push(fake.app);
    const { getFirebaseApp } = await import("@/lib/firebase.client");
    expect(getFirebaseApp()).toBe(fake.app);
    expect(fake.initializeApp).not.toHaveBeenCalled();
    expect(fake.getApp).toHaveBeenCalledTimes(1);
  });

  it("hands out auth and firestore for that app", async () => {
    const { getClientAuth, getClientFirestore } = await import("@/lib/firebase.client");
    getClientAuth();
    getClientFirestore();
    expect(fake.getAuth).toHaveBeenCalledWith(fake.app);
    expect(fake.getFirestore).toHaveBeenCalledWith(fake.app);
  });

  it("fails clearly, naming the setting, when a public setting is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "");
    const { getFirebaseApp } = await import("@/lib/firebase.client");
    expect(() => getFirebaseApp()).toThrow(/NEXT_PUBLIC_FIREBASE_API_KEY is missing/);
    expect(fake.initializeApp).not.toHaveBeenCalled();
  });
});
