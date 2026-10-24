import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getServerEnv } from "./env.server";
import { redact } from "./redact";

// The server's connection to Firebase, using the secret service-account key.
//
// - Server only. `import "server-only"` makes the Next.js build fail if browser code imports this file,
//   and the check below stops it at run time in any browser context as well.
// - Lazy: importing this file connects to nothing and writes nothing. The connection is made the first
//   time `getAdminApp()` is called, then reused (also across development reloads).
// - Quiet: nothing here logs. Errors are scrubbed so the private key never appears in a message.

if (typeof window !== "undefined") {
  throw new Error(
    "firebase.admin.ts holds server secrets and must never be imported into browser code. " +
      "Use it only from the server (API routes, services and scripts).",
  );
}

const APP_NAME = "geopolitics-admin";
// A well-known key on `globalThis`, so a development reload that re-runs this file finds the app it made before.
const CACHE_KEY = Symbol.for("geopolitics.firebaseAdminApp");
const cache = globalThis as unknown as Record<symbol, App | undefined>;

export function getAdminApp(): App {
  const cached = cache[CACHE_KEY];
  if (cached) return cached;

  const registered = getApps().find((app) => app.name === APP_NAME);
  if (registered) return (cache[CACHE_KEY] = registered);

  const env = getServerEnv(); // names what is missing without showing any value
  try {
    const app = initializeApp(
      {
        credential: cert({
          projectId: env.FIREBASE_ADMIN_PROJECT_ID,
          clientEmail: env.FIREBASE_ADMIN_CLIENT_EMAIL,
          privateKey: env.FIREBASE_ADMIN_PRIVATE_KEY, // already has real line breaks
        }),
        projectId: env.FIREBASE_ADMIN_PROJECT_ID,
      },
      APP_NAME,
    );
    return (cache[CACHE_KEY] = app);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    // No `cause`: the original error could carry the key.
    throw new Error(
      `Could not set up the Firebase Admin connection: ${redact(reason, [env.FIREBASE_ADMIN_PRIVATE_KEY])}`,
    );
  }
}

export function getAdminFirestore(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}
