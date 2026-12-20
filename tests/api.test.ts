import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Express } from "express";
import { createApp } from "../server/app.ts";
import { createService } from "../server/service.ts";
import { createStore } from "../server/store.ts";
import { buildAgent, createVoice, type AgentRequest } from "../server/voice/agora.ts";
import { createGateway } from "../server/voice/gateway.ts";

const AGORA_ENV = { AGORA_APP_ID: "0".repeat(32), AGORA_APP_CERTIFICATE: "1".repeat(32), AGORA_LLM_PUBLIC_URL: "https://example.test/" };

async function serve(app: Express) {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => server.close() };
}
const post = (url: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body ?? {}) });

test("without Agora credentials, voice is reported as unavailable and text still works", async (t) => {
  const service = createService({ store: createStore(":memory:") });
  const api = await serve(createApp({ service, voice: createVoice({ service, env: {} }) }));
  t.after(api.close);
  const health = await (await fetch(`${api.url}/api/health`)).json();
  assert.equal(health.agora.configured, false);
  assert.deepEqual(health.agora.missing, ["AGORA_APP_ID", "AGORA_APP_CERTIFICATE", "AGORA_LLM_PUBLIC_URL"]);
  const session = await (await post(`${api.url}/api/sessions`)).json();
  const voice = await post(`${api.url}/api/sessions/${session.id}/voice/start`);
  assert.equal(voice.status, 400);
  assert.match((await voice.json()).error, /not configured/);
  const turn = await (await post(`${api.url}/api/sessions/${session.id}/messages`, { text: "I have a cough" })).json();
  assert.match(turn.fields.symptoms.value, /cough/);
});

test("API rejects bad input with a clear message", async (t) => {
  const service = createService({ store: createStore(":memory:") });
  const api = await serve(createApp({ service, voice: createVoice({ service, env: {} }) }));
  t.after(api.close);
  assert.equal((await fetch(`${api.url}/api/sessions/nope`)).status, 404);
  const session = await (await post(`${api.url}/api/sessions`)).json();
  assert.equal((await post(`${api.url}/api/sessions/${session.id}/messages`, { text: "  " })).status, 400);
  assert.equal((await post(`${api.url}/api/sessions/${session.id}/confirm`)).status, 400);
});

test("the Agora agent configuration is accepted by the official SDK without vendor keys", () => {
  const request: AgentRequest = {
    appId: AGORA_ENV.AGORA_APP_ID, appCertificate: AGORA_ENV.AGORA_APP_CERTIFICATE, area: "AP", channel: "vita-test",
    uid: 1001, agentUid: 1002, llmUrl: "https://example.test/agora/llm/chat/completions", llmKey: "secret", greeting: "Hello",
  };
  const properties = buildAgent(request).toProperties({
    channel: request.channel, agentUid: "1002", remoteUids: ["1001"], appId: request.appId, appCertificate: request.appCertificate,
  });
  assert.equal((properties.llm as { url: string }).url, request.llmUrl);
  assert.ok(properties.tts && properties.asr);
});

test("the voice gateway answers Agora in OpenAI format, only with a live session key", async (t) => {
  const service = createService({ store: createStore(":memory:") });
  let request: AgentRequest | undefined;
  let stopped = false;
  const voice = createVoice({
    service, env: AGORA_ENV,
    createHandle: (r) => { request = r; return { start: async () => "agent", stop: async () => { stopped = true; } }; },
  });
  const gateway = await serve(createGateway({ service, voice }));
  t.after(gateway.close);
  const session = service.createSession();
  const call = await voice.start(session.id);
  assert.ok(call.token.length > 20);
  assert.equal(request!.llmUrl, "https://example.test/agora/llm/chat/completions");

  const url = `${gateway.url}/agora/llm/chat/completions`;
  const body = { stream: true, messages: [{ role: "user", content: "I have chest pain" }] };
  assert.equal((await post(url, body, { authorization: "Bearer wrong" })).status, 401);
  const answer = await (await post(url, body, { authorization: `Bearer ${request!.llmKey}` })).text();
  assert.match(answer, /chat\.completion\.chunk/);
  assert.match(answer, /911/);
  assert.match(answer, /\[DONE\]/);
  assert.equal(service.getSession(session.id)!.status, "urgent");

  await voice.stop(session.id);
  assert.equal(stopped, true);
  assert.equal((await post(url, body, { authorization: `Bearer ${request!.llmKey}` })).status, 401);
});
