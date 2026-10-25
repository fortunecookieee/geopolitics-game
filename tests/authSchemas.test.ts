import { describe, expect, it } from "vitest";
import {
  DISPLAY_NAME_MAX,
  FALLBACK_DISPLAY_NAME,
  PASSWORD_MAX,
  PASSWORD_MIN,
  PUBLIC_NAME_NOTICE,
  displayNameSchema,
  emailSchema,
  firstErrorPerField,
  logInSchema,
  newPasswordSchema,
  sanitizeDisplayName,
  signUpFormSchema,
  signUpInputSchema,
} from "@/lib/authSchemas";

const valid = { displayName: "Ada L.", email: "ada@example.com", password: "correct horse", confirmPassword: "correct horse" };
const messages = (result: { success: boolean; error?: { issues: { message: string }[] } }) => result.error?.issues.map((i) => i.message) ?? [];

describe("display name", () => {
  it("accepts 1 to 40 characters and trims the spaces around them", () => {
    expect(displayNameSchema.parse("  Ada L.  ")).toBe("Ada L.");
    expect(displayNameSchema.parse("A")).toBe("A");
    expect(displayNameSchema.parse("x".repeat(DISPLAY_NAME_MAX))).toHaveLength(DISPLAY_NAME_MAX);
    expect(displayNameSchema.parse("Zoë Müller-O'Brien 李雷")).toBe("Zoë Müller-O'Brien 李雷");
  });

  it("refuses empty, blank, too long, control characters, and anything containing @", () => {
    expect(messages(displayNameSchema.safeParse(""))).toEqual(["Choose a display name."]);
    expect(messages(displayNameSchema.safeParse("    "))).toEqual(["Choose a display name."]);
    expect(messages(displayNameSchema.safeParse("x".repeat(41)))).toEqual([`Use at most ${DISPLAY_NAME_MAX} characters.`]);
    expect(messages(displayNameSchema.safeParse("bad\u0000name"))).toEqual(["Use only letters, numbers, spaces and ordinary punctuation."]);
    expect(messages(displayNameSchema.safeParse("line\nbreak"))).toEqual(["Use only letters, numbers, spaces and ordinary punctuation."]);
    expect(messages(displayNameSchema.safeParse("ada@example.com"))).toEqual(["Display names are public, so they can't contain @ (it might be an email address)."]);
    expect(displayNameSchema.safeParse(42).success).toBe(false);
    expect(displayNameSchema.safeParse(undefined).success).toBe(false);
  });

  it("is the same rule the Firestore profile rules use (1 to 40 characters)", () => {
    expect(DISPLAY_NAME_MAX).toBe(40);
  });
});

describe("email", () => {
  it("accepts an ordinary address, trimmed", () => {
    expect(emailSchema.parse("  ada@example.com ")).toBe("ada@example.com");
  });

  it("refuses empty, malformed and over-long addresses with a friendly message", () => {
    expect(messages(emailSchema.safeParse(""))).toEqual(["Enter your email address."]);
    for (const bad of ["ada", "ada@", "@example.com", "ada@example", "a b@example.com", "ada@@example.com"]) {
      expect(messages(emailSchema.safeParse(bad)), bad).toEqual(["Enter a valid email address, like name@example.com."]);
    }
    expect(messages(emailSchema.safeParse(`${"a".repeat(250)}@example.com`))).toEqual(["That email address is too long."]);
  });
});

describe("password", () => {
  it("needs 8 to 128 characters, with no other rule, and is never trimmed", () => {
    expect(newPasswordSchema.parse("12345678")).toBe("12345678");
    expect(newPasswordSchema.parse("  spaces kept  ")).toBe("  spaces kept  ");
    expect(newPasswordSchema.parse("x".repeat(PASSWORD_MAX))).toHaveLength(PASSWORD_MAX);
    expect(messages(newPasswordSchema.safeParse("1234567"))).toEqual([`Use at least ${PASSWORD_MIN} characters.`]);
    expect(messages(newPasswordSchema.safeParse("x".repeat(PASSWORD_MAX + 1)))).toEqual([`Use at most ${PASSWORD_MAX} characters.`]);
    expect(PASSWORD_MIN).toBe(8);
  });
});

describe("the sign-up form", () => {
  it("accepts a good form, and trims the name and email", () => {
    const parsed = signUpFormSchema.parse({ ...valid, displayName: "  Ada L. ", email: " ada@example.com " });
    expect(parsed).toMatchObject({ displayName: "Ada L.", email: "ada@example.com" });
  });

  it("names the field that is wrong, one message per field", () => {
    const result = signUpFormSchema.safeParse({ displayName: "", email: "nope", password: "short", confirmPassword: "different" });
    expect(result.success).toBe(false);
    expect(firstErrorPerField(result.error!)).toEqual({
      displayName: "Choose a display name.",
      email: "Enter a valid email address, like name@example.com.",
      password: `Use at least ${PASSWORD_MIN} characters.`,
      confirmPassword: "The two passwords don't match.", // "short" and "different" really do not match, and the form says so too
    });
  });

  it("checks that the two passwords match, and reports it on the second box", () => {
    const result = signUpFormSchema.safeParse({ ...valid, confirmPassword: "correct horsE" });
    expect(firstErrorPerField(result.error!)).toEqual({ confirmPassword: "The two passwords don't match." });
  });

  it("the sign-up input (what the service gets) has no confirm box and still enforces everything", () => {
    expect(signUpInputSchema.safeParse({ displayName: "Ada", email: "ada@example.com", password: "12345678" }).success).toBe(true);
    expect(signUpInputSchema.safeParse({ displayName: "ada@x.com", email: "ada@example.com", password: "12345678" }).success).toBe(false);
  });
});

describe("log-in form", () => {
  it("only asks for an email in the right shape and a password that is not empty (older, shorter passwords still work)", () => {
    expect(logInSchema.safeParse({ email: "ada@example.com", password: "x" }).success).toBe(true);
    expect(firstErrorPerField(logInSchema.safeParse({ email: "", password: "" }).error!)).toEqual({
      email: "Enter your email address.",
      password: "Enter your password.",
    });
  });
});

describe("sanitizeDisplayName (what the server publishes, whatever the token carried)", () => {
  it("keeps a valid name, trimmed", () => {
    expect(sanitizeDisplayName("  Ada L. ")).toBe("Ada L.");
  });

  it("falls back to 'Player' for anything invalid, and NEVER to an email", () => {
    expect(FALLBACK_DISPLAY_NAME).toBe("Player");
    for (const raw of [undefined, null, "", "   ", 7, {}, [], "x".repeat(41), "evil\u0007bell", "ada@example.com", "contact me: a@b.c"]) {
      expect(sanitizeDisplayName(raw), JSON.stringify(raw)).toBe("Player");
    }
  });
});

describe("the public-name notice", () => {
  it("says the name is public, and warns about real names and emails", () => {
    expect(PUBLIC_NAME_NOTICE).toMatch(/shown publicly/);
    expect(PUBLIC_NAME_NOTICE).toMatch(/anyone who has the game link/);
    expect(PUBLIC_NAME_NOTICE).toMatch(/real full name/);
    expect(PUBLIC_NAME_NOTICE).toMatch(/email address/);
  });
});
