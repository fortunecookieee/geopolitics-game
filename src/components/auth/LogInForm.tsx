"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { firstErrorPerField, logInSchema } from "@/lib/authSchemas";
import { safeNextPath } from "@/lib/safeRedirect";
import { useAuth } from "./AuthProvider";
import { Field } from "./FormParts";
import { useFormSession } from "./useFormSession";

type Values = { email: string; password: string };

export function LogInForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const { getService } = useAuth();
  const base = useId();
  const id = (name: string) => `${base}-${name}`;

  const [values, setValues] = useState<Values>({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const triedOnce = useRef(false);

  const submit = useFormSession(
    () => {
      setValues({ email: "", password: "" });
      setErrors({});
      setFormError(null);
      setPending(false);
      setShowPassword(false);
      triedOnce.current = false;
    },
    (message) => {
      setFormError(message);
      setPending(false);
    },
  );

  function check(candidate: Values): Record<string, string> {
    const parsed = logInSchema.safeParse(candidate);
    return parsed.success ? {} : firstErrorPerField(parsed.error);
  }

  function update(name: keyof Values) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const candidate = { ...values, [name]: event.target.value };
      setValues(candidate);
      if (triedOnce.current) setErrors(check(candidate));
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    triedOnce.current = true;
    setFormError(null);

    const parsed = logInSchema.safeParse(values);
    const found = parsed.success ? {} : firstErrorPerField(parsed.error);
    setErrors(found);
    const firstBad = (["email", "password"] as const).find((name) => found[name]);
    if (!parsed.success || firstBad) {
      if (firstBad) document.getElementById(id(firstBad))?.focus();
      return;
    }

    setPending(true);
    await submit(() => getService().logIn(parsed.data), () => router.replace(next));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5" aria-busy={pending}>
      <Field
        id={id("email")}
        label="Email"
        type="email"
        value={values.email}
        onChange={update("email")}
        error={errors.email}
        autoComplete="email"
        inputMode="email"
        disabled={pending}
      />
      <Field
        id={id("password")}
        label="Password"
        type={showPassword ? "text" : "password"}
        value={values.password}
        onChange={update("password")}
        error={errors.password}
        autoComplete="current-password"
        disabled={pending}
        action={
          <button
            type="button"
            className="t-small font-medium text-phosphor underline-offset-4 hover:underline"
            aria-pressed={showPassword}
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        }
      />

      {formError ? (
        <p role="alert" className="cut-sm flex items-start gap-2 px-3 py-2 text-sm text-danger [--cut-border:var(--danger)] [--cut-fill:var(--surface-2)]">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{formError}</span>
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Logging in…" : "Log in"}
      </Button>

      <p className="text-sm text-muted-foreground">
        New here?{" "}
        <Link className="font-medium text-phosphor underline underline-offset-4" href={next === "/" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`}>
          Create an account
        </Link>
      </p>
    </form>
  );
}
