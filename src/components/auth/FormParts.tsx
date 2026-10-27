import { TriangleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** A label, a box, an optional hint and an error message, wired together so screen readers announce them. */
export function Field({
  id,
  label,
  error,
  hint,
  action,
  ...inputProps
}: {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  /** Something small beside the label, such as a show/hide button. */
  action?: ReactNode;
} & Omit<ComponentProps<"input">, "id" | "aria-invalid" | "aria-describedby">) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {action}
      </div>
      <Input id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...inputProps} />
      {hint ? (
        <p id={hintId} className="t-small text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="t-small flex items-start gap-2 text-danger">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}

/** What a form shows while the page is still working out the `?next=` address. */
export function FormFallback() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3" role="status">
      <span className="sr-only">Loading the form…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-14 animate-pulse bg-surface-2" />
      ))}
    </div>
  );
}
