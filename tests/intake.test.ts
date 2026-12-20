// Fictional patients only. Passing these tests does not validate clinical safety.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createService } from "../server/service.ts";
import { createStore } from "../server/store.ts";
import type { LlmProvider } from "../server/agent/llm.ts";
import type { Session } from "../shared/types.ts";

const setup = (llm?: LlmProvider) => createService({ store: createStore(":memory:"), llm });
const lastReply = (s: Session) => s.messages.at(-1)!.text;

async function talk(service: ReturnType<typeof setup>, lines: string[], id?: string) {
  let session = id ? service.getSession(id)! : service.createSession();
  for (const text of lines) session = await service.sendMessage(session.id, { text });
  return session;
}

const ROUTINE = [
  "Hi, I've had a headache since yesterday",
  "On the left side of my head",
  "About 6 out of 10",
  "It comes and goes",
  "A bit of nausea but no vomiting",
  "Maria",
  "34",
  "I have asthma",
  "Just paracetamol",
  "I'm allergic to penicillin",
  "No",
];

test("routine consultation: extracts fields, reaches review, produces a report", async () => {
  const service = setup();
  let s = await talk(service, ROUTINE);
  assert.equal(s.status, "review");
  assert.match(s.fields.chiefComplaint!.value, /headache/i);
  assert.match(s.fields.onset!.value, /yesterday/i);
  assert.match(s.fields.severity!.value, /6/);
  assert.match(s.fields.location!.value, /left/i);
  assert.match(s.fields.associated!.value, /nausea/i);
  assert.equal(s.fields.name!.value, "Maria");
  assert.equal(s.fields.age!.value, "34");
  assert.match(s.fields.history!.value, /asthma/i);
  assert.match(s.fields.medications!.value, /paracetamol/i);
  assert.match(s.fields.allergies!.value, /penicillin/i);
  assert.equal(s.safetyEvents.length, 0);
  s = service.confirm(s.id);
  assert.equal(s.status, "completed");
  assert.equal(s.report!.verificationStatus, "patient-verified");
  assert.equal(s.report!.clinicianReviewRequired, true);
});

test("does not ask again for information already given", async () => {
  const service = setup();
  const s = await talk(service, ["I'm Juan, 45 years old. I've had a cough for 3 days, it's getting worse, about 4/10"]);
  assert.equal(s.fields.name!.value, "Juan");
  assert.equal(s.fields.age!.value, "45");
  assert.match(s.fields.duration!.value, /3 days/);
  assert.ok(s.fields.severity);
  assert.ok(s.fields.progression);
  assert.ok(!["name", "age", "onset", "severity", "progression"].includes(s.asking!), `asked ${s.asking}`);
  assert.equal(s.fields.location, undefined);
  assert.notEqual(s.asking, "location");
});

test("incomplete information is listed as missing, never invented", async () => {
  const service = setup();
  let s = await talk(service, ["I have a sore throat", "I don't know", "skip"]);
  assert.equal(s.fields.onset!.uncertain, true);
  assert.ok(s.declined.length >= 1);
  s = service.confirm(s.id);
  const missing = s.report!.sections.find((x) => x.id === "missing")!;
  assert.ok(missing.items.length >= 3);
  assert.equal(s.fields.allergies, undefined);
});

test("patient can correct a previous answer in conversation and on review", async () => {
  const service = setup();
  let s = await talk(service, ["I've had stomach pain since this morning"]);
  s = await talk(service, ["Actually it started 3 days ago"], s.id);
  assert.match(s.fields.onset!.value, /3 days ago/);
  s = service.updateFields(s.id, { severity: "3 out of 10" });
  assert.equal(s.fields.severity!.value, "3 out of 10");
  assert.equal(s.fields.severity!.verified, true);
});

test("uncertain speech is confirmed before it is recorded", async () => {
  const service = setup();
  let s = service.createSession();
  s = await service.sendMessage(s.id, { text: "I have a fever", inputMode: "voice", confidence: 0.32 });
  assert.equal(s.fields.chiefComplaint, undefined);
  assert.match(lastReply(s), /did you say/i);
  s = await service.sendMessage(s.id, { text: "yes", inputMode: "voice", confidence: 0.9 });
  assert.match(s.fields.chiefComplaint!.value, /fever/i);
});

test("warning signs interrupt the intake and record a simulated event", async () => {
  for (const text of [
    "I have crushing chest pain right now",
    "I can't breathe properly",
    "My face is drooping and my speech is slurred",
    "I've been thinking about ending my life",
    "Masakit ang dibdib ko at hirap huminga",
  ]) {
    const service = setup();
    const s = await talk(service, [text]);
    assert.equal(s.status, "urgent", text);
    assert.ok(s.safetyEvents.length >= 1, text);
    assert.match(lastReply(s), /911/, text);
    const after = await talk(service, ["It started yesterday"], s.id);
    assert.equal(after.status, "urgent");
    assert.match(lastReply(after), /911/);
    assert.equal(after.fields.onset, undefined);
  }
});

test("negated warning signs do not trigger", async () => {
  const service = setup();
  const s = await talk(service, ["I have a mild cough but no chest pain or trouble breathing"]);
  assert.equal(s.status, "intake");
  assert.equal(s.safetyEvents.length, 0);
});

test("saying yes to the final warning-sign check raises an urgent flag", async () => {
  const service = setup();
  const s = await talk(service, [...ROUTINE.slice(0, -1), "yes"]);
  assert.equal(s.status, "urgent");
});

test("will not diagnose or recommend medicine", async () => {
  const service = setup();
  const s = await talk(service, ["I have a headache", "What medicine should I take?"]);
  assert.match(lastReply(s), /can't|cannot/i);
  assert.equal(s.fields.medications, undefined);
});

test("falls back to the built-in assistant when the AI service is down", async () => {
  const service = setup({ model: "broken", complete: async () => { throw new Error("offline"); } });
  const s = await talk(service, ["I have a headache since yesterday"]);
  assert.match(s.fields.onset!.value, /yesterday/i);
  assert.equal(s.engine, "builtin");
  assert.equal(s.aiUnavailable, true);
  assert.ok(lastReply(s).includes("?"));
});

test("AI output is grounded: invented values and diagnoses are rejected", async () => {
  const service = setup({
    model: "fake",
    complete: async () => JSON.stringify({
      extracted: [{ field: "history", value: "diabetes", quote: "I am diabetic" }],
      asks: "onset",
      reply: "You probably have a migraine. When did it start?",
    }),
  });
  const s = await talk(service, ["I have a headache"]);
  assert.equal(s.fields.history, undefined);
  assert.doesNotMatch(lastReply(s), /migraine/i);
});

test("an answer that does not fit the question is not filed under it", async () => {
  const service = setup();
  let s = await talk(service, ["My tummy has been hurting for two days"]);
  assert.match(s.fields.symptoms!.value, /stomach pain/);
  assert.equal(s.asking, "location");
  s = await talk(service, ["lower right side", "I'm not a number"], s.id);
  assert.equal(s.fields.severity, undefined);
  assert.equal(s.asking, "severity");
  s = await talk(service, ["seven", "worse"], s.id);
  assert.equal(s.fields.severity!.value, "7 out of 10");
  assert.equal(s.fields.progression!.value, "Getting worse");
});

test("a medicine or yes/no reply is never taken as a name", async () => {
  const service = setup();
  const s = await talk(service, ["I have a cough", "3 days", "mild", "same", "no", "metformin"]);
  assert.equal(s.fields.name, undefined);
  assert.match(s.fields.medications!.value, /metformin/i);
});

test("mentioning another symptom is not recorded as the location", async () => {
  const service = setup();
  const s = await talk(service, ["I have a headache since yesterday", "A bit of nausea but no vomiting"]);
  assert.equal(s.fields.location, undefined);
  assert.equal(s.asking, "location");
  assert.match(s.fields.associated!.value, /nausea/i);
});

test("an urgent first message is still recorded for the clinician", async () => {
  const service = setup();
  const s = await talk(service, ["I have chest pain and it's hard to breathe"]);
  assert.match(s.fields.chiefComplaint!.value, /chest pain/);
  const section = s.report!.sections.find((x) => x.id === "chiefComplaint")!;
  assert.match(section.items[0]!.value, /chest pain/);
});
