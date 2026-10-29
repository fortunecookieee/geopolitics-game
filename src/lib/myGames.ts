// The "My games" list (task 8.4). It only reads what GET /api/games sends; the server decides what is on the list.
import { call, fetchGame, postMove, type Result } from "@/lib/board";

/** The most unfinished games one person may have (the same number as MAX_IN_PROGRESS_GAMES on the server; a test keeps them equal). */
export const UNFINISHED_LIMIT = 10;

export interface MyGame {
  id: string;
  humanCountryCode: string;
  humanCountryName: string;
  difficulty: "easy" | "normal" | "hard" | null;
  status: "in_progress" | "won" | "lost";
  round: number;
  isYourTurn: boolean;
  /** The owner resigned this campaign (it is finished and counted as lost). */
  resigned: boolean;
  /** Still in progress, but no move for 30 days: it no longer counts towards the limit (the server works this out). */
  abandoned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StatusFilter = "all" | "in_progress" | "finished";
export type SortOrder = "newest" | "oldest";

export const FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "in_progress", label: "In progress" },
  { value: "finished", label: "Finished" },
];

export const STATUS_LABEL: Record<MyGame["status"], string> = { in_progress: "IN PROGRESS", won: "WON", lost: "LOST" };

/** The status word shown for a campaign: RESIGNED instead of LOST when the owner gave it up. */
export const statusLabel = (g: Pick<MyGame, "status" | "resigned"> & { abandoned?: boolean }) => (g.resigned ? "RESIGNED" : g.abandoned ? "ABANDONED" : STATUS_LABEL[g.status]);

export const isFinished = (g: Pick<MyGame, "status">) => g.status !== "in_progress";

/** The unfinished games that count towards the limit (abandoned ones do not); the number is shown against it. */
export const unfinishedCount = (games: readonly MyGame[]) => games.filter((g) => !isFinished(g) && !g.abandoned).length;

export function applyFilter(games: readonly MyGame[], filter: StatusFilter): MyGame[] {
  if (filter === "in_progress") return games.filter((g) => !isFinished(g));
  if (filter === "finished") return games.filter(isFinished);
  return [...games];
}

export const actionOf = (g: Pick<MyGame, "id" | "status">) =>
  isFinished(g)
    ? { label: "View result", href: `/games/${encodeURIComponent(g.id)}/victory` }
    : { label: "Resume", href: `/games/${encodeURIComponent(g.id)}` };

/** "JUST NOW", "5 MIN AGO", "3 H AGO", "YESTERDAY", "4 DAYS AGO", or the date for anything older than 30 days. `now` is passed in so it is testable. */
export function lastPlayedText(iso: string, now: number): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return "UNKNOWN";
  const minutes = Math.floor(Math.max(0, now - then) / 60000);
  if (minutes < 1) return "JUST NOW";
  if (minutes < 60) return `${minutes} MIN AGO`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} H AGO`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "YESTERDAY";
  if (days <= 30) return `${days} DAYS AGO`;
  return new Date(then).toISOString().slice(0, 10);
}

export const difficultyText = (d: MyGame["difficulty"]) => (d ? d.toUpperCase() : "—");

export const limitText = (unfinished: number) => `${unfinished} OF ${UNFINISHED_LIMIT} CAMPAIGNS IN PROGRESS`;

/** The address for the list: the search and the sort go to the server; the status filter is applied here (FINISHED is two statuses). */
export function listUrl(search: string, sort: SortOrder): string {
  const q = new URLSearchParams();
  if (search.trim()) q.set("search", search.trim());
  q.set("sort", sort);
  return `/api/games?${q.toString()}`;
}

const readGame = (g: unknown): MyGame | null => {
  if (typeof g !== "object" || g === null) return null;
  const r = g as Record<string, unknown>;
  const status = r.status;
  if (typeof r.id !== "string" || typeof r.humanCountryName !== "string" || (status !== "in_progress" && status !== "won" && status !== "lost")) return null;
  const difficulty = r.difficulty === "easy" || r.difficulty === "normal" || r.difficulty === "hard" ? r.difficulty : null;
  return {
    id: r.id,
    humanCountryCode: typeof r.humanCountryCode === "string" ? r.humanCountryCode : "XX",
    humanCountryName: r.humanCountryName,
    difficulty,
    status,
    round: typeof r.round === "number" ? r.round : 1,
    isYourTurn: r.isYourTurn === true,
    abandoned: r.abandoned === true,
    resigned: typeof r.result === "object" && r.result !== null && (r.result as { resigned?: unknown }).resigned === true,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
    updatedAt: typeof r.updatedAt === "string" ? r.updatedAt : "",
  };
};

export const fetchMyGames = (token: string, search: string, sort: SortOrder, f: typeof fetch = fetch): Promise<Result<MyGame[]>> =>
  call<MyGame[]>(f, listUrl(search, sort), { headers: { Authorization: `Bearer ${token}` } }, (b) =>
    Array.isArray(b.games) ? (b.games as unknown[]).flatMap((g) => readGame(g) ?? []) : null,
  );

/**
 * Resigns a campaign from the list. The list does not hold the game's revision, so the current one is read first and sent
 * with the request; the server still checks it, checks the owner, and decides everything.
 */
export async function resignFromList(id: string, token: string, f: typeof fetch = fetch): Promise<Result<true>> {
  const current = await fetchGame(id, f);
  if (!current.ok) return current;
  const done = await postMove(id, "resign", token, { revision: current.value.revision }, f);
  return done.ok ? { ok: true, value: true } : done;
}
