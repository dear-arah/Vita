// Application logic shared by the web app, the REST API and the voice gateway.
import { extendsSpeech, sameSpeech, wordCount } from "../shared/speech.ts";
import { FIELD_LABELS, type AgentConfig, type FieldId, type Session } from "../shared/types.ts";
import type { LlmProvider } from "./agent/llm.ts";
import { takeTurn, type Incoming } from "./agent/orchestrator.ts";
import { nextField, question } from "./agent/questions.ts";
import { DEFAULT_CONFIG, InputError, sanitizeConfig } from "./config.ts";
import { createEvents, type Events } from "./events.ts";
import { generateReport } from "./report/generate.ts";
import type { Store } from "./store.ts";

export class NotFoundError extends Error {}

/** A voice turn that may still turn out to be only the first part of a sentence. */
interface VoiceTurn { heard: string; before: Session; savedAt: string; repliedAt: number }

export function createService({ store, llm, events = createEvents(), now = Date.now }: { store: Store; llm?: LlmProvider; events?: Events; now?: () => number }) {
  const config = (): AgentConfig => ({ ...DEFAULT_CONFIG, ...store.getConfig() });
  const queues = new Map<string, Promise<unknown>>();
  let aiError: string | undefined;

  const load = (id: string) => {
    const session = store.getSession(id);
    if (!session) throw new NotFoundError("That session was not found. Start a new one.");
    return session;
  };
  const save = (session: Session) => {
    session.updatedAt = new Date().toISOString();
    store.saveSession(session);
    return session;
  };

  /** Messages for one session are handled one at a time. */
  function inOrder<T>(id: string, run: () => Promise<T>): Promise<T> {
    const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(run);
    queues.set(id, next);
    return next;
  }

  async function turn(session: Session, input: Incoming, isFirst: boolean) {
    const wasUrgent = session.status === "urgent";
    const c = config();
    await takeTurn(session, { ...input, text: input.text.slice(0, 1000) }, {
      config: c,
      llm,
      onAiError: (message) => { aiError = message; },
    });
    if (llm && session.engine === llm.model) aiError = undefined;
    if (isFirst) events.emit("intake.started", session);
    if (!wasUrgent && session.status === "urgent") {
      // Clinicians need to see urgent cases, even though the intake stopped early.
      session.report = generateReport(session, c, false);
      events.emit("safety.flagged", session);
    }
    return save(session);
  }

  const hasNoPatientMessage = (session: Session) => !session.messages.some((m) => m.role === "patient");

  // Voice services cut a sentence at each pause, then send it again with more words added.
  const voiceTurns = new Map<string, VoiceTurn>();
  const newestHeard = new Map<string, string>();

  return {
    config,
    events,
    aiModel: () => llm?.model,
    aiBackups: () => llm?.backups?.map((b) => b.name ?? b.model) ?? [],
    aiError: () => aiError,
    updateConfig(input: unknown) {
      const next = sanitizeConfig(input, config());
      store.saveConfig(next);
      return next;
    },

    createSession(options: { isSample?: boolean } = {}): Session {
      const now = new Date().toISOString();
      const c = config();
      const session: Session = {
        id: crypto.randomUUID(),
        createdAt: now,
        updatedAt: now,
        status: "intake",
        isSample: options.isSample ?? false,
        usedVoice: false,
        messages: [{ id: crypto.randomUUID(), role: "assistant", text: c.welcomeMessage, at: now }],
        fields: {},
        asking: "chiefComplaint",
        asks: 1,
        declined: [],
        safetyEvents: [],
        requiredFields: c.requiredFields,
        engine: "builtin",
      };
      return save(session);
    },

    getSession: (id: string) => store.getSession(id),
    listSessions: () => store.listSessions(),
    reset: () => { voiceTurns.clear(); newestHeard.clear(); store.clearSessions(); },

    sendMessage(id: string, input: Incoming): Promise<Session> {
      return inOrder(id, async () => {
        if (typeof input.text !== "string" || !input.text.trim()) throw new InputError("Message text is required");
        const session = load(id);
        return turn(session, input, hasNoPatientMessage(session));
      });
    },

    /**
     * A turn from a live call. A longer version of the last sentence replaces it instead of being
     * added again. `stale` means the caller has already moved on and needs no reply.
     */
    sendVoiceTurn(id: string, heard: string): Promise<{ session: Session; stale: boolean }> {
      const arrivedAt = now();
      newestHeard.set(id, heard);
      return inOrder(id, async () => {
        if (extendsSpeech(newestHeard.get(id)!, heard)) return { session: load(id), stale: true };
        let session = load(id);
        let isFirst = hasNoPatientMessage(session);
        const previous = voiceTurns.get(id);
        if (previous) {
          const gap = arrivedAt - previous.repliedAt;
          if (sameSpeech(heard, previous.heard) && gap < 8000) return { session, stale: false };
          // A few words ("No") can start the next answer too, so they only count while Vita is barely replying.
          const window = wordCount(previous.heard) >= 4 ? 20_000 : 2000;
          const untouched = session.updatedAt === previous.savedAt;
          if (extendsSpeech(heard, previous.heard) && gap < window && untouched && session.status !== "urgent") {
            isFirst = false;
            session = structuredClone(previous.before);
          }
        }
        const before = structuredClone(session);
        const saved = await turn(session, { text: heard, inputMode: "voice" }, isFirst);
        voiceTurns.set(id, { heard, before, savedAt: saved.updatedAt, repliedAt: now() });
        return { session: saved, stale: false };
      });
    },

    /** Direct edits from the review screen. An empty value removes the entry. */
    updateFields(id: string, edits: Partial<Record<FieldId, string>>): Session {
      const session = load(id);
      if (session.status === "completed") throw new InputError("This report is already confirmed");
      const now = new Date().toISOString();
      for (const [key, raw] of Object.entries(edits ?? {})) {
        if (!(key in FIELD_LABELS) || key === "redFlagCheck" || typeof raw !== "string") continue;
        const field = key as FieldId;
        const value = raw.trim().slice(0, 500);
        if (!value) delete session.fields[field];
        else if (value !== session.fields[field]?.value) {
          session.fields[field] = { value, origin: "patient", uncertain: false, verified: true, updatedAt: now };
          session.declined = session.declined.filter((d) => d !== field);
        }
      }
      return save(session);
    },

    /** The patient confirms the summary and the report is produced. */
    confirm(id: string): Session {
      const session = load(id);
      if (session.status === "completed") return session;
      if (!session.fields.chiefComplaint && session.status !== "urgent") throw new InputError("Tell Vita about your concern before creating a report");
      for (const field of Object.values(session.fields)) field.verified = true;
      session.report = generateReport(session, config(), true);
      if (session.status !== "urgent") {
        session.status = "completed";
        session.asking = undefined;
        session.messages.push({ id: crypto.randomUUID(), role: "assistant", at: new Date().toISOString(), text: "Thank you. Your pre-consultation report is ready. A clinician still needs to review it, and if your symptoms get worse, please seek medical care without waiting." });
      }
      events.emit("report.completed", session);
      return save(session);
    },

    /** Asks the next open question again, used when a voice call connects. */
    currentPrompt(id: string): string {
      const session = load(id);
      const next = nextField(session);
      return session.status === "intake" && next && session.fields.chiefComplaint ? question(next, session) : config().welcomeMessage;
    },
  };
}

export type Service = ReturnType<typeof createService>;
