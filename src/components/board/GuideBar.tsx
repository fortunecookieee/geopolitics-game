import { Fragment } from "react";
import { STEPS, type StepId } from "@/lib/gameGuide";

/** The one sentence above the board that always says the current step and what to do (text from `whatNow`, gameGuide.ts). */
export function WhatNow({ text }: { text: string }) {
  return (
    <p data-testid="what-now" role="status" aria-live="polite" className="border-l-2 border-l-phosphor pl-3 font-mono text-sm leading-snug text-text md:text-base">
      <span className="t-micro mr-2 font-semibold uppercase tracking-[0.08em] text-orange">What now?</span>
      {text}
    </p>
  );
}

/** Reinforce > Attack > Move. The current step is lit (and marked with ▶ and aria-current); the others are dim. None is lit while rivals play. */
export function PhaseTracker({ step }: { step: StepId | null }) {
  return (
    <ol aria-label="Turn steps" data-testid="phase-tracker" className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs uppercase tracking-[0.08em]">
      {STEPS.map((s, i) => {
        const lit = s.id === step;
        return (
          <Fragment key={s.id}>
            <li
              data-step={s.id}
              data-lit={lit ? "true" : "false"}
              aria-current={lit ? "step" : undefined}
              className={`border-b-2 pb-0.5 ${lit ? "border-b-phosphor font-semibold text-text" : "border-b-transparent text-muted-foreground opacity-50"}`}
            >
              {lit ? "▶ " : ""}
              {s.label}
            </li>
            {i < STEPS.length - 1 ? (
              <li aria-hidden="true" className="text-muted-foreground opacity-50">
                &gt;
              </li>
            ) : null}
          </Fragment>
        );
      })}
    </ol>
  );
}
