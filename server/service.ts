// Application logic shared by the web app, the REST API and the voice gateway.
import { FIELD_LABELS, type AgentConfig, type FieldId, type Session } from "../shared/types.ts";
import type { LlmProvider } from "./agent/llm.ts";
import { takeTurn, type Incoming } from "./agent/orchestrator.ts";
import { nextField, question } from "./agent/questions.ts";
import { DEFAULT_CONFIG, InputError, sanitizeConfig } from "./config.ts";
import { createEvents, type Events } from "./events.ts";
import { generateReport } from "./report/generate.ts";
import type { Store } from "./store.ts";

export class NotFoundError extends Error {}

export function createService({ store, llm, events = createEvents() }: { store: Store; llm?: LlmProvider; events?: Events }) {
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

  return {
    config,
    events,
    aiModel: () => llm?.model,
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
    reset: () => store.clearSessions(),

    /** Messages for one session are handled one at a time. */
    sendMessage(id: string, input: Incoming): Promise<Session> {
      const run = async () => {
        if (typeof input.text !== "string" || !input.text.trim()) throw new InputError("Message text is required");
        const session = load(id);
        const isFirst = !session.messages.some((m) => m.role === "patient");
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
      };
      const next = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(run);
      queues.set(id, next);
      return next;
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
