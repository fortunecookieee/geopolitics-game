const PLACEHOLDER = "[hidden]";

/**
 * Removes secrets from text before it is shown or thrown. Hides each given secret (also in its
 * "\n"-escaped form, and line by line, so a private key never leaks in pieces) and any long
 * key-like run of letters and digits.
 */
export function redact(text: string, secrets: readonly string[] = []): string {
  let result = text;
  for (const secret of secrets) {
    if (!secret) continue;
    const pieces = [secret, secret.replace(/\n/g, "\\n"), ...secret.split(/\r?\n|\\n/).filter((line) => line.length >= 12)];
    for (const piece of pieces) result = result.split(piece).join(PLACEHOLDER);
  }
  return result.replace(/-----BEGIN [A-Z ]+-----/g, PLACEHOLDER).replace(/[A-Za-z0-9+/=_-]{40,}/g, PLACEHOLDER);
}
