// Built-in understanding: works offline, with no AI service. English, plus a few
// common Filipino symptom words. It only records what the patient actually said.
import type { FieldId } from "../../shared/types.ts";
import { bareNumber, isNegated, normalizeNumbers, tidy } from "./text.ts";

export interface Found {
  value: string;
  /** "patient": a direct answer. "ai": interpreted from free text. */
  origin: "patient" | "ai";
  uncertain?: boolean;
  evidence?: string;
}

export interface Extraction {
  fields: Partial<Record<FieldId, Found>>;
  symptoms: string[];
  denied: string[];
}

export interface Symptom {
  name: string;
  pattern: string;
  group: "head" | "airway" | "gut" | "fever" | "skin" | "body" | "general";
  /** Whether asking "where is it?" makes sense. */
  local?: boolean;
}

export const SYMPTOMS: Symptom[] = [
  { name: "headache", pattern: "head ?aches?|migraine|head ((has been|is) (hurting|aching)|hurts|pain)|sakit (ng|ang) ulo|masakit (ang )?ulo", group: "head", local: true },
  { name: "dizziness", pattern: "dizz(y|iness)|lightheaded|light-headed|vertigo|nahihilo", group: "head" },
  { name: "cough", pattern: "cough(ing|s)?|inuubo|ubo", group: "airway" },
  { name: "sore throat", pattern: "sore throat|throat (hurts|is sore|pain)|masakit (ang )?lalamunan", group: "airway" },
  { name: "runny or blocked nose", pattern: "runny nose|stuffy nose|blocked nose|congest(ed|ion)|sneez(ing|es)|sipon|\\bcolds?\\b(?! (water|drink|sweat|hands|feet))", group: "airway" },
  { name: "fever", pattern: "fever(ish)?|high temperature|lagnat|nilalagnat", group: "fever" },
  { name: "chills", pattern: "chills|shivering", group: "fever" },
  { name: "body aches", pattern: "body aches?|muscle (aches?|pain)|aching all over", group: "fever" },
  { name: "stomach pain", pattern: "stomach ?(ache|pain)|(tummy|belly|abdominal) ?(ache|pain)|(stomach|tummy|belly) ((has been|is) (hurting|aching|painful|sore)|hurts|aches)|sakit (ng|ang) ti?y?an|masakit (ang )?ti?yan", group: "gut", local: true },
  { name: "nausea", pattern: "nause(a|ous|ated)|queasy|nasusuka", group: "gut" },
  { name: "vomiting", pattern: "vomit(ing|ed|s)?|throw(ing)? up|threw up|nagsusuka", group: "gut" },
  { name: "diarrhea", pattern: "diarrh(o)?ea|loose (stool|bowel)s?|LBM|nagtatae", group: "gut" },
  { name: "constipation", pattern: "constipat(ed|ion)", group: "gut" },
  { name: "heartburn", pattern: "heart ?burn|acid reflux|acidity", group: "gut" },
  { name: "rash", pattern: "rash(es)?|hives|pantal", group: "skin", local: true },
  { name: "itching", pattern: "itch(y|ing|iness)|makati", group: "skin", local: true },
  { name: "swelling", pattern: "swell(ing)?|swollen|maga", group: "skin", local: true },
  { name: "back pain", pattern: "back ?(ache|pain)|back (hurts|is hurting)|sakit (ng|ang) likod", group: "body", local: true },
  { name: "joint pain", pattern: "joint pain|(knee|elbow|shoulder|hip|ankle|wrist) (pain|ache|hurts)", group: "body", local: true },
  { name: "ear pain", pattern: "ear ?(ache|pain)|ear hurts", group: "head", local: true },
  { name: "eye irritation", pattern: "(red|sore|itchy) eyes?|eye (redness|pain|irritation)", group: "head", local: true },
  { name: "toothache", pattern: "tooth ?(ache|pain)|tooth hurts", group: "head", local: true },
  { name: "painful urination", pattern: "(painful|burning) (urination|when (i )?(pee|urinate))|burns when i pee", group: "body" },
  { name: "tiredness", pattern: "tired(ness)?|fatigue(d)?|exhausted|no energy", group: "general" },
  { name: "trouble sleeping", pattern: "insomnia|(can't|cannot|trouble) sleep(ing)?", group: "general" },
  { name: "loss of appetite", pattern: "(no|loss of|lost my) appetite", group: "general" },
  { name: "feeling anxious", pattern: "anxi(ety|ous)|stressed|panic", group: "general" },
];

export const symptomByName = (name: string) => SYMPTOMS.find((s) => s.name === name);

export function findSymptoms(text: string): { present: string[]; denied: string[] } {
  const present: { name: string; at: number }[] = [];
  const denied: string[] = [];
  const taken: [number, number][] = [];
  for (const symptom of SYMPTOMS) {
    const m = new RegExp(`\\b(?:${symptom.pattern})\\b`, "i").exec(text);
    if (!m) continue;
    taken.push([m.index, m.index + m[0].length]);
    // "no appetite" and "can't sleep" contain their own negation.
    const selfNegated = /^(no|can't|cannot)\b/i.test(m[0]);
    if (!selfNegated && isNegated(text, m.index)) denied.push(symptom.name);
    else present.push({ name: symptom.name, at: m.index });
  }
  // Anything phrased as "my X hurts" / "pain in my X" that is not listed above.
  for (const m of text.matchAll(/\bmy (\w+) (?:really )?(?:hurts|aches|(?:is|has been|have been) (?:hurting|aching|painful|sore))\b|\bpain in (?:my|the) ((?:(?:left|right|lower|upper) )?\w+)/gi)) {
    const start = m.index;
    if (taken.some(([a, b]) => start < b && start + m[0].length > a)) continue;
    const part = (m[1] ?? m[2])!.toLowerCase();
    if (part !== "chest" && !isNegated(text, start)) present.push({ name: `${part} pain`, at: start });
  }
  present.sort((a, b) => a.at - b.at);
  return { present: present.map((p) => p.name), denied };
}

const CONDITIONS = "asthma|diabetes|diabetic|hypertension|high blood( pressure)?|heart disease|kidney disease|thyroid( problem| disease)?|migraines?|allergic rhinitis|ulcer|gerd|tuberculosis|arthritis|epilepsy|anemia|high cholesterol|pregnant|depression";
const DRUGS = "paracetamol|biogesic|ibuprofen|advil|mefenamic( acid)?|aspirin|losartan|amlodipine|metformin|salbutamol|cetirizine|loratadine|omeprazole|antibiotics?|amoxicillin|vitamins?( [a-e]\\b)?|insulin|inhaler|antacid";

const DURATION = "(?:a|an|\\d+|a few|a couple of|several)\\s+(?:minute|hour|day|week|month|year)s?";

function timing(text: string): { onset?: Found; duration?: Found } {
  const ago = text.match(new RegExp(`\\b(${DURATION})\\s+ago\\b`, "i"));
  if (ago) return { onset: { value: `${ago[1]} ago`, origin: "ai", evidence: ago[0] }, duration: { value: ago[1]!, origin: "ai", evidence: ago[0] } };

  const span = text.match(new RegExp(`\\b(?:for|past|last|been)\\s+(?:about |around |almost |over |the (?:past|last) )?(${DURATION})\\b(?!\\s+old)`, "i"));
  if (span) return {
    duration: { value: span[1]!, origin: "ai", evidence: span[0] },
    onset: { value: `About ${span[1]} ago`, origin: "ai", evidence: span[0] },
  };

  const since = text.match(/\bsince (yesterday(?: (?:morning|afternoon|evening|night))?|this (?:morning|afternoon|evening)|last (?:night|week|month|\w+day)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|kahapon|\d+ ?(?:am|pm))\b/i);
  if (since) return {
    onset: { value: tidy(since[1]!), origin: "ai", evidence: since[0] },
    duration: { value: tidy(since[0]), origin: "ai", evidence: since[0] },
  };

  const when = text.match(/\b(yesterday(?: (?:morning|afternoon|evening|night))?|this (?:morning|afternoon|evening)|last (?:night|week|month)|today|tonight|a few (?:days|hours) back|kahapon|kanina|(?:on )?(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i);
  return when ? { onset: { value: tidy(when[1]!), origin: "ai", evidence: when[0] } } : {};
}

function severity(text: string): Found | undefined {
  const score = text.match(/\b(10|\d)\s*(?:\/|out of)\s*10\b/i);
  if (score) return { value: `${score[1]} out of 10`, origin: "ai", evidence: score[0] };
  const word = text.match(/\b(mild|moderate|severe|unbearable|very bad|really bad|pretty bad|slight)\b/i);
  if (word && !isNegated(text, word.index!)) return { value: tidy(word[1]!.toLowerCase()), origin: "ai", evidence: word[0] };
  return undefined;
}

function progression(text: string): Found | undefined {
  const rules: [RegExp, string][] = [
    [/\b(comes? and goes?|on and off|off and on)\b/i, "Comes and goes"],
    [/\b(getting worse|gotten worse|got worse|worsening|worse (now|than))\b/i, "Getting worse"],
    [/\b(getting better|improving|improved|a (bit|little) better|better now)\b/i, "Getting better"],
    [/\b(about the same|the same|unchanged|hasn't changed|constant)\b/i, "About the same"],
  ];
  for (const [re, value] of rules) {
    const m = text.match(re);
    if (m) return { value, origin: "ai", evidence: m[0] };
  }
  return undefined;
}

const NOT_NAMES = new Set("feeling having not just so very here fine okay ok good bad sick tired dizzy coughing currently also still allergic taking pregnant experiencing suffering been a an the in on at from with worried sure".split(" "));

function name(text: string, asking?: FieldId): Found | undefined {
  const explicit = text.match(/\b(?:my name is|my name's|call me|ako si)\s+([\p{L}][\p{L}'-]*(?:\s+\p{Lu}[\p{L}'-]*){0,2})/iu);
  if (explicit) return { value: tidy(explicit[1]!), origin: asking === "name" ? "patient" : "ai", evidence: explicit[0] };
  // Capitalised word after "I'm" — "I'm Juan", but not "I'm Feeling".
  const intro = text.match(/\b(?:I'm|I am|This is)\s+(\p{Lu}\p{Ll}+)\b/u);
  if (intro && !NOT_NAMES.has(intro[1]!.toLowerCase()) && !findSymptoms(intro[1]!).present.length)
    return { value: intro[1]!, origin: "ai", evidence: intro[0] };
  return undefined;
}

function age(text: string): Found | undefined {
  const m =
    text.match(/\b(\d{1,3})[\s-]*(?:years?[\s-]*old|yrs? old|y\/o|taong gulang)\b/i) ??
    text.match(/\b(?:i am|i'm|im|age|aged)\s+(\d{1,3})\b(?!\s*(?:\/|out of|%|days?|weeks?|hours?|months?|minutes?|degrees))/i);
  if (!m || Number(m[1]) > 120) return undefined;
  return { value: m[1]!, origin: "ai", evidence: m[0] };
}

function location(text: string): Found | undefined {
  const m = text.match(/\b(?:(?:on|in|at|around|behind) (?:the |my )?)?(?:(?:left|right|lower|upper)(?:[\s-](?:left|right))? (?:side(?: of (?:my |the )?\w+)?|abdomen|stomach|belly|back|arm|leg|knee|ear|eye|shoulder)|(?:front|back|top|side) of (?:my |the )?head|forehead|temples?|behind (?:my |the )?eyes|all over|around (?:my |the )?(?:navel|belly button)|lower back|upper back)\b/i);
  return m ? { value: tidy(m[0]), origin: "ai", evidence: m[0] } : undefined;
}

function medications(text: string): Found | undefined {
  if (/\b(not (taking|on) any(thing)?|no (medications?|medicines?|meds)\b)/i.test(text)) return { value: "None reported", origin: "ai" };
  const named = [...text.matchAll(new RegExp(`\\b(${DRUGS})\\b`, "gi"))]
    .filter((m) => !isNegated(text, m.index) && !/allergic to\s*$/i.test(text.slice(0, m.index)));
  if (!named.length) return undefined;
  return { value: tidy([...new Set(named.map((m) => m[0].toLowerCase()))].join(", ")), origin: "ai", evidence: named[0]![0] };
}

function allergies(text: string): Found | undefined {
  if (/\bno (known )?(drug |food )?allerg(y|ies)\b|\bnot allergic\b/i.test(text)) return { value: "None reported", origin: "ai" };
  const m = text.match(/\ballergic to ([^.,;!?]+?)(?=\s+(?:and i\b|but\b)|[.,;!?]|$)/i);
  return m ? { value: tidy(m[1]!), origin: "ai", evidence: m[0] } : undefined;
}

function history(text: string): Found | undefined {
  const found = [...text.matchAll(new RegExp(`\\b(${CONDITIONS})\\b`, "gi"))].filter((m) => !isNegated(text, m.index));
  if (!found.length || !/\b(i have|i've|i am|i'm|diagnosed|history|my)\b/i.test(text)) return undefined;
  const names = found.map((m) => m[0].toLowerCase().replace(/^high blood( pressure)?$/, "high blood pressure"));
  return { value: tidy([...new Set(names)].join(", ")), origin: "ai", evidence: found[0]![0] };
}

export function extract(raw: string, asking?: FieldId): Extraction {
  const text = normalizeNumbers(raw.trim());
  const fields: Extraction["fields"] = {};
  const set = (id: FieldId, found: Found | undefined) => { if (found) fields[id] = found; };

  const { present, denied } = findSymptoms(text);
  set("name", name(text, asking));
  set("age", age(text));
  const time = timing(text);
  set("onset", time.onset);
  set("duration", time.duration);
  set("severity", severity(text));
  set("progression", progression(text));
  set("location", location(text));
  set("medications", medications(text));
  set("allergies", allergies(text));
  set("history", history(text));

  const span = text.match(new RegExp(`\\b(${DURATION})\\b(?!\\s+old)`, "i"));
  if (asking === "onset" && !fields.onset && span) {
    fields.onset = { value: `About ${span[1]} ago`, origin: "patient", evidence: raw };
    fields.duration = { value: span[1]!, origin: "patient", evidence: raw };
  }
  if (asking === "progression" && !fields.progression) {
    const short: [RegExp, string][] = [[/\bworse\b/i, "Getting worse"], [/\bbetter\b/i, "Getting better"], [/\bsame\b/i, "About the same"]];
    const hit = short.find(([re]) => re.test(text));
    if (hit) fields.progression = { value: hit[1], origin: "patient", evidence: raw };
  }

  const number = bareNumber(text);
  if (asking === "severity" && !fields.severity) {
    const inline = text.match(/\b(?:a|an|it's|its|about|around|maybe|like)\s+(10|\d)\b(?!\s*(?:days?|hours?|weeks?|months?|years?))/i);
    const score = number ?? (inline ? Number(inline[1]) : undefined);
    if (score !== undefined && score <= 10) fields.severity = { value: `${score} out of 10`, origin: "patient", evidence: raw };
  }
  if (asking === "age" && number !== undefined && number <= 120) fields.age = { value: String(number), origin: "patient", evidence: raw };
  if (asking === "name" && !fields.name) {
    const answer = text.replace(/^(?:(?:it's|its|i'm|i am|im|just|you can call me)\s+)+/i, "").replace(/[.!]+$/, "");
    const notAName = new RegExp(`\\b(${DRUGS}|${CONDITIONS}|yes|no|none|nope|not|why|what|skip)\\b`, "i");
    if (answer.split(/\s+/).length <= 4 && !/[?\d]/.test(answer) && !present.length && !notAName.test(answer))
      fields.name = { value: answer.replace(/(^|\s)\p{Ll}/gu, (c) => c.toUpperCase()), origin: "patient", evidence: raw };
  }
  return { fields, symptoms: present, denied };
}
