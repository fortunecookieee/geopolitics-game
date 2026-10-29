import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { applyHit, type RateDecision, type RateLimitRepository, type RateWindow } from "@/domain/ports";
import { COLLECTIONS } from "./paths";

/**
 * The rate-limit counters: one small document per key (`rateLimits/{key}`) holding `{ start, count }`. A counter is
 * read and rewritten in one transaction, so two requests at once cannot both slip under the limit. Old windows are
 * overwritten by the next request for the same key; nothing is ever deleted. The browser rules deny these documents.
 */
export class FirestoreRateLimitRepository implements RateLimitRepository {
  constructor(private readonly db: Firestore) {}

  async hit(key: string, limit: number, windowMs: number, now: number): Promise<RateDecision> {
    const ref = this.db.collection(COLLECTIONS.rateLimits).doc(key);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.data();
      const previous: RateWindow | null = snap.exists && typeof data?.start === "number" && typeof data?.count === "number" ? { start: data.start, count: data.count } : null;
      const { decision, next } = applyHit(previous, now, limit, windowMs);
      if (next) tx.set(ref, next);
      return decision;
    });
  }
}
