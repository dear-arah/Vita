// Optional AI model. Any OpenAI-compatible endpoint works: a local Ollama
// (free, private) or a hosted free tier. Vita runs fully without one.
export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }

export interface LlmProvider {
  model: string;
  complete(messages: ChatMessage[]): Promise<string>;
}

export function createLlm(env: NodeJS.ProcessEnv): LlmProvider | undefined {
  const baseUrl = env.AI_BASE_URL?.trim().replace(/\/+$/, "");
  const model = env.AI_MODEL?.trim();
  if (!baseUrl || !model) return undefined;
  const timeout = Number(env.AI_TIMEOUT_MS) || 20000;
  return {
    model,
    async complete(messages) {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(env.AI_API_KEY ? { authorization: `Bearer ${env.AI_API_KEY}` } : {}),
        },
        body: JSON.stringify({ model, messages, temperature: 0.3, max_tokens: 300, response_format: { type: "json_object" } }),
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
