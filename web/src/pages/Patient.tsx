import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { captionVisible, extendsSpeech, type Caption } from "../../../shared/speech.ts";
import type { AgentConfig, FieldId, Session } from "../../../shared/types.ts";
import { api, ApiError, type ConfigResponse } from "../api.ts";
import { startAgoraCall, type LiveCall } from "../voice/agora.ts";
import { canListen, speak, stopSpeaking, useListener } from "../voice/speech.ts";

const STORAGE_KEY = "vita.sessionId";
const EXAMPLES = [
  "I've had a headache since yesterday",
  "I've been coughing for 3 days and have a mild fever",
  "My stomach hurts and I feel nauseous",
];

export const MicIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" />
  </svg>
);

const shortLabel = (label: string) => label.replace(" (patient-reported)", "").replace(" or preferred identifier", "");

function reviewFields(session: Session): FieldId[] {
  const extra: FieldId[] = ["duration", "symptoms", "notes"];
  const ids = [...session.requiredFields, ...extra.filter((f) => session.fields[f])];
  return ids.filter((f) => f !== "redFlagCheck" && (f !== "location" || session.fields.location));
}

function ReviewCard({ session, labels, busy, onConfirm }: {
  session: Session;
  labels: Record<FieldId, string>;
  busy: boolean;
  onConfirm: (edits: Partial<Record<FieldId, string>>) => void;
}) {
  const [edits, setEdits] = useState<Partial<Record<FieldId, string>>>({});
  return (
    <section className="card review" aria-labelledby="review-title">
      <h2 id="review-title">Check your summary</h2>
      <p className="muted">Change anything that's wrong. Leave a box empty if you don't know.</p>
      <div className="review-grid">
        {reviewFields(session).map((id) => {
          const field = session.fields[id];
          return (
            <label key={id}>
              <span>
                {shortLabel(labels[id])}
                {field?.uncertain && <em className="tag warn">please check</em>}
                {!field && <em className="tag">missing</em>}
              </span>
              <input
                value={edits[id] ?? field?.value ?? ""}
                placeholder="Not provided"
                onChange={(e) => setEdits({ ...edits, [id]: e.target.value })}
              />
            </label>
          );
        })}
      </div>
      <button className="button primary" disabled={busy} onClick={() => onConfirm(edits)}>Confirm and create report</button>
    </section>
  );
}

function IntakePanel({ session, labels }: { session: Session; labels: Record<FieldId, string> }) {
  const relevant = session.requiredFields.filter((f) => f !== "location" || session.fields.location || session.asking === "location");
  const done = relevant.filter((f) => session.fields[f] || session.declined.includes(f)).length;
  const percent = session.status === "completed" || session.status === "review" ? 100 : Math.round((done / relevant.length) * 100);
  return (
    <>
      <div className="progress-head">
        <h2>Intake progress</h2>
        <span>{percent}%</span>
      </div>
      <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Intake progress">
        <i style={{ width: `${percent}%` }} />
      </div>
      <ul className="facts">
        {relevant.map((id) => {
          const field = session.fields[id];
          return (
            <li key={id} className={field ? "filled" : session.asking === id ? "current" : ""}>
              <span>{shortLabel(labels[id])}</span>
              <strong>{field ? field.value : session.declined.includes(id) ? "Skipped" : session.asking === id ? "Asking now" : "—"}</strong>
              {field?.uncertain && <em className="tag warn">needs review</em>}
              {field?.verified && <em className="tag ok">verified</em>}
            </li>
          );
        })}
      </ul>
      {session.fields.notes && <p className="notes"><b>Also noted:</b> {session.fields.notes.value}</p>}
    </>
  );
}

export function Patient() {
  const [session, setSession] = useState<Session>();
  const [settings, setSettings] = useState<ConfigResponse>();
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conversing, setConversing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState<boolean>();
  const [panelOpen, setPanelOpen] = useState(false);
  const [agora, setAgora] = useState(false);
  const [backups, setBackups] = useState<string[]>([]);
  const [call, setCall] = useState<"off" | "connecting" | "live">("off");
  const [notice, setNotice] = useState("");
  const [caption, setCaption] = useState<Caption & { turn: number }>();
  const live = useRef<LiveCall | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const conversingRef = useRef(false);
  conversingRef.current = conversing;

  const config: AgentConfig | undefined = settings?.config;
  const speakReplies = muted === undefined ? config?.speakReplies ?? true : !muted;

  const keep = (next: Session) => {
    sessionStorage.setItem(STORAGE_KEY, next.id);
    setSession(next);
  };

  const endCall = useCallback(() => {
    void live.current?.hangUp();
    live.current = null;
    setCall("off");
    setCaption(undefined);
  }, []);

  const startNew = useCallback(async () => {
    endCall();
    setNotice("");
    stopSpeaking();
    setConversing(false);
    setSpeaking(false);
    setDraft("");
    setError("");
    try { keep(await api.createSession()); }
    catch (e) { setError((e as Error).message); }
  }, [endCall]);

  useEffect(() => {
    api.config().then(setSettings).catch((e) => setError(e.message));
    api.health().then((h) => { setAgora(h.agora.configured); setBackups(h.ai.backups ?? []); }).catch(() => {});
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (!stored) void startNew();
    else api.session(stored).then(setSession).catch(() => startNew());
    // Clearing the flag stops a finishing reply from reopening the microphone.
    return () => { conversingRef.current = false; stopSpeaking(); endCall(); };
  }, [startNew, endCall]);

  // During an Agora call the server records each turn; refresh to show the transcript.
  const sessionId = session?.id;
  useEffect(() => {
    if (call !== "live" || !sessionId) return;
    const timer = setInterval(() => {
      api.session(sessionId).then((next) => setSession((old) => (old?.id === next.id && old.updatedAt !== next.updatedAt ? next : old))).catch(() => {});
    }, 500);
    return () => clearInterval(timer);
  }, [call, sessionId]);

  // Once the intake is over, let the goodbye play and then hang up to save minutes.
  const finished = session?.status === "completed" || session?.status === "urgent";
  useEffect(() => {
    if (call !== "live" || !finished) return;
    const timer = setTimeout(endCall, 20_000);
    return () => clearTimeout(timer);
  }, [call, finished, endCall]);

  const listener = useListener(config?.language ?? "en-PH", (text, confidence) => void send(text, "voice", confidence), () => setConversing(false));

  async function send(text: string, mode: "text" | "voice", confidence?: number) {
    const message = text.trim();
    if (!message || !session || busy) return;
    stopSpeaking();
    setSpeaking(false);
    setBusy(true);
    setError("");
    setDraft("");
    setPending(message);
    try {
      const next = await api.send(session.id, message, mode, confidence);
      keep(next);
      const reply = next.messages.at(-1);
      const carryOn = () => {
        if (mode === "voice" && conversingRef.current && next.status === "intake") listener.start();
        else setConversing(false);
      };
      if (mode === "voice" && reply?.role === "assistant" && speakReplies && config) {
        setSpeaking(true);
        speak(reply.text, { language: config.language, voiceName: config.voiceName, rate: config.speechRate }, () => { setSpeaking(false); carryOn(); });
      } else if (mode === "voice") carryOn();
    } catch (e) {
      setDraft(message);
      setConversing(false);
      if (e instanceof ApiError && e.status === 404) void startNew();
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setPending(undefined);
    }
  }

  async function confirm(edits: Partial<Record<FieldId, string>>) {
    if (!session) return;
    setBusy(true);
    setError("");
    try {
      await api.updateFields(session.id, edits);
      keep(await api.confirm(session.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const browserVoice = () => {
    setConversing(true);
    listener.start();
  };

  async function agoraVoice() {
    if (!session) return;
    setCall("connecting");
    setNotice("");
    setError("");
    try {
      live.current = await startAgoraCall(session.id, {
        onHeard: (text, turn) => setCaption((old) => ({ text, turn, answered: false, startedAt: old?.turn === turn ? old.startedAt : Date.now() })),
        onReply: () => setCaption((old) => old && { ...old, answered: true }),
        onEnded: (reason) => { live.current = null; setCall("off"); setCaption(undefined); setNotice(reason); },
      });
      setCall("live");
    } catch (e) {
      setCall("off");
      if (!canListen) return setError((e as Error).message);
      setNotice(`${(e as Error).message} Using your browser's voice instead.`);
      browserVoice();
    }
  }

  const toggleMic = () => {
    if (call !== "off") return endCall();
    if (listener.listening || conversing || speaking) {
      setConversing(false);
      listener.stop();
      stopSpeaking();
      setSpeaking(false);
    } else if (agora) void agoraVoice();
    else browserVoice();
  };

  useEffect(() => {
    // Keep the newest message in view without scrolling the whole page.
    const box = transcript.current;
    if (!box) return;
    // Show the start of the review form (or the last message before it), not its end.
    const card = session?.status === "review" ? box.querySelector(".review") : null;
    const target = card?.previousElementSibling as HTMLElement | null | undefined;
    box.scrollTo({ top: target ? target.offsetTop - box.offsetTop - 12 : box.scrollHeight, behavior: "smooth" });
  }, [session?.messages.length, pending, session?.status, caption?.text, listener.interim]);

  if (!session || !settings) {
    return <div className="page center">{error ? <p className="alert">{error} <button className="link" onClick={() => location.reload()}>Try again</button></p> : <p className="muted">Starting Vita…</p>}</div>;
  }

  const labels = settings.options.fieldLabels;
  const fresh = !session.messages.some((m) => m.role === "patient");
  const state = call === "connecting" ? "Connecting" : call === "live" ? "Listening" : listener.listening ? "Listening" : busy ? "Thinking" : speaking ? "Speaking" : "Ready";
  const urgent = session.status === "urgent";
  const voiceOn = call !== "off" || listener.listening || conversing || speaking;
  const lastMessage = session.messages.at(-1);
  // Words still being heard: from the browser while it waits, or from the live call.
  const hearing = listener.listening ? listener.interim : caption && captionVisible(caption, session.messages) ? caption.text : "";

  // A first half already saved is about to be replaced by the whole sentence; don't show it twice.
  const halfSaved = (m: { role: string; text: string; at: string }) =>
    Boolean(caption && hearing) && m.role === "patient" && Date.parse(m.at) >= caption!.startedAt - 1000 && extendsSpeech(hearing, m.text);

  return (
    <div className="page intake">
      <section className="chat card" aria-label="Conversation with the assistant">
        <header className="chat-head">
          <div className={`avatar ${state.toLowerCase()}`} aria-hidden="true">{settings.config.agentName.charAt(0)}</div>
          <div>
            <h1>{settings.config.agentName} <span className="muted">intake assistant</span></h1>
            <p className="muted">{settings.config.organizationName} · <b aria-live="polite">{state}</b></p>
          </div>
          <div className="head-actions">
            <button className="button small" onClick={() => { setMuted(speakReplies); stopSpeaking(); setSpeaking(false); }} aria-pressed={!speakReplies}>
              {speakReplies ? "Sound on" : "Sound off"}
            </button>
            <button className="button small" onClick={() => { conversingRef.current = false; listener.stop(); void startNew(); }}>New</button>
          </div>
        </header>

        <div className="transcript" ref={transcript} role="log" aria-live="polite">
          {session.messages.filter((m) => !halfSaved(m)).map((m) => (
            <div key={m.id} className={`bubble ${m.role}${m.urgent ? " urgent" : ""}`}>
              <p>{m.text}</p>
              {m.inputMode === "voice" && <small>spoken</small>}
            </div>
          ))}
          {hearing && (
            <div className="bubble patient hearing" aria-live="off">
              <p>{hearing} <span className="dots" aria-label="still listening"><i /><i /><i /></span></p>
            </div>
          )}
          {pending && <div className="bubble patient"><p>{pending}</p></div>}
          {busy && pending && <div className="bubble assistant typing" aria-label="Vita is thinking"><i /><i /><i /></div>}

          {fresh && !pending && (
            <div className="examples">
              <span className="muted">Tap the microphone, type, or try a fictional example:</span>
              {EXAMPLES.map((example) => <button key={example} className="chip" onClick={() => send(example, "text")}>{example}</button>)}
              <button className="chip danger" onClick={() => send("I have chest pain and it's hard to breathe", "text")}>Urgent-symptom scenario</button>
            </div>
          )}

          {session.status === "review" && !pending && <ReviewCard key={session.updatedAt} session={session} labels={labels} busy={busy} onConfirm={confirm} />}

          {session.status === "completed" && (
            <section className="card done">
              <h2>Report ready</h2>
              <p className="muted">Reference {session.report?.id}. A clinician still needs to review it.</p>
              <a className="button primary" href={`#/report/${session.id}`} target={new URLSearchParams(location.search).has("embed") ? "_blank" : undefined}>View report</a>
              <button className="button" onClick={startNew}>Start another intake</button>
            </section>
          )}

          {urgent && (
            <section className="card emergency" role="alert">
              <h2>Get help now</h2>
              <p>The routine intake has been stopped. A simulated safety event was recorded for this demonstration.</p>
              <div>
                <a className="button danger" href="tel:911">Call 911</a>
                {session.safetyEvents.some((e) => e.level === "crisis") && <a className="button danger" href="tel:1553">Crisis line 1553</a>}
                <a className="button" href={`#/report/${session.id}`}>Clinician summary</a>
                <button className="button" onClick={startNew}>Start a new demo</button>
              </div>
            </section>
          )}
        </div>

        {call === "live" && <p className="alert info">Live call through Agora. Just talk. Tap the microphone to hang up.</p>}
        {notice && <p className="alert" role="status">{notice}<button className="link" onClick={() => setNotice("")}>Dismiss</button></p>}
        {(error || listener.error) && (
          <p className="alert" role="alert">
            {error || listener.error}
            <button className="link" onClick={() => { setError(""); listener.clearError(); }}>Dismiss</button>
          </p>
        )}
        {session.aiUnavailable && lastMessage?.role === "assistant" && (
          <p className="alert info">The connected AI model isn't responding, so the built-in assistant has taken over.</p>
        )}

        <form className="composer" onSubmit={(e: FormEvent) => { e.preventDefault(); void send(draft, "text"); }}>
          <button
            type="button"
            className={`mic ${voiceOn ? "on" : ""}`}
            onClick={toggleMic}
            disabled={urgent && !voiceOn}
            aria-label={voiceOn ? "Stop voice conversation" : "Start speaking"}
            aria-pressed={voiceOn}
            title={canListen ? "" : "Voice input is not available in this browser"}
          >
            <MicIcon />
          </button>
          <input
            aria-label="Type your message"
            value={listener.listening ? "" : draft}
            placeholder={listener.listening ? "Listening… take your time" : "Type here, or tap the microphone to talk"}
            readOnly={listener.listening}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            enterKeyHint="send"
          />
          <button className="button primary" type="submit" disabled={busy || !draft.trim()}>Send</button>
        </form>
        <p className="consent">
          Vita is an AI intake assistant, not a doctor: it does not diagnose or prescribe. This is a demonstration, so use fictional details only.{" "}
          {agora ? "Voice is processed by Agora and its speech partners." : "Voice uses your browser's speech service."}{" "}
          {backups.length > 0 && `If the local AI model can't answer, your message may be sent to ${backups.join(" or ")}. `}In an emergency, call 911. By sending a message you agree to this.
        </p>
      </section>

      <aside className={`panel card ${panelOpen ? "open" : ""}`} aria-label="Collected information">
        <button className="panel-toggle" onClick={() => setPanelOpen(!panelOpen)} aria-expanded={panelOpen}>
          {panelOpen ? "Hide" : "Show"} collected information
        </button>
        <div className="panel-body">
          <IntakePanel session={session} labels={labels} />
          <p className="muted small">Fields fill in as you talk. You'll check everything before a report is created.</p>
        </div>
      </aside>
    </div>
  );
}
