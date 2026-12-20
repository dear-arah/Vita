// The agent: decides what each patient message means and what to say next.
// Order matters: safety screening always runs first and cannot be overridden by AI.
import { FIELD_LABELS, type AgentConfig, type FieldId, type Fields, type Session } from "../../shared/types.ts";
import { activeRules, safetyEvent, screen, urgentGuidance, URGENT_REMINDER } from "../safety/screen.ts";
import { extract, findSymptoms, type Extraction, type Found } from "./extract.ts";
import { firstUsable, type LlmProvider } from "./llm.ts";
import { nextField, question, WHY } from "./questions.ts";
import { tidy } from "./text.ts";

export interface Incoming { text: string; inputMode?: "text" | "voice"; confidence?: number }

export interface TurnContext { config: AgentConfig; llm?: LlmProvider; onAiError?: (message: string) => void }

/** Below this speech-recognition confidence we read the words back first. 0 means "not reported". */
const CONFIDENCE_FLOOR = 0.6;

const YES = /^\s*(yes|yeah|yep|yup|correct|that's right|that is right|right|sure|i do|opo|oo)\b/i;
const NO = /^\s*(no|nope|nah|none|nothing|not really|not that i know|not that i'm aware|i don't|i do not|hindi|wala)\b/i;
const UNSURE = /\b(not sure|don't know|dont know|no idea|can't remember|cannot remember|unsure|maybe|i think|possibly)\b/i;
const DONT_KNOW = /^\s*(i('m| am)? )?(not sure|don't know|dont know|do not know|no idea|can't remember|unsure)\b/i;
const SKIP = /^\s*(skip|pass|prefer not( to say)?|i'd rather not( say)?|i would rather not( say)?|next question)\b/i;
const CORRECTION = /\b(actually|correction|i meant|i mean|sorry,|make that|change (it|that)|that's wrong|not quite)\b/i;
const ADVICE = /\b(what (do you think )?(i have|is wrong|'s wrong)|do i have|is (it|this) (serious|dangerous|normal)|am i (ok|okay|fine|going to be)|diagnos|prescri|what (medicine|medication|drug)|which (medicine|medication)|should i (take|stop|use)|can i take|how (much|many) .* should i)\b/i;
const HEALTH_HINT = /\b(pain|hurt|ache|feel|sick|unwell|ill|problem|issue|check|follow|trouble|sore|bleed|lump|injur|fell|cut|burn|blood|sugar|pressure|medicine|refill|pregnan|consult|symptom|not well|masama|masakit)\w*/i;

const patientMessage = (session: Session, text: string, inputMode: "text" | "voice") => {
  session.messages.push({ id: crypto.randomUUID(), role: "patient", text, at: new Date().toISOString(), inputMode });
};
const say = (session: Session, text: string, urgent = false) => {
  session.messages.push({ id: crypto.randomUUID(), role: "assistant", text, at: new Date().toISOString(), ...(urgent ? { urgent } : {}) });
};

function setField(fields: Fields, id: FieldId, found: Found) {
  fields[id] = {
    value: found.value,
    origin: found.origin,
    uncertain: found.uncertain ?? false,
    verified: false,
    updatedAt: new Date().toISOString(),
    ...(found.evidence ? { evidence: found.evidence } : {}),
  };
}

/** Adds to a comma-separated list without repeating entries. */
function mergeList(current: string | undefined, additions: string[]): string {
  const items = current && current !== "None reported" ? current.split(", ") : [];
  for (const a of additions) if (!items.some((i) => i.toLowerCase() === a.toLowerCase())) items.push(a);
  return items.join(", ");
}

/** Merges what was understood into the record. Returns the fields that are new or changed. */
function record(session: Session, found: Extraction, text: string, correcting: boolean): FieldId[] {
  const changed: FieldId[] = [];
  const f = session.fields;

  if (found.symptoms.length) {
    const first = !f.chiefComplaint;
    const before = f.symptoms?.value;
    setField(f, "symptoms", { value: mergeList(before, found.symptoms), origin: "ai", evidence: text });
    if (first) {
      setField(f, "chiefComplaint", { value: tidy(text), origin: "patient", evidence: text });
      changed.push("chiefComplaint");
    } else if (f.symptoms!.value !== before) {
      const main = f.symptoms!.value.split(", ")[0];
      const extra = f.symptoms!.value.split(", ").filter((s) => s !== main);
      if (extra.length) {
        setField(f, "associated", { value: tidy(extra.join(", ")), origin: "ai", evidence: text });
        changed.push("associated");
      }
    }
  }

  for (const [id, value] of Object.entries(found.fields) as [FieldId, Found][]) {
    const existing = f[id];
    // Keep what the patient already confirmed or said, unless they are changing it.
    if (existing && !correcting && id !== session.asking && (existing.verified || existing.value === value.value)) continue;
    if (existing?.value !== value.value) changed.push(id);
    // A detail given in direct reply to our question is the patient's own answer.
    setField(f, id, id === session.asking ? { ...value, origin: "patient" } : value);
  }

  if (found.denied.length) {
    const denial = `Says no ${found.denied.join(", no ")}`;
    if (!f.notes?.value.includes(denial)) setField(f, "notes", { value: f.notes ? `${f.notes.value}; ${denial}` : denial, origin: "ai", evidence: text });
  }
  return changed;
}

/** What a plausible reply looks like, for questions where any sentence will not do. */
const PLAUSIBLE: Partial<Record<FieldId, RegExp>> = {
  location: /\b(left|right|side|front|back|top|lower|upper|middle|cent(er|re)|around|behind|both|all over|everywhere|whole|head|forehead|temples?|eyes?|ears?|nose|mouth|jaw|neck|throat|stomach|abdomen|belly|tummy|navel|arms?|elbows?|wrists?|hands?|fingers?|legs?|knees?|ankles?|foot|feet|toes?|shoulders?|hips?|face|cheeks?|skin|groin|ulo|tiyan|likod|paa|kamay)\b/i,
  onset: /\d|\b(day|week|month|year|hour|minute|morning|afternoon|evening|night|yesterday|today|tonight|ago|since|last|recent|just now|while|birth|\w+day|kahapon|kanina)s?\b/i,
  severity: /\d|\b(mild|moderate|severe|bad|little|slight|lot|much|very|worst|manageable|tolerable|strong|intense|light|bearable|okay)\b/i,
  progression: /\b(worse|worsen|better|improv|same|steady|stable|constant|comes|goes|change|changing|more|less)\w*/i,
};

/** When a question was asked and no specific pattern matched, keep the patient's own words. */
function recordAnswer(session: Session, field: FieldId, text: string, found: Extraction): "recorded" | "clarify" | "which" {
  const f = session.fields;
  if (SKIP.test(text)) { session.declined.push(field); return "recorded"; }
  if (DONT_KNOW.test(text)) {
    setField(f, field, { value: "Not sure", origin: "patient", uncertain: true, evidence: text });
    return "recorded";
  }
  const listField = field === "history" || field === "medications" || field === "allergies" || field === "associated";
  if (listField) {
    if (NO.test(text) && text.split(/\s+/).length <= 8) {
      setField(f, field, { value: "None reported", origin: "patient", evidence: text });
      return "recorded";
    }
    if (YES.test(text) && text.split(/\s+/).length <= 2) return "which";
  }
  if (field === "associated") {
    const answer = found.symptoms.length ? mergeList(f.associated?.value, found.symptoms) : text.replace(YES, "").replace(/^[\s,]+/, "");
    setField(f, field, { value: tidy(answer || text), origin: "patient", evidence: text });
    return "recorded";
  }
  if (f[field]) return "recorded";
  if (field === "age" || field === "name") return "clarify";
  const vague = PLAUSIBLE[field] !== undefined && !PLAUSIBLE[field]!.test(text);
  // Ask again once; after that keep a full sentence (flagged), but not a stray word.
  if (vague && (session.asks < 2 || text.split(/\s+/).length <= 2)) return "clarify";
  const trimmed = listField ? text.replace(YES, "").replace(/^[\s,]+/, "") : text;
  setField(f, field, { value: tidy(trimmed || text), origin: "patient", uncertain: vague || UNSURE.test(text), evidence: text });
  return "recorded";
}

function acknowledge(session: Session, changed: FieldId[], isFirstComplaint: boolean, correcting: boolean): string {
  if (isFirstComplaint) {
    const symptoms = session.fields.symptoms?.value;
    return symptoms ? `I'm sorry you're dealing with ${/^(headache|cough|fever|sore|toothache|rash)/.test(symptoms) ? "a " : ""}${symptoms.split(", ")[0]}.` : "Thanks for explaining that.";
  }
  const updated = changed.filter((c) => c !== "duration" && c !== "symptoms" && c !== "chiefComplaint");
  if (correcting && updated.length) {
    return `Thanks for the correction. I've updated ${updated.map((c) => `${FIELD_LABELS[c].toLowerCase().replace(" (patient-reported)", "")} to “${session.fields[c]!.value}”`).join(" and ")}.`;
  }
  const options = ["Got it.", "Thank you.", "Okay, noted.", "Thanks, that helps.", "Understood."];
  return options[session.messages.length % options.length]!;
}

const FORBIDDEN_REPLY = /\b(you (probably |likely |may |might |could )?have\b|sounds like (you|a|an)|this (is|could be) (a |an )?\w*(itis|infection|migraine|flu|covid|dengue)|diagnos|prescri|you should (take|stop|use)|i (recommend|suggest) (taking|you take)|\d+\s?(mg|ml)\b|don't worry|nothing (serious|to worry)|you('re| are) (fine|safe|okay))/i;

export function isSafeReply(reply: string): boolean {
  return reply.length > 0 && reply.length <= 500 && !FORBIDDEN_REPLY.test(reply) && (reply.match(/\?/g)?.length ?? 0) <= 2;
}

const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
const AI_FIELDS: FieldId[] = ["name", "age", "onset", "duration", "location", "severity", "progression", "associated", "history", "medications", "allergies", "notes"];

/**
 * Vita decides what to ask; the model only (1) words it and (2) picks up details the
 * built-in parser missed. Both are checked: values must quote the patient, and the
 * reply must pass the safety filter. One clear task keeps small local models on track.
 */
async function askModel(session: Session, text: string, context: TurnContext, llm: LlmProvider, target: FieldId) {
  const open = AI_FIELDS.filter((f) => !session.fields[f] && session.requiredFields.includes(f));
  const raw = await llm.complete([
    {
      role: "system",
      content: `You are ${context.config.agentName}, a patient intake assistant for ${context.config.organizationName}. You are not a doctor: never diagnose, never suggest medicines, never say the patient is fine. The conversation is already under way, so do not greet or introduce yourself. Answer with JSON only: {"asks":"<the field name you were given>","reply":"<a short warm acknowledgement of what the patient just said, then the question you were given, in natural words, keeping any number scale or examples it contains>","extracted":[]}. Leave "extracted" empty unless the patient's message clearly states one of the other open fields; then add {"field":"...","value":"...","quote":"<words copied from the message>"}.`,
    },
    {
      role: "user",
      content: `Patient message: ${JSON.stringify(text)}\nField: ${target}\nQuestion: ${JSON.stringify(question(target, session))}\nOther open fields: ${open.filter((f) => f !== target).join(", ") || "none"}`,
    },
  ]);
  const json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as {
    extracted?: { field?: string; value?: unknown; quote?: unknown }[]; asks?: string; reply?: unknown;
  };
  return { asks: json.asks, reply: typeof json.reply === "string" ? json.reply.trim() : "", extracted: json.extracted ?? [] };
}

/** Whether the model's wording can be said to the patient. */
const speakable = (model: { asks?: string; reply: string }, next: FieldId) =>
  model.asks === next && isSafeReply(model.reply) && model.reply.includes("?") && !/^\s*(hi|hello|good (morning|afternoon|evening))\b/i.test(model.reply);

/** Keeps details the model picked up, only when they quote what the patient said. */
function keepExtracted(session: Session, text: string, extracted: { field?: string; value?: unknown; quote?: unknown }[]) {
  for (const item of extracted) {
    const id = item.field as FieldId;
    if (!AI_FIELDS.includes(id) || session.fields[id]) continue;
    if (typeof item.value !== "string" || typeof item.quote !== "string") continue;
    if (!item.quote.trim() || !norm(text).includes(norm(item.quote))) continue;
    setField(session.fields, id, { value: item.value.slice(0, 200), origin: "ai", evidence: item.quote });
  }
}

function toReview(session: Session, lead: string) {
  session.status = "review";
  session.asking = undefined;
  say(session, `${lead} That's everything I need. Please check the summary, correct anything that's wrong, then confirm it to create your pre-consultation report.`.trim());
}

function escalate(session: Session, rules: { id: string; label: string; level: "emergency" | "crisis" }[], statement: string) {
  for (const rule of rules) session.safetyEvents.push(safetyEvent(rule, statement));
  // The clinician needs to see what was said, even though the intake stops here.
  if (!rules.some((r) => r.id === "screening-yes")) {
    record(session, extract(statement), statement, false);
    if (!session.fields.chiefComplaint) setField(session.fields, "chiefComplaint", { value: tidy(statement), origin: "patient", evidence: statement });
  }
  session.status = "urgent";
  session.asking = undefined;
  session.pendingConfirm = undefined;
  const level = rules.some((r) => r.level === "crisis") ? "crisis" : "emergency";
  say(session, urgentGuidance(level), true);
}

/** Processes one patient message, updating the session in place. */
export async function takeTurn(session: Session, input: Incoming, context: TurnContext): Promise<void> {
  let text = input.text.trim();
  const mode = input.inputMode ?? "text";
  patientMessage(session, text, mode);
  if (mode === "voice") session.usedVoice = true;

  if (session.status === "urgent") { say(session, URGENT_REMINDER, true); return; }

  // 1. Safety, on the exact words, before anything else — including unclear speech.
  const matched = screen(text, activeRules(context.config));
  if (matched.length) { escalate(session, matched, text); return; }

  // 2. Unclear speech is read back and only recorded once the patient agrees.
  let confirmedUnclear = false;
  if (session.pendingConfirm) {
    const pending = session.pendingConfirm;
    session.pendingConfirm = undefined;
    if (YES.test(text)) { text = pending; confirmedUnclear = true; }
    else if (NO.test(text)) { say(session, "Sorry about that. Could you say it again, or type it instead?"); return; }
  }
  if (!confirmedUnclear && mode === "voice" && input.confidence && input.confidence < CONFIDENCE_FLOOR) {
    session.pendingConfirm = text;
    say(session, `I want to make sure I heard you correctly. Did you say “${text}”? Please answer yes or no.`);
    return;
  }

  const asking = session.asking;

  // 3. The final warning-sign check is a strict yes/no.
  if (asking === "redFlagCheck") {
    if (YES.test(text)) {
      escalate(session, [{ id: "screening-yes", label: "Patient reported a warning sign at the final check", level: "emergency" }], text);
      return;
    }
    const clearNo = NO.test(text) && !UNSURE.test(text); // "no idea" is not a "no"
    if (!clearNo && session.asks < 2) {
      session.asks += 1;
      say(session, "Just to be sure, please answer yes or no: do you have any of those warning signs right now?");
      return;
    }
    record(session, extract(text), text, false);
    setField(session.fields, "redFlagCheck", clearNo
      ? { value: "Patient reports none of the listed warning signs", origin: "patient", evidence: text }
      : { value: "Unclear answer: clinician should ask again", origin: "patient", uncertain: true, evidence: text });
    session.asking = undefined;
    const next = nextField(session);
    if (next) { session.asking = next; session.asks = 1; say(session, `Thank you. ${question(next, session)}`); }
    else toReview(session, "Thank you.");
    return;
  }

  // 4. Requests for diagnosis or medicine advice are declined, clearly and kindly.
  if (ADVICE.test(text)) {
    const before = session.fields.chiefComplaint;
    const found = extract(text);
    delete found.fields.medications;
    record(session, found, text, false);
    const next = session.status === "intake" ? nextField(session) : undefined;
    session.asking = next;
    const follow = next ? ` ${before || session.fields.chiefComplaint ? question(next, session) : question("chiefComplaint", session)}` : "";
    say(session, `I can't diagnose or recommend medicines. A clinician needs to do that. What I can do is give them a clear picture of what you're experiencing.${follow}`);
    return;
  }

  if (asking && /\b(why\b.*(ask|need|want|matter)|why\?|why do you)/i.test(text)) {
    say(session, `${WHY[asking] ?? "It helps your clinician prepare."} ${question(asking, session)}`);
    return;
  }

  const correcting = CORRECTION.test(text);
  const found = extract(text, correcting ? undefined : asking);
  // "Actually it's more like 5" refers to the severity rating.
  if (correcting && !Object.keys(found.fields).length && session.fields.severity) {
    const score = text.match(/\b(10|\d)\b/);
    if (score) found.fields.severity = { value: `${score[1]} out of 10`, origin: "patient", evidence: text };
  }

  // 5. After the summary is ready, further messages are corrections or extra notes.
  if (session.status !== "intake") {
    const changed = record(session, found, text, true).filter((c) => c !== "symptoms");
    if (changed.length) say(session, `${acknowledge(session, changed, false, true)} Please check the summary again.`);
    else if (YES.test(text)) say(session, "Great. Press “Confirm and create report” when you're ready.");
    else {
      setField(session.fields, "notes", { value: mergeNote(session.fields.notes?.value, text), origin: "patient", evidence: text });
      say(session, "I've added that to the additional information on your summary.");
    }
    return;
  }

  const hadComplaint = Boolean(session.fields.chiefComplaint);
  const changed = record(session, found, text, correcting);

  if (!session.fields.chiefComplaint) {
    const understoodSomething = changed.length > 0;
    if (/^\s*(hi|hello|hey|good (morning|afternoon|evening)|kumusta)[\s!.,]*(vita)?[\s!.]*$/i.test(text)) {
      session.asking = "chiefComplaint"; session.asks = 1;
      say(session, "Hello! What's been bothering you today?");
      return;
    }
    const looksHealthRelated = HEALTH_HINT.test(text) || findSymptoms(text).denied.length > 0;
    if (looksHealthRelated || (session.asks >= 2 && text.split(/\s+/).length > 2)) {
      setField(session.fields, "chiefComplaint", { value: tidy(text), origin: "patient", uncertain: !looksHealthRelated, evidence: text });
    } else {
      session.asking = "chiefComplaint"; session.asks += 1;
      say(session, `${understoodSomething ? "Thanks. " : ""}Could you tell me about the health concern you'd like help with? For example, “I've had a cough for three days.”`);
      return;
    }
  }

  // 6. Fill the question we asked from the patient's own words if needed.
  if (asking && asking !== "chiefComplaint" && !correcting && (!changed.includes(asking) || asking === "associated")) {
    const elsewhere = changed.filter((c) => !["symptoms", "notes", "duration", "associated", "chiefComplaint"].includes(c));
    const answeredSomethingElse = asking !== "associated" && elsewhere.length > 0 && !changed.includes(asking);
    if (!answeredSomethingElse) {
      const outcome = recordAnswer(session, asking, text, found);
      if (outcome !== "recorded" && session.asks < 2) {
        session.asks += 1;
        say(session, outcome === "which" ? "Which ones? Please tell me in your own words." : `Sorry, I didn't quite catch that. ${question(asking, session)}`);
        return;
      }
      // Asked twice without a usable answer: move on and list it as missing.
      if (outcome !== "recorded" && !session.fields[asking] && !session.declined.includes(asking)) session.declined.push(asking);
    }
  }

  // 7. Optional AI pass for understanding and phrasing.
  let model: Awaited<ReturnType<typeof askModel>> | undefined;
  let answeredBy = "";
  session.engine = "builtin";
  const target = nextField(session);
  if (context.llm && target && target !== "redFlagCheck") {
    try {
      const result = await firstUsable(
        context.llm,
        (llm) => askModel(session, text, context, llm, target).catch((error: Error) => {
          if (llm === context.llm) context.onAiError?.(error.message);
          throw error;
        }),
        (answer) => speakable(answer, target),
      );
      model = result.answer;
      answeredBy = result.by.model;
      keepExtracted(session, text, model.extracted);
      session.aiUnavailable = false;
    } catch {
      session.aiUnavailable = true;
    }
  }

  const next = nextField(session);
  const lead = acknowledge(session, changed, !hadComplaint, correcting);
  if (!next) { toReview(session, lead); return; }
  session.asks = next === session.asking ? session.asks + 1 : 1;
  session.asking = next;
  if (model && speakable(model, next)) {
    session.engine = answeredBy;
    say(session, model.reply);
    return;
  }
  say(session, `${lead} ${question(next, session)}`);
}

const mergeNote = (current: string | undefined, text: string) => (current ? `${current}; ${tidy(text)}` : tidy(text));
