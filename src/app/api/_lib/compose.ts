import "server-only";
import { FirestoreCountryRepository, FirestoreEventRepository, FirestoreGameRepository } from "@/data/firestore";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase.admin";
import { AdminTokenVerifier } from "@/lib/tokenVerifier.admin";
import { AuthGuard } from "@/services/AuthGuard";
import { GameService } from "@/services/GameService";

// The one place where the real parts are plugged together: the real database classes go into the services, and the
// real token checker goes into the guard. Everything is built the first time it is needed (never on import), and
// reused after that. Tests replace this whole file with in-memory parts (see tests/helpers/apiHarness.ts).

export interface Services {
  game: GameService;
}

let guard: AuthGuard | undefined;
let services: Services | undefined;

export function getGuard(): AuthGuard {
  return (guard ??= new AuthGuard(new AdminTokenVerifier(getAdminAuth())));
}

export function getServices(): Services {
  if (!services) {
    const db = getAdminFirestore();
    const games = new FirestoreGameRepository(db);
    const events = new FirestoreEventRepository(db);
    const countries = new FirestoreCountryRepository(db);
    services = { game: new GameService({ games, events, countries }) };
  }
  return services;
}
