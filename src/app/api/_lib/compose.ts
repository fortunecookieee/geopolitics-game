import "server-only";
import { FirestoreCountryRepository, FirestoreEventRepository, FirestoreGameRepository, FirestoreRateLimitRepository } from "@/data/firestore";
import { getAdminAuth, getAdminFirestore } from "@/lib/firebase.admin";
import { AdminTokenVerifier } from "@/lib/tokenVerifier.admin";
import { after } from "next/server";
import { AuthGuard } from "@/services/AuthGuard";
import { PlanningCommentaryHook } from "@/services/CommentaryHook";
import { CommentaryService } from "@/services/CommentaryService";
import { geminiFromEnv } from "@/services/GeminiRestClient";
import { GameService } from "@/services/GameService";
import { RateLimiter } from "@/services/RateLimiter";
import { RATE_AI_DAILY } from "@/services/limits";

// The one place where the real parts are plugged together: the real database classes go into the services, and the
// real token checker goes into the guard. Everything is built the first time it is needed (never on import), and
// reused after that. Tests replace this whole file with in-memory parts (see tests/helpers/apiHarness.ts).

export interface Services {
  game: GameService;
}

let guard: AuthGuard | undefined;
let limiter: RateLimiter | undefined;
let services: Services | undefined;

export function getGuard(): AuthGuard {
  return (guard ??= new AuthGuard(new AdminTokenVerifier(getAdminAuth())));
}

export function getLimiter(): RateLimiter {
  return (limiter ??= new RateLimiter(new FirestoreRateLimitRepository(getAdminFirestore())));
}

export function getServices(): Services {
  if (!services) {
    const db = getAdminFirestore();
    const games = new FirestoreGameRepository(db);
    const events = new FirestoreEventRepository(db);
    const countries = new FirestoreCountryRepository(db);
    const gemini = geminiFromEnv(process.env); // the only place the key and model are read; missing = template lines only
    // Each owner may use RATE_AI_DAILY Gemini calls a day; past that, template lines. The counter fails open (the per-game and per-minute caps still hold).
    const writer = new CommentaryService({ events, gemini, dailyCap: async (uid) => (await getLimiter().check(RATE_AI_DAILY, uid)).allowed });
    // The lines are written after the answer has gone out (next/server `after`), so a slow Gemini never holds a move up.
    const commentary = new PlanningCommentaryHook((gameId, jobs, ownerUid) => {
      try {
        after(() => writer.run(gameId, jobs, ownerUid));
      } catch {
        void writer.run(gameId, jobs, ownerUid); // not inside a request (never expected): still never blocks
      }
    }, gemini !== undefined);
    services = { game: new GameService({ games, events, countries, commentary }) };
  }
  return services;
}
