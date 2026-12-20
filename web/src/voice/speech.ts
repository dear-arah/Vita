// Free voice path built into the browser (Web Speech API). No key or account.
// Chrome and Edge send audio to their vendor's speech service to transcribe it.
import { useCallback, useEffect, useRef, useState } from "react";
import { joinSpeech, settleDelay } from "../../../shared/speech.ts";

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: (event: any) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  abort(): void;
}

const Ctor: (new () => Recognition) | undefined =
  (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

export const canListen = Boolean(Ctor) && window.isSecureContext;
export const canSpeak = "speechSynthesis" in window;

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access is blocked. Allow it from the icon in your browser's address bar, or keep typing.",
  "service-not-allowed": "This browser doesn't allow speech recognition here. You can keep typing.",
  "audio-capture": "No microphone was found. Plug one in or check your sound settings, or keep typing.",
  network: "The browser's speech service can't be reached (it needs internet). You can keep typing.",
  "language-not-supported": "This browser doesn't support that voice language. Change it in Agent settings, or keep typing.",
};

/** `onSilent` runs when listening ends without hearing anything (error or silence). */
export function useListener(language: string, onHeard: (text: string, confidence: number) => void, onSilent: () => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const active = useRef<Recognition | null>(null);
  const handler = useRef(onHeard);
  handler.current = onHeard;

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const stop = useCallback(() => {
    clearTimeout(timer.current);
    active.current?.abort();
    active.current = null;
    setListening(false);
    setInterim("");
  }, []);

  const start = useCallback(() => {
    if (!Ctor || !window.isSecureContext) {
      setError("Voice input needs Chrome, Edge or Safari on this computer (or a secure https address). You can type instead.");
      return;
    }
    stop();
    setError("");
    let kept = ""; // words from before the browser last stopped by itself
    let text = "";
    let confidence = 0;
    let failed = false;

    const listen = () => {
      const recognition = new Ctor!();
      recognition.lang = language;
      recognition.interimResults = true;
      recognition.continuous = true; // a pause must not end the turn
      recognition.onresult = (event) => {
        const results = Array.from(event.results) as any[];
        text = results.reduce((all: string, r) => joinSpeech(all, r[0].transcript.trim()), kept);
        confidence = results[0]?.[0].confidence ?? 0;
        setInterim(text);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const heard = text;
          stop();
          if (heard) handler.current(heard, confidence);
        }, settleDelay(text));
      };
      recognition.onerror = (event) => {
        if (event.error === "aborted" || (event.error === "no-speech" && text)) return;
        failed = true;
        if (event.error === "no-speech") setError("I didn't hear anything. Tap the microphone and try again, or type.");
        else setError(ERRORS[event.error] ?? "Voice input stopped unexpectedly. You can keep typing.");
      };
      recognition.onend = () => {
        if (active.current !== recognition) return;
        // Still waiting for the end of the phrase: keep the words and keep listening.
        if (text && !failed) { kept = text; return listen(); }
        clearTimeout(timer.current);
        active.current = null;
        setListening(false);
        setInterim("");
        onSilent();
      };
      active.current = recognition;
      try {
        recognition.start();
        setListening(true);
      } catch {
        active.current = null;
        setListening(false);
        setError("Voice input couldn't start. You can keep typing.");
      }
    };
    listen();
  }, [language, stop]);

  useEffect(() => stop, [stop]);
  return { listening, interim, error, start, stop, clearError: () => setError("") };
}

export function speak(text: string, options: { language: string; voiceName: string; rate: number }, onDone: () => void) {
  if (!canSpeak) return onDone();
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replace(/[“”]/g, ""));
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find((v) => v.name === options.voiceName) ?? voices.find((v) => v.lang === options.language);
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? options.language;
  utterance.rate = options.rate;
  let finished = false;
  const done = () => { if (!finished) { finished = true; clearTimeout(guard); onDone(); } };
  // Some browsers never fire "end"; don't leave the conversation stuck.
  const guard = setTimeout(done, 4000 + text.length * 90);
  utterance.onend = done;
  utterance.onerror = done;
  window.speechSynthesis.speak(utterance);
}

export const stopSpeaking = () => { if (canSpeak) window.speechSynthesis.cancel(); };
