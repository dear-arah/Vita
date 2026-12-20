// The only endpoint Agora's cloud calls. It speaks the OpenAI chat format and runs
// on its own port, so a public tunnel never exposes the rest of Vita.
import express from "express";
import type { Service } from "../service.ts";
import type { Voice } from "./agora.ts";

type Content = string | { type?: string; text?: string }[];

const textOf = (content: Content | undefined) =>
  typeof content === "string" ? content : (content ?? []).map((part) => part.text ?? "").join(" ");

export function createGateway({ service, voice }: { service: Service; voice: Voice }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));

  app.post("/agora/llm/chat/completions", async (req, res) => {
    const key = req.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
    const sessionId = voice.sessionFor(key);
    if (!sessionId) { res.status(401).json({ error: { message: "Unknown or expired voice session" } }); return; }

    const messages: { role?: string; content?: Content }[] = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const heard = textOf(messages.findLast((m) => m.role === "user")?.content).trim();
    let reply: string;
    try {
      const before = service.getSession(sessionId)!;
      const last = before.messages.findLast((m) => m.role === "patient");
      // Agora can resend a turn (for example after an interruption); don't record it twice.
      const repeated = last?.text === heard && Date.now() - Date.parse(last.at) < 8000;
      const session = !heard || repeated ? before : await service.sendMessage(sessionId, { text: heard, inputMode: "voice" });
      reply = session.messages.findLast((m) => m.role === "assistant")!.text;
    } catch (error) {
      console.error("Voice turn failed:", (error as Error).message);
      reply = "Sorry, I had trouble with that. If this is urgent, please call 911 now.";
    }

    const base = { id: `chatcmpl-${crypto.randomUUID()}`, created: Math.floor(Date.now() / 1000), model: "vita-intake" };
    if (req.body?.stream === false) {
      res.json({ ...base, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: reply }, finish_reason: "stop" }] });
      return;
    }
    res.setHeader("content-type", "text/event-stream");
    res.setHeader("cache-control", "no-cache");
    const chunk = (delta: object, finish: string | null) =>
      res.write(`data: ${JSON.stringify({ ...base, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    chunk({ role: "assistant", content: reply }, null);
    chunk({}, "stop");
    res.end("data: [DONE]\n\n");
  });

  return app;
}
