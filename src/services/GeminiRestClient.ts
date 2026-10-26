import { GeminiQuotaError, type GeminiClient } from "./CommentaryService";

// The only code that talks to Google, and the only code that holds the key. Plain `fetch` to the REST endpoint, so no
// package is needed. The key goes in a header (never in the address, which could end up in logs) and is never logged.
// The model name is a setting (GEMINI_MODEL), never written in the code.

const BASE = "https://generativelanguage.googleapis.com/v1beta";
/** Enough for two sentences even if the model spends some of the allowance thinking; the text is cut to size anyway. */
const MAX_OUTPUT_TOKENS = 400;

export class GeminiRestClient implements GeminiClient {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async generate(prompt: { system: string; user: string }, signal: AbortSignal): Promise<string> {
    const response = await this.fetchFn(`${BASE}/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: prompt.system }] },
        contents: [{ role: "user", parts: [{ text: prompt.user }] }],
        generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: 0.9 },
      }),
      signal,
    });
    if (response.status === 429) throw new GeminiQuotaError();
    if (!response.ok) throw new Error(`Gemini answered ${response.status}`); // the body is not read into the message
    const json = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: unknown }[] } }[];
      promptFeedback?: { blockReason?: unknown };
    };
    if (json.promptFeedback?.blockReason) throw new Error("Gemini blocked the prompt");
    const text = (json.candidates?.[0]?.content?.parts ?? []).map((p) => (typeof p.text === "string" ? p.text : "")).join("");
    if (!text.trim()) throw new Error("Gemini gave no text");
    return text;
  }
}

/** Builds the real client from the two settings, or returns undefined when either is missing (template lines only). */
export function geminiFromEnv(env: Record<string, string | undefined>, fetchFn?: typeof fetch): GeminiRestClient | undefined {
  const key = env.GEMINI_API_KEY?.trim();
  const model = env.GEMINI_MODEL?.trim();
  return key && model ? new GeminiRestClient(key, model, fetchFn) : undefined;
}
