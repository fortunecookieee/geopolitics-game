"use client";

import { TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { DISPLAY_NAME_MAX, PASSWORD_MIN, PUBLIC_NAME_NOTICE, firstErrorPerField, signUpFormSchema } from "@/lib/authSchemas";
import { safeNextPath } from "@/lib/safeRedirect";
import { useAuth } from "./AuthProvider";
import { Field } from "./FormParts";
import { useFormSession } from "./useFormSession";

type Values = { displayName: string; email: string; password: string; confirmPassword: string };
const ORDER: (keyof Values)[] = ["displayName", "email", "password", "confirmPassword"];

export function SignUpForm() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const { getService } = useAuth();
  const base = useId();
  const id = (name: string) => `${base}-${name}`;

  const [values, setValues] = useState<Values>({ displayName: "", email: "", password: "", confirmPassword: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);
  const triedOnce = useRef(false);

  const submit = useFormSession(
    () => {
      setValues({ displayName: "", email: "", password: "", confirmPassword: "" });
      setErrors({});
      setFormError(null);
      setPending(false);
      setShowPasswords(false);
      triedOnce.current = false;
    },
    (message) => {
      setFormError(message);
      setPending(false);
    },
  );

  function check(candidate: Values): Record<string, string> {
    const parsed = signUpFormSchema.safeParse(candidate);
    return parsed.success ? {} : firstErrorPerField(parsed.error);
  }

  function update(name: keyof Values) {
    return (event: ChangeEvent<HTMLInputElement>) => {
      const candidate = { ...values, [name]: event.target.value };
      setValues(candidate);
      if (triedOnce.current) setErrors(check(candidate)); // once they have tried, keep the messages up to date as they type
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    triedOnce.current = true;
    setFormError(null);

    const parsed = signUpFormSchema.safeParse(values);
    const found = parsed.success ? {} : firstErrorPerField(parsed.error);
    setErrors(found);
    const firstBad = ORDER.find((name) => found[name]);
    if (!parsed.success || firstBad) {
      if (firstBad) document.getElementById(id(firstBad))?.focus();
      return;
    }

    setPending(true);
    const { displayName, email, password } = parsed.data; // the checked, trimmed values
    await submit(() => getService().signUp({ displayName, email, password }), () => router.replace(next));
  }

  const toggle = (
    <button
      type="button"
      className="t-small font-medium text-phosphor underline-offset-4 hover:underline"
      aria-pressed={showPasswords}
      aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
      onClick={() => setShowPasswords((v) => !v)}
    >
      {showPasswords ? "Hide" : "Show"}
    </button>
  );
  const passwordType = showPasswords ? "text" : "password";

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5" aria-busy={pending}>
      <Field
        id={id("displayName")}
        label="Display name"
        value={values.displayName}
        onChange={update("displayName")}
        error={errors.displayName}
        hint={PUBLIC_NAME_NOTICE}
        autoComplete="nickname"
        maxLength={DISPLAY_NAME_MAX * 2}
        disabled={pending}
      />
      <Field
        id={id("email")}
        label="Email"
        type="email"
        value={values.email}
        onChange={update("email")}
        error={errors.email}
        hint="Used only to log in. It is never shown to anyone."
        autoComplete="email"
        inputMode="email"
        disabled={pending}
      />
      <Field
        id={id("password")}
        label="Password"
        type={passwordType}
        value={values.password}
        onChange={update("password")}
        error={errors.password}
        hint={`At least ${PASSWORD_MIN} characters.`}
        autoComplete="new-password"
        action={toggle}
        disabled={pending}
      />
      <Field
        id={id("confirmPassword")}
        label="Confirm password"
        type={passwordType}
        value={values.confirmPassword}
        onChange={update("confirmPassword")}
        error={errors.confirmPassword}
        autoComplete="new-password"
        disabled={pending}
      />

      {formError ? (
        <p role="alert" className="cut-sm flex items-start gap-2 px-3 py-2 text-sm text-danger [--cut-border:var(--danger)] [--cut-fill:var(--surface-2)]">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>{formError}</span>
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>

      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link className="font-medium text-phosphor underline underline-offset-4" href={next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`}>
          Log in
        </Link>
      </p>
    </form>
  );
}
