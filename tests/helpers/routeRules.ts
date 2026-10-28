import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { SRC, read, withoutComments } from "./importGraph";

// The rule for API routes that change things, as a function so it can be run on the real routes AND on made-up ones.
//
//  - Any route file that exports POST, PUT, PATCH or DELETE must use `withUser` (so only a proven user gets in).
//  - A mutating route inside a single game (a folder named "[id]" or any "[...]") must ALSO call `assertCanPlay`,
//    so only the owner, on their turn, in a game still in progress, gets in. (advance/ and resign/ use assertOwner instead.)
//  - Neither may be "used" only in a comment or a string.

const MUTATING = /export\s+(?:async\s+)?(?:function\s+(POST|PUT|PATCH|DELETE)\b|const\s+(POST|PUT|PATCH|DELETE)\b)|export\s*\{[^}]*\b(POST|PUT|PATCH|DELETE)\b[^}]*\}/;

export function routeProblems(path: string, source: string): string[] {
  const code = withoutComments(source).replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
  if (!MUTATING.test(code)) return [];
  const problems: string[] = [];
  if (!/\bwithUser\s*\(/.test(code)) problems.push(`${path} changes things but never calls withUser(...)`);
  if (/\[[^\]]+\]/.test(path)) {
    // The one exception: "advance" plays NPC turns, so it is allowed when it is NOT the human's turn. It still has to
    // prove the caller is the owner (assertOwner), and it must not use the exception for anything else.
    const isAdvance = /\[[^\]]+\][\\/](?:advance|resign)[\\/]route\.tsx?$/.test(path);
    const needed = isAdvance ? "assertOwner" : "assertCanPlay";
    if (!new RegExp(`\\b${needed}\\s*\\(`).test(code)) problems.push(`${path} changes a game but never calls ${needed}(...)`);
    if (!isAdvance && /\bassertOwner\s*\(/.test(code) && !/\bassertCanPlay\s*\(/.test(code)) problems.push(`${path} may only use assertOwner in advance/route.ts and resign/route.ts`);
  }
  return problems;
}

export function routeFiles(root: string = join(SRC, "app/api")): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return walk(full);
      return /^route\.(ts|tsx)$/.test(name) ? [full] : [];
    });
  try {
    return walk(root);
  } catch {
    return [];
  }
}

export function realRouteProblems(): string[] {
  return routeFiles().flatMap((file) => routeProblems(relative(SRC, file), read(file)));
}
