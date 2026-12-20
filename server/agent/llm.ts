// Optional AI models. Any OpenAI-compatible endpoint works: a local Ollama
// (free, private) or a hosted free tier. Vita runs fully without one.
import { setTimeout as delay } from "node:timers/promises";

export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }

export interface LlmProvider {
  name?: string;
  model: string;
  complete(messages: ChatMessage[]): Promise<string>;
  /** Asked in order when the main model fails, is slow or gives an unusable reply. */
  backups?: LlmProvider[];
  backupAfterMs?: number;
}

interface Settings { name: string; baseUrl: string; model: string; key?: string; effort?: string; maxTokens: number; timeout: number }

/**
 * Hosted backups, each switched on by adding its key to .env. Listed in the order they
 * are tried: Groq keeps no prompts by default, while Google's free tier may use them.
 */
const BACKUPS = [
  { prefix: "GROQ", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", model: "qwen/qwen3.8-27b", effort: "none" },
  { prefix: "GEMINI", name: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.5-flash-lite", effort: "minimal" },
  { prefix: "XAI", name: "xAI Grok", baseUrl: "https://api.x.ai/v1", model: "grok-4.20-0309-non-reasoning", effort: undefined },
];

function provider({ name, baseUrl, model, key, effort, maxTokens, timeout }: Settings): LlmProvider {
  return {
    name,
    model,
    async complete(messages) {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: maxTokens, response_format: { type: "json_object" }, reasoning_effort: effort }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok) throw new Error(`AI service returned HTTP ${response.status}`);
      const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const content = body.choices?.[0]?.message?.content;
      if (!content) throw new Error("AI service returned an empty reply");
      return content;
    },
  };
}

const clean = (url: string) => url.replace(/\/+$/, "");

export function createLlm(env: NodeJS.ProcessEnv): LlmProvider | undefined {
  const baseUrl = clean(env.AI_BASE_URL?.trim() ?? "");
  const model = env.AI_MODEL?.trim();
  if (!baseUrl || !model) return undefined;
  const main = provider({
    name: "Main model",
    baseUrl,
    model,
    key: env.AI_API_KEY?.trim(),
    // "Thinking" models spend the whole reply budget reasoning unless told not to.
    // Off by default for Ollama; other services only get the setting if you set it.
    effort: env.AI_REASONING_EFFORT?.trim() || (baseUrl.includes(":11434") ? "none" : undefined),
    maxTokens: 300,
    timeout: Number(env.AI_TIMEOUT_MS) || 20000,
  });
  main.backups = BACKUPS.filter((b) => env[`${b.prefix}_API_KEY`]?.trim()).map((b) => provider({
    name: b.name,
    baseUrl: clean(env[`${b.prefix}_BASE_URL`]?.trim() || b.baseUrl),
    model: env[`${b.prefix}_MODEL`]?.trim() || b.model,
    key: env[`${b.prefix}_API_KEY`]!.trim(),
    effort: b.effort,
    maxTokens: 1000, // leaves room for models that cannot turn thinking off
    timeout: 6000,
  }));
  main.backupAfterMs = Number(env.AI_BACKUP_AFTER_MS) || 8000;
  return main;
}

/**
 * Asks the main model, then each backup, until one gives a usable answer. If none does,
 * returns what the main model said, or throws its error.
 */
export async function firstUsable<T>(llm: LlmProvider, ask: (model: LlmProvider) => Promise<T>, usable: (answer: T) => boolean): Promise<{ by: LlmProvider; answer: T }> {
  if (!llm.backups?.length) return { by: llm, answer: await ask(llm) };
  // The main model is never cut off early: a local model may still be loading.
  const main = ask(llm).then((answer) => ({ answer, error: undefined }), (error: Error) => ({ answer: undefined, error }));
  const patience = new AbortController();
  const early = await Promise.race([main, delay(llm.backupAfterMs, undefined, { signal: patience.signal }).catch(() => undefined)]);
  patience.abort();
  if (early?.answer !== undefined && usable(early.answer)) return { by: llm, answer: early.answer };
  for (const backup of llm.backups) {
    try {
      const answer = await ask(backup);
      if (usable(answer)) return { by: backup, answer };
      console.warn(`AI backup ${backup.name} gave an unusable reply.`);
    } catch (error) {
      console.warn(`AI backup ${backup.name} failed: ${(error as Error).message}`);
    }
  }
  const last = await main;
  if (last.answer === undefined) throw last.error;
  return { by: llm, answer: last.answer };
}
