// Anam talking avatar (optional). Anam renders the face and voice. Every word it
// speaks still comes from Vita's own agent, so the safety rules run first.
//
// The free plan is small: 30 minutes a month, 3 minutes a session, one session at a
// time. This file therefore keeps a ledger of the seconds it has handed out and stops
// issuing sessions when the monthly allowance (with a margin) is used up.
import { randomUUID } from "node:crypto";
import type { Store } from "../store.ts";

export interface AvatarStatus {
  enabled: boolean;
  /** Seconds left this month, after the safety margin. */
  remainingSeconds: number;
  /** Longest a single session may run. */
  sessionSeconds: number;
  /** True while a session that was started has not ended. */
  busy: boolean;
}

export interface AvatarSession {
  id: string;
  sessionToken: string;
  maxSeconds: number;
  remainingSeconds: number;
}

export class AvatarError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface Avatar {
  status(): AvatarStatus;
  start(): Promise<AvatarSession>;
  end(id: string, reportedSeconds: number): void;
}

// The persona from Anam's own sample request. Change it with ANAM_AVATAR_ID / ANAM_VOICE_ID.
const DEFAULT_AVATAR = "071b0286-4cce-4808-bee2-e642f1062de3";
const DEFAULT_VOICE = "de23e340-1416-4dd8-977d-065a7ca11697";
// Tells Anam to use no model of its own: the page sends it Vita's replies to speak.
const OWN_REPLIES = "CUSTOMER_CLIENT_V1";
/** Below this there is no point opening a session. */
const MIN_SECONDS = 30;

const whole = (value: string | undefined, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) && value?.trim() ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

const monthStart = (now: number) => {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
};

export interface AvatarOptions {
  store: Store;
  env: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  now?: () => number;
}

export function createAvatar({ store, env, fetch: send = fetch, now = Date.now }: AvatarOptions): Avatar {
  const key = env.ANAM_API_KEY?.trim();
  const base = (env.ANAM_BASE_URL?.trim() || "https://api.anam.ai").replace(/\/$/, "");
  // Stay under the allowance: the plan gives 30 minutes, and minutes spent outside Vita are not counted here.
  const allowance = whole(env.ANAM_MONTHLY_MINUTES, 25, 1, 100_000) * 60;
  // The free plan ends a session at 3 minutes, so ask for a little less.
  const sessionLimit = whole(env.ANAM_SESSION_SECONDS, 170, MIN_SECONDS, 7200);
  // Grace for connecting before the clock starts, and for a report that arrives late.
  const grace = 15;

  const spent = () => store.avatarUses(monthStart(now())).reduce((sum, u) => sum + (u.usedSeconds ?? u.reservedSeconds), 0);
  const running = () => store.avatarUses(now() - (sessionLimit + 2 * grace) * 1000).some((u) => u.usedSeconds === null && now() < u.startedAt + (u.reservedSeconds + grace) * 1000);

  function status(): AvatarStatus {
    return { enabled: Boolean(key), remainingSeconds: Math.max(0, allowance - spent()), sessionSeconds: sessionLimit, busy: running() };
  }

  async function start(): Promise<AvatarSession> {
    if (!key) throw new AvatarError("The talking avatar is not set up.", 503);
    const { remainingSeconds } = status();
    if (remainingSeconds < MIN_SECONDS) throw new AvatarError("This month's avatar minutes are used up. Vita still works by voice and text.", 429);
    if (running()) throw new AvatarError("The avatar is already in use. Try again in a moment.", 409);
    const maxSeconds = Math.min(sessionLimit, remainingSeconds);

    let response: Response;
    try {
      response = await send(`${base}/v1/auth/session-token`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          personaConfig: {
            name: "Vita",
            avatarId: env.ANAM_AVATAR_ID?.trim() || DEFAULT_AVATAR,
            voiceId: env.ANAM_VOICE_ID?.trim() || DEFAULT_VOICE,
            llmId: OWN_REPLIES,
            systemPrompt: "You read out the text you are given. You are an AI intake assistant, not a doctor.",
            maxSessionLengthSeconds: maxSeconds,
            skipGreeting: true,
            ...(env.ANAM_AVATAR_MODEL?.trim() ? { avatarModel: env.ANAM_AVATAR_MODEL.trim() } : {}),
          },
          // The token only has to last until the page connects, and a failed start may retry once.
          expiresInSeconds: 120,
          maxSessions: 2,
          // Patient words and video are not kept on Anam's side.
          sessionOptions: { dataRetention: { recording: false, transcripts: false } },
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new AvatarError("The avatar service can't be reached right now.", 502);
    }
    if (!response.ok) {
      console.error(`Anam refused a session token (HTTP ${response.status}).`);
      if (response.status === 429) throw new AvatarError("The avatar is busy or its minutes are used up. Vita still works by voice and text.", 429);
      if (response.status === 401 || response.status === 403) throw new AvatarError("The avatar key was not accepted. Check ANAM_API_KEY.", 502);
      throw new AvatarError("The avatar service did not start a session.", 502);
    }
    const sessionToken = ((await response.json().catch(() => ({}))) as { sessionToken?: string }).sessionToken;
    if (!sessionToken) throw new AvatarError("The avatar service sent no session.", 502);

    const id = randomUUID();
    // Counted in full until the page reports how long it really ran.
    store.avatarStarted({ id, startedAt: now(), reservedSeconds: maxSeconds, usedSeconds: null });
    return { id, sessionToken, maxSeconds, remainingSeconds: Math.max(0, remainingSeconds - maxSeconds) };
  }

  function end(id: string, reportedSeconds: number) {
    const row = store.avatarUses(monthStart(now())).find((u) => u.id === id);
    if (!row || row.usedSeconds !== null) return;
    // The page's number is not trusted on its own: time since the token was issued, less the grace, is the lower bound.
    const elapsed = Math.max(0, Math.round((now() - row.startedAt) / 1000) - grace);
    const reported = Number.isFinite(reportedSeconds) ? Math.max(0, Math.round(reportedSeconds)) : 0;
    store.avatarEnded(id, Math.min(row.reservedSeconds, Math.max(reported, elapsed)));
  }

  return { status, start, end };
}
