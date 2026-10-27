/**
 * The footer's build tag (DESIGN.md "Footer"). At build time next.config.ts copies only two values into the page: the
 * first 7 characters of Vercel's VERCEL_GIT_COMMIT_SHA (checked to be hex) and the build date. Nothing else from the
 * environment. Without the hash (local development) the tag says "BUILD LOCAL"; it is never made up.
 */
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

export function shortSha(raw: string | undefined): string {
  const sha = (raw ?? "").trim().slice(0, 7).toLowerCase();
  return /^[0-9a-f]{7}$/.test(sha) ? sha : "";
}

export function buildTag(sha: string | undefined, isoDate: string | undefined): string {
  const hash = shortSha(sha);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate ?? "");
  if (!hash || !m) return "BUILD LOCAL";
  return `BUILD ${hash} · ${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** The tag for this build (the two values are inlined by Next.js at build time). */
export const BUILD_TAG = buildTag(process.env.NEXT_PUBLIC_BUILD_SHA, process.env.NEXT_PUBLIC_BUILD_DATE);
