import type { ReactNode } from "react";
import { cn } from "cn";

/**
 * The main area of a short inner page (log in, sign up, the placeholder game page; DESIGN.md "Page layout").
 * It grows to fill the space between the header and the footer (`flex-1`, the page body is at least one screen tall),
 * so the footer always sits at the bottom, and from 768px up it centres its content in that space with at least 32px
 * above and below. On phones the content is top-aligned with normal padding, so the on-screen keyboard never hides the
 * submit button.
 */
export function CenteredMain({ children, width = "max-w-md" }: { children: ReactNode; width?: string }) {
  return (
    <main data-testid="centered-main" className="flex w-full flex-1 flex-col items-center justify-start px-4 py-8 md:justify-center md:px-6 md:py-12">
      <div className={cn("flex w-full min-w-0 flex-col gap-6", width)}>{children}</div>
    </main>
  );
}
