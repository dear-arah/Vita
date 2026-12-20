import { test } from "node:test";
import assert from "node:assert/strict";
import { createService } from "../server/service.ts";
import { createStore } from "../server/store.ts";
import { buildAgent } from "../server/voice/agora.ts";
import { captionVisible, extendsSpeech, openSpeech, joinSpeech, settleDelay } from "../shared/speech.ts";

const service = (now?: () => number) => createService({ store: createStore(":memory:"), now });
const said = (session: { messages: { role: string; text: string }[] }) => session.messages.filter((m) => m.role === "patient").map((m) => m.text);

test("a sentence that arrives in growing pieces is kept as one message", async () => {
  const vita = service();
  const { id } = vita.createSession();
  await vita.sendVoiceTurn(id, "I've been feeling under the weather, but");
  await vita.sendVoiceTurn(id, "I've been feeling under the weather, but my head has been hurting for, like, three,");
  const { session } = await vita.sendVoiceTurn(id, "I've been feeling under the weather, but my head has been hurting for, like, three, to five days");
  assert.deepEqual(said(session), ["I've been feeling under the weather, but my head has been hurting for, like, three, to five days"]);
  assert.equal(session.messages.length, 3); // welcome, the whole sentence, one question
  assert.match(session.fields.symptoms!.value, /headache/i);
});

test("pieces waiting behind a slow reply are skipped, not answered one by one", async () => {
  const vita = service();
  const { id } = vita.createSession();
  const turns = await Promise.all([
    vita.sendVoiceTurn(id, "I have a headache"),
    vita.sendVoiceTurn(id, "I have a headache 3 days"),
    vita.sendVoiceTurn(id, "I have a headache 3 days to 5 days I think"),
  ]);
  assert.deepEqual(turns.map((t) => t.stale), [true, true, false]);
  assert.deepEqual(said(turns[2]!.session), ["I have a headache 3 days to 5 days I think"]);
});

test("a short answer is not mistaken for the start of the next one", async () => {
  let time = Date.now();
  const vita = service(() => time);
  const { id } = vita.createSession();
  await vita.sendVoiceTurn(id, "I have a headache");
  await vita.sendVoiceTurn(id, "No");
  time += 6000; // Vita asked the next question and the patient answered it
  const { session } = await vita.sendVoiceTurn(id, "No allergies");
  assert.deepEqual(said(session), ["I have a headache", "No", "No allergies"]);
});

test("an emergency warning is never taken back by a longer sentence", async () => {
  const vita = service();
  const { id } = vita.createSession();
  await vita.sendVoiceTurn(id, "I have crushing chest pain");
  const { session } = await vita.sendVoiceTurn(id, "I have crushing chest pain but it went away now");
  assert.equal(session.status, "urgent");
  assert.equal(said(session)[0], "I have crushing chest pain");
});

test("word matching tolerates punctuation and a half-heard last word", () => {
  assert.ok(extendsSpeech("Hurting for, like, three, to five days", "hurting for like three to fiv"));
  assert.ok(!extendsSpeech("I have a cough", "I have a headache"));
  assert.ok(!extendsSpeech("No.", "no"));
  assert.equal(joinSpeech("I have a headache", "I have a headache since Monday"), "I have a headache since Monday");
  assert.equal(joinSpeech("I have a headache", "since Monday"), "I have a headache since Monday");
});

test("an unfinished phrase is given longer before it is sent", () => {
  assert.ok(settleDelay("my head hurts but") > settleDelay("my head hurts"));
  assert.ok(settleDelay("it started, um") > settleDelay("eight"));
});

test("the live caption gives way once the same words are in the conversation", () => {
  const caption = { text: "I have a headache", startedAt: Date.parse("2026-12-21T10:00:00Z"), answered: false };
  const message = (text: string, at: string) => ({ id: text, role: "patient" as const, text, at });
  assert.ok(captionVisible(caption, []));
  assert.ok(captionVisible(caption, [message("I have a headache", "2026-12-21T09:00:00Z")]), "an older identical answer does not hide it");
  assert.ok(!captionVisible(caption, [message("I have a headache.", "2026-12-21T10:00:03Z")]));
  assert.ok(!captionVisible({ ...caption, answered: true }, [message("I had a headache", "2026-12-21T10:00:03Z")]));
});

test("Agora waits for a complete sentence and sends live captions", () => {
  const properties = buildAgent({
    appId: "0".repeat(32), appCertificate: "1".repeat(32), area: "AP", channel: "vita-test",
    uid: 1001, agentUid: 1002, llmUrl: "https://example.test/llm", llmKey: "k", greeting: "Hello",
  }).toProperties({ channel: "vita-test", agentUid: "1002", remoteUids: ["1001"], appId: "0".repeat(32), appCertificate: "1".repeat(32) });
  const turns = properties.turn_detection as { config?: { end_of_speech?: { mode?: string } } };
  assert.equal(turns.config?.end_of_speech?.mode, "semantic");
  assert.equal((properties.parameters as { data_channel?: string }).data_channel, "datastream");
});

test("the live caption keeps the first half when Vita is cut off mid-reply", () => {
  const you = (turn: number, text: string) => ({ patient: true, turn, text, interrupted: false });
  const vita = (turn: number, interrupted = false) => ({ patient: false, turn, text: "…", interrupted });
  assert.deepEqual(openSpeech([vita(1), you(2, "my head has been hurting for like,"), vita(3, true), you(4, "three to five days")]),
    { text: "my head has been hurting for like, three to five days", turn: 2 });
  assert.equal(openSpeech([vita(1), you(2, "I have a headache"), vita(3)]), undefined);
  assert.deepEqual(openSpeech([you(2, "since Monday"), vita(3), you(4, "eight")]), { text: "eight", turn: 4 });
});
