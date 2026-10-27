"use client";

import { useEffect, useId, useRef, useState } from "react";
import { HeaderLink, headerText } from "@/components/header/HeaderLink";
import { SoundToggle } from "@/components/SoundToggle";
import { cn } from "cn";

/**
 * Phones only (DESIGN.md 9.8b): a MENU text button that opens a full-width panel with HOW IT WORKS and the SOUND switch
 * (Log in and Sign up stay visible in the header's second row). Each item is at least 48px tall. It closes with Esc, a
 * tap outside, or choosing a link; while it is open, Tab stays inside it (the MENU button and the panel).
 */
export function PhoneMenu({ onHowItWorks }: { onHowItWorks: (e: React.MouseEvent) => void }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const focusables = () => Array.from(root.current?.querySelectorAll<HTMLElement>("button, a[href]") ?? []);
    focusables()[1]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        button.current?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div ref={root} className="md:hidden">
      <span className="cut-host">
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
          className={headerText}
        >
          {open ? "Close" : "Menu"}
        </button>
      </span>
      {open ? (
        <nav
          id={panelId}
          aria-label="Menu"
          className="absolute inset-x-0 top-full z-50 flex flex-col gap-2 border-b border-line-strong bg-surface-1 px-4 py-3"
        >
          <HeaderLink
            href="/#how-it-works"
            className="min-h-12 w-full justify-start"
            onClick={(e) => {
              onHowItWorks(e);
              setOpen(false);
            }}
          >
            How it works
          </HeaderLink>
          <SoundToggle className={cn("min-h-12 w-full justify-start")} />
        </nav>
      ) : null}
    </div>
  );
}
