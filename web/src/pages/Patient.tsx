import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { captionVisible, extendsSpeech, type Caption } from "../../../shared/speech.ts";
import type { AgentConfig, FieldId, Session } from "../../../shared/types.ts";
import { api, ApiError, type AvatarStatus, type ConfigResponse } from "../api.ts";
import { Sprites, type Placement } from "../sprites.tsx";
import { Icon, Sheet } from "../ui.tsx";
import { startAgoraCall, type LiveCall } from "../voice/agora.ts";
import { startAvatar, type LiveAvatar } from "../voice/anam.ts";
import { canListen, speak, stopSpeaking, useListener } from "../voice/speech.ts";

const STORAGE_KEY = "vita.sessionId";
const EXAMPLES = [
  "I've had a headache since yesterday",
  "I've been coughing for 3 days and have a mild fever",
  "My stomach hurts and I feel nauseous",
];
const WELCOME_ART: Placement[] = [
  ["drop", 11, 8, 40, -10],
  ["pill", 5, 36, 34, 0],
  ["sun", 81, 6, 42, 10],
  ["heart", 88, 33, 30, -12],
  ["spark", 79, 20, 16, 0],
  ["dot", 17, 24, 12, 0],
];
const URGENT_EXAMPLE = "I have chest pain and it's hard to breathe";

const GROUPS: [string, FieldId[]][] = [
  ["Symptoms", ["chiefComplaint", "symptoms", "onset", "duration", "location", "severity", "progression", "associated", "notes"]],
  ["About you", ["name", "age"]],
  ["Health background", ["history", "medications", "allergies"]],
  ["Safety", ["redFlagCheck"]],
];

const grouped = (ids: FieldId[]) =>
  GROUPS.map(([title, members]) => [title, members.filter((id) => ids.includes(id))] as const).filter(([, list]) => list.length);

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
    <section className="review" aria-labelledby="review-title">
      <h2 id="review-title">Check your answers</h2>
      <p className="muted small">Vita can make mistakes. Correct anything that's wrong, and leave a box empty if you don't know.</p>
      {grouped(reviewFields(session)).map(([title, ids]) => (
        <fieldset key={title}>
          <legend>{title}</legend>
          <div className="review-grid">
            {ids.map((id) => {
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
        </fieldset>
      ))}
      <button className="button primary big" disabled={busy} onClick={() => onConfirm(edits)}>Confirm and create report</button>
    </section>
  );
}

function progress(session: Session) {
  const relevant = session.requiredFields.filter((f) => f !== "location" || session.fields.location || session.asking === "location");
  const done = relevant.filter((f) => session.fields[f] || session.declined.includes(f)).length;
  const percent = session.status === "completed" || session.status === "review" ? 100 : Math.round((done / relevant.length) * 100);
  return { relevant, done, percent };
}

function IntakePanel({ session, labels }: { session: Session; labels: Record<FieldId, string> }) {
  const { relevant, done, percent } = progress(session);
  return (
    <>
      <div className="progress-head">
        <h2>Your answers</h2>
        <span>{done} of {relevant.length}</span>
      </div>
      <div className="progress" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Intake progress">
        <i style={{ transform: `scaleX(${percent / 100})` }} />
      </div>
      {grouped(relevant).map(([title, ids]) => (
        <div key={title} className="group">
          <h3>{title}</h3>
          <ul className="facts">
            {ids.map((id) => {
              const field = session.fields[id];
              const skipped = !field && session.declined.includes(id);
              const current = !field && !skipped && session.asking === id;
              return (
                <li key={id} className={field ? "filled" : current ? "current" : ""}>
                  <span className="mark" aria-hidden="true">{field && <Icon name="check" size={13} />}</span>
                  <div>
                    <span className="label">{shortLabel(labels[id])}{current && <span className="sr">, asking now</span>}</span>
                    {field && <strong>{field.value}</strong>}
                    {skipped && <span className="tag">skipped</span>}
                    {field?.uncertain && <em className="tag warn">needs review</em>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {session.fields.notes && <p className="notes"><b>Also noted:</b> {session.fields.notes.value}</p>}
      <p className="panel-note">{session.status === "completed" ? "Confirmed by the patient." : "You check every answer before a report is created."}</p>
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
  const [avatarInfo, setAvatarInfo] = useState<AvatarStatus>();
  const [avatar, setAvatar] = useState<"off" | "connecting" | "live">("off");
  const [avatarLeft, setAvatarLeft] = useState(0);
  const live = useRef<LiveCall | null>(null);
  const face = useRef<LiveAvatar | null>(null);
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

  const endAvatar = useCallback(() => {
    face.current?.stop();
    face.current = null;
    setAvatar("off");
  }, []);

  const refreshAvatar = useCallback(() => { api.avatar().then(setAvatarInfo).catch(() => {}); }, []);

  const startNew = useCallback(async () => {
    endCall();
    endAvatar();
    setNotice("");
    stopSpeaking();
    setConversing(false);
    setSpeaking(false);
    setDraft("");
    setError("");
    try { keep(await api.createSession()); }
    catch (e) { setError((e as Error).message); }
  }, [endCall, endAvatar]);

  useEffect(() => {
    refreshAvatar();
    api.config().then(setSettings).catch((e) => setError(e.message));
    api.health().then((h) => { setAgora(h.agora.configured); setBackups(h.ai.backups ?? []); }).catch(() => {});
    const stored = sessionStorage.getItem(STORAGE_KEY);
    if (!stored) void startNew();
    else api.session(stored).then(setSession).catch(() => startNew());
    // Clearing the flag stops a finishing reply from reopening the microphone.
    return () => { conversingRef.current = false; stopSpeaking(); endCall(); face.current?.stop(); };
  }, [startNew, endCall, refreshAvatar]);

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

  // Count down the avatar's remaining time, and let it say goodbye before hanging up once the intake is over.
  useEffect(() => {
    if (avatar !== "live") return;
    const timer = setInterval(() => setAvatarLeft(face.current?.secondsLeft() ?? 0), 500);
    return () => clearInterval(timer);
  }, [avatar]);
  useEffect(() => {
    if (avatar !== "live" || !finished) return;
    const timer = setTimeout(endAvatar, 20_000);
    return () => clearTimeout(timer);
  }, [avatar, finished, endAvatar]);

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
      if (face.current && reply?.role === "assistant" && speakReplies) {
        // The avatar speaks instead of the browser voice, then the microphone reopens as usual.
        setSpeaking(true);
        void face.current.say(reply.text).then(() => { setSpeaking(false); carryOn(); });
      } else if (mode === "voice" && reply?.role === "assistant" && speakReplies && config) {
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

  async function showAvatar() {
    if (!session || avatar !== "off") return;
    endCall();
    setAvatar("connecting");
    setMuted(false);
    setNotice("");
    setError("");
    try {
      // The video element is already on the page, so the avatar can attach to it.
      const started = await startAvatar("vita-avatar", {
        onEnded: (reason) => {
          face.current = null;
          setAvatar("off");
          setSpeaking(false);
          if (reason) setNotice(reason);
          refreshAvatar();
        },
      });
      face.current = started;
      setAvatarLeft(started.secondsLeft());
      setAvatar("live");
      const first = session.messages.length === 1 && session.messages[0]?.role === "assistant" ? session.messages[0].text : "";
      if (first) { setSpeaking(true); void started.say(first).then(() => setSpeaking(false)); }
    } catch (e) {
      face.current = null;
      setAvatar("off");
      setError((e as Error).message);
      refreshAvatar();
    }
  }

  const toggleMic = () => {
    if (call !== "off") return endCall();
    if (listener.listening || conversing || speaking) {
      setConversing(false);
      listener.stop();
      stopSpeaking();
      face.current?.interrupt();
      setSpeaking(false);
    } else if (agora && avatar === "off") void agoraVoice();
    else browserVoice();
  };

  useEffect(() => {
    // Keep the newest message in view without scrolling the whole page.
    const box = transcript.current;
    if (!box) return;
    // Braces matter: newer browsers return a promise from scrollTo, and an effect must not return one.
    if (!session?.messages.some((m) => m.role === "patient") && !pending && !caption?.text && !listener.interim) {
      box.scrollTo({ top: 0 });
      return;
    }
    // Show the start of the review form (or the last message before it), not its end.
    const card = session?.status === "review" ? box.querySelector(".review") : null;
    const target = card?.previousElementSibling as HTMLElement | null | undefined;
    box.scrollTo({ top: target ? target.offsetTop - box.offsetTop - parseFloat(getComputedStyle(box).paddingTop) : box.scrollHeight, behavior: "smooth" });
  }, [session?.messages.length, pending, session?.status, caption?.text, listener.interim]);

  if (!session || !settings) {
    return <div className="page center">{error ? <p className="alert">{error} <button className="link" onClick={() => location.reload()}>Try again</button></p> : <p className="muted">Starting Vita…</p>}</div>;
  }

  const labels = settings.options.fieldLabels;
  const fresh = !session.messages.some((m) => m.role === "patient");
  const state = call === "connecting" || avatar === "connecting" ? "Connecting" : call === "live" ? "Listening" : listener.listening ? "Listening" : busy ? "Thinking" : speaking ? "Speaking" : "Ready";
  const urgent = session.status === "urgent";
  const voiceOn = call !== "off" || listener.listening || conversing || speaking;
  const lastMessage = session.messages.at(-1);
  // Words still being heard: from the browser while it waits, or from the live call.
  const hearing = listener.listening ? listener.interim : caption && captionVisible(caption, session.messages) ? caption.text : "";

  // A first half already saved is about to be replaced by the whole sentence; don't show it twice.
  const halfSaved = (m: { role: string; text: string; at: string }) =>
    Boolean(caption && hearing) && m.role === "patient" && Date.parse(m.at) >= caption!.startedAt - 1000 && extendsSpeech(hearing, m.text);

  const { relevant, done } = progress(session);
  const welcome = fresh && !pending && !hearing;
  const avatarReady = Boolean(avatarInfo?.enabled) && avatarInfo!.remainingSeconds >= 30;
  const voiceHint = avatar === "connecting" ? "Connecting the avatar…"
    : call === "connecting" ? "Connecting the call…"
    : call === "live" ? "Live call. Talk naturally, and tap the red button to end."
    : listener.listening ? "Listening. Take your time."
    : speaking ? "Speaking. Tap the red button to stop." : "";

  return (
    <div className={`page intake${avatar !== "off" ? " calling" : ""}`}>
      <section className="chat card" aria-label="Conversation with the assistant">
        <header className="chat-head">
          <div className={`orb ${state.toLowerCase()}`} aria-hidden="true"><Icon name="pulse" size={22} /></div>
          <div className="who">
            <h1>{config!.agentName}</h1>
            <p><b className={`status ${state.toLowerCase()}`} aria-live="polite">{state}</b><span className="org"> · {config!.organizationName}</span></p>
          </div>
          <div className="head-actions">
            <button className="icon-button summary-button" onClick={() => setPanelOpen(true)} aria-haspopup="dialog" aria-label={`Your answers, ${done} of ${relevant.length}`}>
              <Icon name="list" size={18} />{done}/{relevant.length}
            </button>
            {avatarInfo?.enabled && (
              <button
                className={`icon-button avatar-button${avatar !== "off" ? " on" : ""}`}
                onClick={() => (avatar === "off" ? void showAvatar() : endAvatar())}
                disabled={avatar === "connecting" || (avatar === "off" && (!avatarReady || avatarInfo.busy))}
                aria-pressed={avatar !== "off"}
                aria-label={avatar !== "off" ? "Hide the avatar" : "Show the avatar"}
                title={avatar !== "off" ? "Hide the avatar" : avatarReady ? `Show the avatar (${Math.floor(Math.min(avatarInfo.sessionSeconds, avatarInfo.remainingSeconds) / 60)}:${String(Math.min(avatarInfo.sessionSeconds, avatarInfo.remainingSeconds) % 60).padStart(2, "0")} max)` : "No avatar minutes left this month"}
              >
                <Icon name="person" size={18} />
              </button>
            )}
            <button className="icon-button" onClick={() => { setMuted(speakReplies); stopSpeaking(); setSpeaking(false); }} aria-pressed={speakReplies} aria-label="Read replies aloud" title={speakReplies ? "Sound on" : "Sound off"}>
              <Icon name={speakReplies ? "sound" : "muted"} size={18} />
            </button>
            <button className="button small new" aria-label="New intake" onClick={() => { conversingRef.current = false; listener.stop(); void startNew(); }}>
              <span className="new-label">New intake</span><span className="new-icon"><Icon name="plus" size={18} /></span>
            </button>
          </div>
        </header>

        <div className="transcript" ref={transcript} role="log" aria-live="polite">
          {welcome ? (
            <div className="welcome">
              <Sprites items={WELCOME_ART} />
              <div className="orb large" aria-hidden="true"><Icon name="pulse" size={34} /></div>
              <h2>{session.messages[0]?.text ?? config!.welcomeMessage}</h2>
              <p>Talk or type. You can review and correct every answer before the report is created.</p>
              <div className="suggestions">
                {EXAMPLES.map((example) => <button key={example} className="chip" onClick={() => send(example, "text")}>{example}</button>)}
                <button className="chip danger" onClick={() => send(URGENT_EXAMPLE, "text")}><Icon name="alert" size={16} />Chest pain, hard to breathe</button>
              </div>
            </div>
          ) : (
            session.messages.filter((m) => !halfSaved(m)).map((m) => (
              <div key={m.id} className={`bubble ${m.role}${m.urgent ? " urgent" : ""}`}>
                <p>{m.text}</p>
                {m.inputMode === "voice" && <small><Icon name="mic" size={12} />spoken</small>}
              </div>
            ))
          )}
          {hearing && (
            <div className="bubble patient new hearing" aria-live="off">
              <p>{hearing} <span className="dots" aria-label="still listening"><i /><i /><i /></span></p>
            </div>
          )}
          {pending && <div className="bubble patient new"><p>{pending}</p></div>}
          {busy && pending && <div className="bubble assistant typing" aria-label={`${config!.agentName} is thinking`}><i /><i /><i /></div>}

          {session.status === "review" && !pending && <ReviewCard key={session.updatedAt} session={session} labels={labels} busy={busy} onConfirm={confirm} />}

          {session.status === "completed" && (
            <section className="done">
              <span className="done-mark"><Icon name="check" size={28} /></span>
              <h2>Report ready</h2>
              <p className="muted small">Reference {session.report?.id}. A clinician still needs to review it.</p>
              <div className="actions">
                <a className="button primary" href={`#/report/${session.id}`} target={new URLSearchParams(location.search).has("embed") ? "_blank" : undefined}>View report</a>
                <button className="button" onClick={startNew}>Start another intake</button>
              </div>
            </section>
          )}

          {urgent && (
            <section className="emergency" role="alert">
              <header><Icon name="alert" size={24} /><h2>Get help now</h2></header>
              <div>
                <p>The routine questions have stopped. Vita does not call emergency services for you.</p>
                <div className="actions">
                  <a className="button danger big" href="tel:911"><Icon name="phone" />Call 911</a>
                  {session.safetyEvents.some((e) => e.level === "crisis") && <a className="button danger big" href="tel:1553"><Icon name="phone" />Crisis line 1553</a>}
                  <a className="button big" href={`#/report/${session.id}`}>Clinician summary</a>
                  <button className="button big" onClick={startNew}>New intake</button>
                </div>
              </div>
            </section>
          )}
        </div>

        <div className="dock">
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
          {voiceHint && <p className="voice-bar" role="status">{voiceHint}</p>}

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
              <Icon name={voiceOn ? "stop" : "mic"} size={26} />
            </button>
            <div className="field">
              <input
                aria-label="Type your message"
                value={listener.listening ? "" : draft}
                placeholder={listener.listening ? "Listening…" : "Type or tap the mic"}
                readOnly={listener.listening}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={1000}
                enterKeyHint="send"
              />
              <button className="send" type="submit" aria-label="Send" disabled={busy || !draft.trim()}><Icon name="send" /></button>
            </div>
          </form>
          <p className="consent">
            AI intake assistant, not a doctor. No diagnosis or prescriptions. In an emergency, call 911. Use fictional details only.{" "}
            {agora ? "Voice is processed by Agora and its speech partners." : "Voice uses your browser's speech service."}{" "}
            {avatarInfo?.enabled && "The avatar is AI-generated, and Vita's replies are sent to Anam to be spoken. "}
            {backups.length > 0 && `If the local AI model can't answer, your message may be sent to ${backups.join(" or ")}. `}Sending a message means you agree.
          </p>
        </div>
      </section>

      <div className="side">
        {avatar !== "off" && (
          <section className={`avatar-stage card ${avatar}`} aria-label={`Video call with ${config!.agentName}`}>
            <video id="vita-avatar" autoPlay playsInline aria-label={`${config!.agentName}, an AI avatar`} />
            <span className="avatar-tag">AI avatar</span>
            {avatar === "live" && <span className="avatar-time" aria-label={`${avatarLeft} seconds left`}>{Math.floor(avatarLeft / 60)}:{String(avatarLeft % 60).padStart(2, "0")}</span>}
            {avatar === "connecting" && <span className="avatar-wait">Connecting…</span>}
            <button className="avatar-end" onClick={endAvatar} aria-label="End the avatar call"><Icon name="stop" size={16} />End</button>
          </section>
        )}
        <aside className="panel card" aria-label="Collected information">
          <IntakePanel session={session} labels={labels} />
        </aside>
      </div>
      <Sheet open={panelOpen} onClose={() => setPanelOpen(false)} title="Your answers">
        <IntakePanel session={session} labels={labels} />
      </Sheet>
    </div>
  );
}
