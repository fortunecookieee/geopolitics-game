// The victory card (DESIGN.md 9.46): the plain pieces the card and its dialog need. No hex colours may sit in a component, so the
// plate's tint lives here; every other colour is a local variable in VictoryCard.css.
import qrcode from "qrcode-generator";

/** The warm light grey the metal plate is tinted with (a test checks it against the owner colours). */
export const CARD_TINT = "#d9d5cc";

/** The address a scan or a copied link opens: this game's public result page (the spectator feature needs no sign-in). */
export const resultUrl = (origin: string, gameId: string): string => `${origin}/games/${encodeURIComponent(gameId)}/victory`;

/** A short, readable game id for the card. */
export const shortId = (gameId: string): string => gameId.slice(0, 8).toUpperCase();

/** localStorage key that remembers the card was shown for a game. */
export const seenKey = (gameId: string): string => `geodominion:victory-card:v1:${gameId}`;

const memory: string[] = []; // used when localStorage throws (private window, blocked site data)
export function hasSeenCard(gameId: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(gameId)) === "1";
  } catch {
    return memory.includes(gameId);
  }
}
export function markCardSeen(gameId: string): void {
  try {
    window.localStorage.setItem(seenKey(gameId), "1");
  } catch {
    if (!memory.includes(gameId)) memory.push(gameId);
  }
}

export const QUIET_ZONE = 4;

/** The QR code of `text` as rows of booleans (true = dark module), error correction M, with no quiet zone. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/** One SVG path for all the dark modules, shifted in by the quiet zone; `size` is the width of the whole square in modules. */
export function qrPath(matrix: boolean[][]): { d: string; size: number } {
  let d = "";
  matrix.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      if (!row[c]) {
        c += 1;
        continue;
      }
      let run = 0;
      while (c + run < row.length && row[c + run]) run += 1;
      d += `M${c + QUIET_ZONE} ${r + QUIET_ZONE}h${run}v1h-${run}z`;
      c += run;
    }
  });
  return { d, size: matrix.length + QUIET_ZONE * 2 };
}
