import { z } from "zod";

// The rules for the sign-up and log-in forms. Plain data and checks, so the browser forms and (in task 5.1)
// the server use exactly the same rules.

export const PASSWORD_MIN = 8; // Firebase's own minimum is 6
export const PASSWORD_MAX = 128;
export const DISPLAY_NAME_MAX = 40;
export const EMAIL_MAX = 254;

/** What a player sees under the display-name box. The name is public by design (see CLAUDE.md, privacy rules). */
export const PUBLIC_NAME_NOTICE =
  "Your display name is shown publicly on your games and in the event feed, to anyone who has the game link. " +
  "Don't use your real full name or your email address if you want to stay private.";

/** Used by the server when a user has no valid display name. Never the email. */
export const FALLBACK_DISPLAY_NAME = "Player";

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/;

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .max(EMAIL_MAX, "That email address is too long.")
  .pipe(z.email("Enter a valid email address, like name@example.com."));

/** Passwords are never trimmed or changed: what was typed is what is sent. */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Choose a display name.")
  .max(DISPLAY_NAME_MAX, `Use at most ${DISPLAY_NAME_MAX} characters.`)
  .refine((name) => !CONTROL_CHARACTERS.test(name), "Use only letters, numbers, spaces and ordinary punctuation.")
  .refine((name) => !name.includes("@"), "Display names are public, so they can't contain @ (it might be an email address).");

const signUpFields = {
  displayName: displayNameSchema,
  email: emailSchema,
  password: newPasswordSchema,
};

/** What the sign-up form checks (it also has a "type the password again" box). */
export const signUpFormSchema = z
  .object({ ...signUpFields, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "The two passwords don't match." });

/** What the sign-up service needs. */
export const signUpInputSchema = z.object(signUpFields);

/** Log-in does not apply the "at least 8" rule, so an older account with a shorter password can still get in. */
export const logInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`),
});

export type SignUpInput = z.infer<typeof signUpInputSchema>;
export type LogInInput = z.infer<typeof logInSchema>;

/** The first message for each field that failed, keyed by field name. */
export function firstErrorPerField(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    if (!(field in result)) result[field] = issue.message;
  }
  return result;
}

/**
 * The display name to publish for a user, from whatever the token carried. Anyone can set any name through
 * the Firebase library, so the server always re-checks it: a name that fails the rules (empty, too long, a
 * control character, an "@") becomes the fallback. It never becomes the email.
 */
export function sanitizeDisplayName(raw: unknown): string {
  const parsed = displayNameSchema.safeParse(raw);
  return parsed.success ? parsed.data : FALLBACK_DISPLAY_NAME;
}
