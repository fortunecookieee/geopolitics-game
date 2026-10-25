"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { friendlyAuthMessage, TOO_SLOW_MESSAGE } from "@/lib/authErrors";

export const SUBMIT_TIME_LIMIT_MS = 15_000;

/**
 * Keeps a log-in or sign-up form from ever sticking or leaking.
 * - Next.js hides a page you leave instead of closing it, so the form (typed password and all) is still there when you
 *   come back. `reset` is therefore run whenever the form is hidden or closed, and when the browser restores the page
 *   from its back/forward cache.
 * - Each submit is one "attempt". Anything that finishes after the form was reset, or after the time limit, is ignored.
 * - If nothing answers within 15 seconds the form is released and says so.
 */
export function useFormSession(reset: () => void, onFail: (message: string) => void) {
  const attempt = useRef(0);
  const latest = useRef({ reset, onFail });
  useLayoutEffect(() => {
    latest.current = { reset, onFail };
  });

  useLayoutEffect(() => {
    const clear = () => {
      attempt.current += 1;
      latest.current.reset();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) clear();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      clear(); // runs when the form is hidden or closed
    };
  }, []);

  return useCallback(async (task: () => Promise<unknown>, onSuccess: () => void) => {
    const mine = (attempt.current += 1);
    const current = () => attempt.current === mine;
    const timer = setTimeout(() => {
      if (!current()) return;
      attempt.current += 1;
      latest.current.onFail(TOO_SLOW_MESSAGE);
    }, SUBMIT_TIME_LIMIT_MS);
    try {
      await task();
      if (!current()) return;
      attempt.current += 1;
      latest.current.reset(); // leave the submitting state and empty every field before moving on
      onSuccess();
    } catch (error) {
      if (current()) latest.current.onFail(friendlyAuthMessage(error));
    } finally {
      clearTimeout(timer);
    }
  }, []);
}
