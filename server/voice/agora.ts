// Agora real-time voice (optional). Agora carries the audio and does speech-to-text
// and text-to-speech; every reply comes from Vita's own agent through the gateway.
// Replace this file to swap voice providers: the intake logic does not depend on it.
import { Agent, AgoraClient, Area, AresSTT, CustomLLM, ExpiresIn, generateRtcToken, MiniMaxTTS } from "agora-agents";
import { InputError } from "../config.ts";
import type { Service } from "../service.ts";

export interface VoiceCall { appId: string; channel: string; uid: number; token: string }

export interface AgentHandle { start(): Promise<unknown>; stop(): Promise<unknown> }

export interface AgentRequest {
  appId: string;
  appCertificate: string;
  area: string;
  channel: string;
  uid: number;
  agentUid: number;
  llmUrl: string;
  llmKey: string;
  greeting: string;
}

export function buildAgent(request: AgentRequest) {
  const client = new AgoraClient({
    area: request.area === "US" ? Area.US : request.area === "EU" ? Area.EU : Area.AP,
    appId: request.appId,
    appCertificate: request.appCertificate,
  });
  // No vendor API keys: speech-to-text and text-to-speech are Agora-managed.
  return new Agent({
    client,
    turnDetection: {
      language: "en-US",
      // Wait until the sentence sounds finished, not just until the first pause (English and Chinese only).
      config: { end_of_speech: { mode: "semantic", semantic_config: { silence_duration_ms: 1000, max_wait_ms: 4000 } } },
    },
    // Live captions travel over the call itself, so no extra Agora service is needed.
    parameters: { data_channel: "datastream" },
  })
    .withStt(new AresSTT())
    .withLlm(new CustomLLM({
      apiKey: request.llmKey,
      model: "vita-intake",
      url: request.llmUrl,
      greetingMessage: request.greeting,
      failureMessage: "Sorry, I had trouble with that. Could you say it again?",
      maxHistory: 10,
    }))
    .withTts(new MiniMaxTTS({ model: "speech_2_6_turbo", voiceId: "English_captivating_female1" }));
}

function startWithSdk(request: AgentRequest): AgentHandle {
  return buildAgent(request).createSession({
    name: request.channel,
    channel: request.channel,
    agentUid: String(request.agentUid),
    remoteUids: [String(request.uid)],
    idleTimeout: 30,
    expiresIn: ExpiresIn.hours(1),
  });
}

export function createVoice({ service, env, createHandle = startWithSdk }: {
  service: Service;
  env: NodeJS.ProcessEnv;
  createHandle?: (request: AgentRequest) => AgentHandle;
}) {
  const calls = new Map<string, { handle: AgentHandle; key: string; timer: NodeJS.Timeout }>();
  const keys = new Map<string, string>();
  const publicUrl = env.AGORA_LLM_PUBLIC_URL?.trim().replace(/\/+$/, "");

  const missing = () =>
    (["AGORA_APP_ID", "AGORA_APP_CERTIFICATE", "AGORA_LLM_PUBLIC_URL"] as const).filter((name) => !env[name]?.trim());

  async function stop(sessionId: string) {
    const call = calls.get(sessionId);
    if (!call) return;
    calls.delete(sessionId);
    keys.delete(call.key);
    clearTimeout(call.timer);
    await call.handle.stop().catch((error) => console.error("Could not stop the Agora agent:", error.message));
  }

  return {
    status: () => ({ configured: missing().length === 0, missing: missing() }),
    sessionFor: (key: string) => keys.get(key),
    stop,
    stopAll: () => Promise.all([...calls.keys()].map(stop)),

    async start(sessionId: string): Promise<VoiceCall> {
      if (missing().length) throw new InputError(`Agora voice is not configured. Missing: ${missing().join(", ")}`);
      const greeting = service.currentPrompt(sessionId); // also checks the session exists
      await stop(sessionId);
      const uid = 1000 + Math.floor(Math.random() * 900_000);
      const channel = `vita-${sessionId.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}`;
      const key = crypto.randomUUID();
      const request: AgentRequest = {
        appId: env.AGORA_APP_ID!.trim(),
        appCertificate: env.AGORA_APP_CERTIFICATE!.trim(),
        area: env.AGORA_AREA?.trim() || "AP",
        channel,
        uid,
        agentUid: uid + 1,
        llmUrl: `${publicUrl}/agora/llm/chat/completions`,
        llmKey: key,
        greeting,
      };
      keys.set(key, sessionId);
      try {
        const handle = createHandle(request);
        await handle.start();
        // Protects the free minutes if a tab is left open.
        const minutes = Number(env.AGORA_MAX_MINUTES) || 10;
        const timer = setTimeout(() => void stop(sessionId), minutes * 60_000);
        timer.unref();
        calls.set(sessionId, { handle, key, timer });
      } catch (error) {
        keys.delete(key);
        console.error("Agora agent failed to start:", (error as Error).message);
        throw new InputError("Agora voice could not start. Check your Agora credentials and that Conversational AI is enabled for the project.");
      }
      const token = generateRtcToken({ appId: request.appId, appCertificate: request.appCertificate, channel, uid, expirySeconds: 3600 });
      return { appId: request.appId, channel, uid, token };
    },
  };
}

export type Voice = ReturnType<typeof createVoice>;
