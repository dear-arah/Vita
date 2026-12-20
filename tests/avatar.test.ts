import { test } from "node:test";
import assert from "node:assert/strict";
import { AvatarError, createAvatar } from "../server/voice/anam.ts";
import { createStore } from "../server/store.ts";

const JAN = Date.UTC(2027, 0, 10, 12);
const SECRET = "anam-test-secret-value";

/** A stand-in for Anam's session-token endpoint. */
function fakeAnam(answer: () => Response = () => Response.json({ sessionToken: "token-1" })) {
  const calls: { url: string; auth: string | null; body: any }[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: new Headers(init.headers).get("authorization"), body: JSON.parse(String(init.body)) });
    return answer();
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

function setup(env: NodeJS.ProcessEnv = {}, answer?: () => Response) {
  let now = JAN;
  const anam = fakeAnam(answer);
  const store = createStore(":memory:");
  const avatar = createAvatar({ store, env: { ANAM_API_KEY: SECRET, ...env }, fetch: anam.fetch, now: () => now });
  return { avatar, store, anam, advance: (seconds: number) => { now += seconds * 1000; } };
}

test("without a key the avatar is off and never calls Anam", async () => {
  const { avatar, anam } = setup({ ANAM_API_KEY: "" });
  assert.equal(avatar.status().enabled, false);
  await assert.rejects(avatar.start(), (e: AvatarError) => e.status === 503);
  assert.equal(anam.calls.length, 0);
});

test("a session asks Anam for Vita's own replies, a time limit and no kept recordings", async () => {
  const { avatar, anam } = setup();
  const session = await avatar.start();
  const call = anam.calls[0]!;
  assert.equal(call.url, "https://api.anam.ai/v1/auth/session-token");
  assert.equal(call.auth, `Bearer ${SECRET}`);
  assert.equal(call.body.personaConfig.llmId, "CUSTOMER_CLIENT_V1");
  assert.equal(call.body.personaConfig.maxSessionLengthSeconds, 170);
  assert.deepEqual(call.body.sessionOptions.dataRetention, { recording: false, transcripts: false });
  assert.equal(session.sessionToken, "token-1");
  assert.equal(session.maxSeconds, 170);
  assert.equal(JSON.stringify(session).includes(SECRET), false, "the API key must not reach the browser");
});

test("minutes already handed out are counted, and the monthly cap holds", async () => {
  const { avatar, advance } = setup({ ANAM_MONTHLY_MINUTES: "6", ANAM_SESSION_SECONDS: "170" });
  assert.equal(avatar.status().remainingSeconds, 360);
  const first = await avatar.start();
  // Counted in full until the page reports the real time.
  assert.equal(avatar.status().remainingSeconds, 360 - 170);
  advance(50);
  avatar.end(first.id, 40);
  // 40 s reported; 50 s passed, less 15 s of grace, is 35. The larger figure, 40, is kept.
  assert.equal(avatar.status().remainingSeconds, 320);
  const second = await avatar.start();
  advance(300);
  avatar.end(second.id, 170);
  const third = await avatar.start();
  // Only 360 - 40 - 170 = 150 s remain, so the third session is shortened to fit.
  assert.equal(third.maxSeconds, 150);
  advance(400);
  avatar.end(third.id, 150);
  await assert.rejects(avatar.start(), (e: AvatarError) => e.status === 429);
});

test("one session at a time, and an ended session frees the slot", async () => {
  const { avatar, anam, advance } = setup();
  const first = await avatar.start();
  await assert.rejects(avatar.start(), (e: AvatarError) => e.status === 409);
  assert.equal(anam.calls.length, 1, "no second token is requested while one session runs");
  advance(20);
  avatar.end(first.id, 20);
  await avatar.start();
  assert.equal(anam.calls.length, 2);
});

test("a session that never reports back is counted in full, then frees the slot", async () => {
  const { avatar, advance } = setup({ ANAM_MONTHLY_MINUTES: "10" });
  await avatar.start();
  advance(30 * 60);
  assert.equal(avatar.status().busy, false);
  assert.equal(avatar.status().remainingSeconds, 600 - 170);
});

test("a page cannot under-report its time", async () => {
  const { avatar, advance } = setup({ ANAM_MONTHLY_MINUTES: "10" });
  const s = await avatar.start();
  advance(120);
  avatar.end(s.id, 0);
  assert.equal(avatar.status().remainingSeconds, 600 - 105);
  avatar.end(s.id, 0); // a second report changes nothing
  assert.equal(avatar.status().remainingSeconds, 600 - 105);
});

test("the allowance starts again with the new month", async () => {
  const { avatar, store, advance } = setup({ ANAM_MONTHLY_MINUTES: "5" });
  const s = await avatar.start();
  avatar.end(s.id, 170);
  advance(40 * 24 * 3600);
  assert.equal(avatar.status().remainingSeconds, 300);
  assert.equal(store.avatarUses(0).length, 1);
});

test("Anam errors become plain messages and use no minutes", async () => {
  for (const [code, expected] of [[401, 502], [429, 429], [500, 502]] as const) {
    const { avatar } = setup({}, () => new Response("{}", { status: code }));
    await assert.rejects(avatar.start(), (e: AvatarError) => e.status === expected && !e.message.includes(SECRET));
    assert.equal(avatar.status().remainingSeconds, 25 * 60, `HTTP ${code} must not spend minutes`);
  }
});
