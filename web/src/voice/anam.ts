// Talking avatar from Anam (optional). The page connects with a short-lived token from
// Vita's server and plays the video. The avatar never decides what to say: Vita's own
// agent writes every reply, and this file only hands that text to the avatar to speak.
import { api } from "../api.ts";

export interface LiveAvatar {
  /** Speaks the text. Resolves when the avatar has finished, or has been interrupted. */
  say(text: string): Promise<void>;
  interrupt(): void;
  /** Hangs up and tells the server how long the session ran. Safe to call twice. */
  stop(): void;
  /** Seconds this session may still run. */
  secondsLeft(): number;
}

export interface AvatarHandlers {
  /** Called once, whatever ended the session (time limit, the avatar service, or stop()). */
  onEnded(reason: string): void;
}

/** About how long a sentence takes to say, used only if the avatar does not report that it finished. */
export const speechSeconds = (text: string) => 1.5 + text.trim().split(/\s+/).length * 0.45;

export async function startAvatar(videoId: string, handlers: AvatarHandlers): Promise<LiveAvatar> {
  const granted = await api.avatarSession();
  const { createClient, AnamEvent } = await import("@anam-ai/js-sdk");
  // Vita listens through its own microphone, so the avatar does not open one.
  const client = createClient(granted.sessionToken, { disableInputAudio: true });

  let begun = 0;
  let ended = false;
  let waiting: (() => void) | undefined;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const seconds = () => (begun ? Math.round((Date.now() - begun) / 1000) : 0);
  const release = () => { const done = waiting; waiting = undefined; done?.(); };

  function finish(reason: string, hangUp: boolean) {
    if (ended) return;
    ended = true;
    clearTimeout(limit);
    release();
    removeEventListener("pagehide", onLeave);
    if (hangUp) void client.stopStreaming().catch(() => {});
    navigator.sendBeacon(`/api/avatar/session/${granted.id}/end`, new Blob([JSON.stringify({ seconds: seconds() })], { type: "application/json" }));
    handlers.onEnded(reason);
  }
  const onLeave = () => finish("", true);
  addEventListener("pagehide", onLeave);

  client.addListener(AnamEvent.CONNECTION_CLOSED, () => finish("The avatar session ended. You can keep going by voice or text.", false));
  // Fires when the avatar finishes speaking a turn.
  client.addListener(AnamEvent.MESSAGE_HISTORY_UPDATED, (messages) => { if (messages.at(-1)?.role === "persona") release(); });
  client.addListener(AnamEvent.TALK_STREAM_INTERRUPTED, release);
  client.addListener(AnamEvent.VIDEO_PLAY_STARTED, () => {
    if (begun) return;
    begun = Date.now();
    // Stop a little before Anam's own limit so the page can say goodbye in text.
    limit = setTimeout(() => finish("Avatar time for this session is up. You can keep going by voice or text, or start the avatar again.", true), Math.max(5, granted.maxSeconds - 3) * 1000);
  });

  try {
    await client.streamToVideoElement(videoId);
  } catch (e) {
    finish("", true);
    throw new Error(`The avatar could not start. ${e instanceof Error && e.message ? e.message : ""}`.trim());
  }

  return {
    say(text) {
      if (ended) return Promise.resolve();
      release();
      return new Promise<void>((resolve) => {
        const timer = setTimeout(release, speechSeconds(text) * 1000 + 4000);
        waiting = () => { clearTimeout(timer); resolve(); };
        client.talk(text).catch(release);
      });
    },
    interrupt() { if (!ended) client.interruptPersona(); release(); },
    stop: () => finish("", true),
    secondsLeft: () => Math.max(0, granted.maxSeconds - seconds()),
  };
}
