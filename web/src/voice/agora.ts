// Agora RTC client: publishes the microphone and plays the agent's voice.
// The SDK is large, so it is only downloaded when a call actually starts.
import { api } from "../api.ts";

export interface LiveCall { hangUp(): Promise<void> }

export async function startAgoraCall(sessionId: string, onEnded: (reason: string) => void): Promise<LiveCall> {
  if (!window.isSecureContext) throw new Error("The microphone needs http://localhost or a secure https address.");
  const { default: AgoraRTC } = await import("agora-rtc-sdk-ng");

  // Ask for the microphone first, so a refusal never starts (and bills) an agent.
  let mic;
  try {
    mic = await AgoraRTC.createMicrophoneAudioTrack({ encoderConfig: "speech_standard", AEC: true, ANS: true });
  } catch (error) {
    const code = (error as { code?: string }).code;
    throw new Error(
      code === "PERMISSION_DENIED" ? "Microphone access is blocked. Allow it from the icon in your browser's address bar."
        : code === "DEVICE_NOT_FOUND" ? "No microphone was found. Check your sound settings."
          : "The microphone could not be opened. Close other apps that may be using it.",
    );
  }

  const client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
  let over = false;
  const hangUp = async () => {
    if (over) return;
    over = true;
    AgoraRTC.onMicrophoneChanged = undefined;
    mic.close();
    await client.leave().catch(() => {});
    await api.stopVoice(sessionId).catch(() => {});
  };
  const end = (reason: string) => { if (!over) void hangUp().then(() => onEnded(reason)); };

  client.on("user-published", async (user, mediaType) => {
    await client.subscribe(user, mediaType);
    if (mediaType === "audio") user.audioTrack?.play();
  });
  client.on("user-left", () => end("The voice call ended."));
  client.on("connection-state-change", (state, _previous, reason) => {
    if (state === "DISCONNECTED" && reason !== "LEAVE") end("The voice connection was lost. You can reconnect or keep typing.");
  });
  client.on("token-privilege-did-expire", () => end("The voice call reached its time limit."));
  AgoraRTC.onAutoplayFailed = () => end("Your browser blocked audio playback. Tap the microphone to try again.");
  AgoraRTC.onMicrophoneChanged = (change) => {
    if (change.state === "ACTIVE") void mic.setDevice(change.device.deviceId).catch(() => {});
    else if (change.device.label === mic.getTrackLabel()) end("Your microphone was disconnected.");
  };

  try {
    const call = await api.startVoice(sessionId);
    await client.join(call.appId, call.channel, call.token, call.uid);
    await client.publish([mic]);
  } catch (error) {
    await hangUp();
    throw error;
  }
  return { hangUp };
}
