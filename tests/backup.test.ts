import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { createLlm } from "../server/agent/llm.ts";
import { createService } from "../server/service.ts";
import { createStore } from "../server/store.ts";

const good = (reply: string) => JSON.stringify({ asks: "onset", reply, extracted: [] });

/** A stand-in AI service. `answer` returns the reply text, or a status code to fail with. */
async function fakeAi(t: TestContext, answer: () => string | number | Promise<string>) {
  const calls: { model: string; key?: string }[] = [];
  const app = express();
  app.use(express.json());
  app.post("/v1/chat/completions", async (req, res) => {
    calls.push({ model: req.body.model, key: req.headers.authorization });
    const result = await answer();
    if (typeof result === "number") res.status(result).json({});
    else res.json({ choices: [{ message: { content: result } }] });
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(() => { server.close(); server.closeAllConnections(); });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`, calls };
}

async function headache(env: NodeJS.ProcessEnv) {
  const service = createService({ store: createStore(":memory:"), llm: createLlm(env) });
  const session = await service.sendMessage(service.createSession().id, { text: "I have a headache" });
  return { session, said: session.messages.at(-1)!.text };
}

const env = (main: string, backup: string) => ({ AI_BASE_URL: main, AI_MODEL: "qwen", GROQ_API_KEY: "test-key", GROQ_BASE_URL: backup, GROQ_MODEL: "spare" });

test("a backup is left alone while the main model answers well", async (t) => {
  const main = await fakeAi(t, () => good("Sorry to hear that. When did it start?"));
  const backup = await fakeAi(t, () => good("Unused. When?"));
  const { session } = await headache(env(main.url, backup.url));
  assert.equal(session.engine, "qwen");
  assert.equal(backup.calls.length, 0);
});

test("a backup answers when the main model fails", async (t) => {
  const main = await fakeAi(t, () => 500);
  const backup = await fakeAi(t, () => good("Sorry to hear that. When did it start?"));
  const { session, said } = await headache(env(main.url, backup.url));
  assert.equal(session.engine, "spare");
  assert.equal(session.aiUnavailable, false);
  assert.equal(said, "Sorry to hear that. When did it start?");
  assert.deepEqual(backup.calls[0], { model: "spare", key: "Bearer test-key" });
});

test("a backup answers when the main model's reply is unusable", async (t) => {
  const main = await fakeAi(t, () => good("Sounds like a migraine. When did it start?"));
  const backup = await fakeAi(t, () => good("Thank you. When did it start?"));
  const { session, said } = await headache(env(main.url, backup.url));
  assert.equal(session.engine, "spare");
  assert.equal(said, "Thank you. When did it start?");
});

test("a backup steps in when the main model is too slow", async (t) => {
  const main = await fakeAi(t, () => new Promise((resolve) => setTimeout(() => resolve(good("Late. When?")), 1000)));
  const backup = await fakeAi(t, () => good("Thank you. When did it start?"));
  const started = Date.now();
  const { session } = await headache({ ...env(main.url, backup.url), AI_BACKUP_AFTER_MS: "100" });
  assert.equal(session.engine, "spare");
  assert.ok(Date.now() - started < 900);
});

test("a slow main model is still used if the backup cannot answer", async (t) => {
  const main = await fakeAi(t, () => new Promise((resolve) => setTimeout(() => resolve(good("Thank you. When did it start?")), 300)));
  const backup = await fakeAi(t, () => 429);
  const { session } = await headache({ ...env(main.url, backup.url), AI_BACKUP_AFTER_MS: "50" });
  assert.equal(session.engine, "qwen");
});

test("with every model down, the built-in assistant carries on", async (t) => {
  const main = await fakeAi(t, () => 500);
  const backup = await fakeAi(t, () => 401);
  const { session, said } = await headache(env(main.url, backup.url));
  assert.equal(session.engine, "builtin");
  assert.equal(session.aiUnavailable, true);
  assert.match(said, /\?/);
});

test("only services with a key become backups, the more private one first", () => {
  const base = { AI_BASE_URL: "http://localhost:11434/v1", AI_MODEL: "qwen" };
  assert.deepEqual(createLlm(base)!.backups, []);
  const all = createLlm({ ...base, XAI_API_KEY: "c", GEMINI_API_KEY: "a", GROQ_API_KEY: "b" })!;
  assert.deepEqual(all.backups!.map((b) => b.name), ["Groq", "Google Gemini", "xAI Grok"]);
  assert.equal(createLlm({ GEMINI_API_KEY: "a" }), undefined);
});
