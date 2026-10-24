import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

// Helpers for the architecture tests: read the source files, see what each one imports, and follow the
// imports to find everything a file can reach.

export const SRC = resolve(__dirname, "../../src");
export const read = (file: string) => readFileSync(file, "utf8");

export function sourceFiles(dir: string = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

export function importsOf(source: string): string[] {
  const found = new Set<string>();
  for (const m of source.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
    found.add(m[1] ?? m[2] ?? m[3]);
  }
  return [...found];
}

export function resolveLocal(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? join(SRC, specifier.slice(2))
    : specifier.startsWith(".")
      ? resolve(dirname(from), specifier)
      : null;
  if (!base) return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Every project file reachable from `entry`, and every outside package it (indirectly) imports. */
export function closure(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    for (const specifier of importsOf(read(file))) {
      const local = resolveLocal(file, specifier);
      if (local) visit(local);
      else if (!specifier.startsWith(".") && !specifier.startsWith("@/")) packages.add(specifier);
    }
  };
  visit(entry);
  return { files: [...files], packages: [...packages] };
}

/** "lib/firebase.admin.ts": a path inside src, for readable test messages. */
export const rel = (file: string) => file.slice(SRC.length + 1);
export const names = (files: string[]) => files.map(rel);

/** The project files (inside src) that a file imports directly. */
export function localImportsOf(file: string): string[] {
  return importsOf(read(file)).flatMap((s) => {
    const local = resolveLocal(file, s);
    return local ? [local] : [];
  });
}

/** The source with // and /* *\/ comments removed, so a check looks at code only. */
export function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}
