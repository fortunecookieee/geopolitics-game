import { Activity, Suspense, useEffect, useState, type ReactNode } from "react";
import { AuthNav } from "@/components/auth/AuthNav";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { LogInForm } from "@/components/auth/LogInForm";
import { SignUpForm } from "@/components/auth/SignUpForm";
import type { AuthService } from "@/lib/auth.client";

/**
 * A tiny stand-in for how this project's Next.js behaves (it has `cacheComponents: true`): when you leave a page it is
 * NOT unmounted. It is hidden with React's <Activity> and kept, state and all, and shown again when you come back.
 * The layout (provider and account strip) stays put. Tests drive the navigation through `nav`.
 */
export const nav = { go: (path: string): void => void path, back: (): void => {}, search: "" };

const PAGES: Record<string, ReactNode> = {
  "/": <main>Home page</main>,
  "/login": (
    <main>
      <h1>Log in</h1>
      <Suspense fallback={<p>Loading the form…</p>}>
        <LogInForm />
      </Suspense>
    </main>
  ),
  "/signup": (
    <main>
      <h1>Create your account</h1>
      <Suspense fallback={<p>Loading the form…</p>}>
        <SignUpForm />
      </Suspense>
    </main>
  ),
};

export function NextLikeApp({ service, start = "/login" }: { service: AuthService; start?: string }) {
  const [history, setHistory] = useState<string[]>([start]);
  const current = history[history.length - 1];

  useEffect(() => {
    nav.go = (target) => setHistory((h) => [...h, target.split("?")[0]]);
    nav.back = () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h));
  }, []);

  const visited = [...new Set(history)]; // a page is only created the first time it is visited
  return (
    <AuthProvider service={service}>
      <header>
        <AuthNav />
      </header>
      {visited.map((path) => (
        <Activity key={path} mode={path === current ? "visible" : "hidden"}>
          {PAGES[path]}
        </Activity>
      ))}
    </AuthProvider>
  );
}
