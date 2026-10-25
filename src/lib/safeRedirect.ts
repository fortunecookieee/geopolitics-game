const DUMMY_ORIGIN = "http://same-site.invalid";

/**
 * Where to send the person after they log in or sign up, from the `?next=` value in the address.
 * Only a path on THIS site is accepted. Anything that could lead elsewhere ("//evil.com", "/\\evil.com",
 * "https://evil.com", encoded tricks) or back to the log-in or sign-up pages (a loop) becomes `fallback`.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/"): string {
  if (typeof raw !== "string" || raw.trim() === "" || raw.length > 2000) return fallback;
  const value = raw.trim();
  if (!value.startsWith("/")) return fallback;
  let url: URL;
  try {
    url = new URL(value, DUMMY_ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== DUMMY_ORIGIN) return fallback;
  if (/^\/(login|signup)(\/|$)/.test(url.pathname)) return fallback;
  // Also look at the address after one round of decoding, in case something downstream decodes it ("/%2F%2Fevil.com").
  try {
    const decoded = new URL(decodeURIComponent(url.pathname), DUMMY_ORIGIN);
    if (decoded.origin !== DUMMY_ORIGIN) return fallback;
  } catch {
    return fallback;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
