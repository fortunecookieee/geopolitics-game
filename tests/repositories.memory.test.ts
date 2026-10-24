import { InMemoryCountryRepository, InMemoryEventRepository, InMemoryGameRepository, InMemoryStore } from "@/data/memory";
import { eventId } from "@/domain/ports";
import { describeRepositoryContract } from "./contract/repositoryContract";
import { ManualClock, type RepositoryHarness } from "./contract/harness";

// The shared repository contract, run against the in-memory fakes. Fast; needs nothing installed.
// The same tests run against real Firestore (the emulator) with `npm run test:emulator`.

describeRepositoryContract(async (): Promise<RepositoryHarness> => {
  const store = new InMemoryStore();
  const clock = new ManualClock();
  const harness: RepositoryHarness = {
    games: new InMemoryGameRepository(store, { clock: clock.now }),
    events: new InMemoryEventRepository(store),
    countries: new InMemoryCountryRepository([]),
    clock,
    async seedCountries(records) {
      harness.countries = new InMemoryCountryRepository(records);
    },
    async plantStrayEvent(gameId, seq) {
      const events = store.events.get(gameId) ?? new Map();
      events.set(seq, { seq, type: "turn_ended", round: 1, actorId: null, payload: { stray: true }, createdAt: clock.now() });
      store.events.set(gameId, events);
    },
    async corruptSnapshot(gameId) {
      store.games.get(gameId)!.snapshot.round = 0;
    },
    async rawEventIds(gameId) {
      return [...(store.events.get(gameId)?.keys() ?? [])].sort((a, b) => a - b).map(eventId);
    },
    async dispose() {},
  };
  return harness;
});
