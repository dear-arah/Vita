import type { FieldId, Session, WorkflowId } from "../../shared/types.ts";
import { symptomByName } from "./extract.ts";

export const WORKFLOWS: Record<WorkflowId, { label: string; fields: FieldId[] }> = {
  general: {
    label: "General consultation",
    fields: ["chiefComplaint", "onset", "location", "severity", "progression", "associated", "name", "age", "history", "medications", "allergies", "redFlagCheck"],
  },
  brief: {
    label: "Quick intake",
    fields: ["chiefComplaint", "onset", "severity", "associated", "name", "allergies", "redFlagCheck"],
  },
  followup: {
    label: "Follow-up visit",
    fields: ["chiefComplaint", "onset", "progression", "name", "history", "medications", "allergies", "redFlagCheck"],
  },
};

/** Always collected, whatever the organisation configures. */
export const ALWAYS_REQUIRED: FieldId[] = ["chiefComplaint", "redFlagCheck"];

export const mainSymptom = (session: Session) =>
  session.fields.symptoms?.value.split(", ")[0]?.toLowerCase();

const complaintLabel = (session: Session) => {
  const s = mainSymptom(session);
  if (!s) return "problem";
  return s.startsWith("feeling") || s.startsWith("trouble") ? "problem" : s;
};

/** Location only matters for symptoms that sit somewhere on the body. */
export function isRelevant(field: FieldId, session: Session): boolean {
  if (field !== "location") return true;
  const s = mainSymptom(session);
  if (!s) return false;
  return symptomByName(s)?.local ?? s.endsWith(" pain");
}

export function nextField(session: Session): FieldId | undefined {
  return session.requiredFields.find(
    (f) => !session.fields[f] && !session.declined.includes(f) && isRelevant(f, session),
  );
}

export function question(field: FieldId, session: Session): string {
  const what = complaintLabel(session);
  const s = mainSymptom(session);
  const group = s ? symptomByName(s)?.group : undefined;
  switch (field) {
    case "chiefComplaint":
      return "What's been bothering you? Describe it in your own words.";
    case "onset":
      return `When did the ${what} start?`;
    case "location":
      if (s === "headache") return "Where do you feel the headache: one side, the front, the back, or all over?";
      if (s === "stomach pain") return "Which part of your stomach hurts most?";
      return `Where on your body do you feel the ${what}?`;
    case "severity":
      if (!s) return "How much is it affecting you: not much, moderately, or a lot?";
      if (group === "airway" || group === "fever" || group === "general")
        return `How much is the ${what} affecting you: mild, moderate, or severe?`;
      return `On a scale of 0 to 10, how bad is the ${what} at its worst?`;
    case "progression":
      return "Since it started, has it been getting better, getting worse, or staying about the same?";
    case "associated": {
      const examples: Record<string, string> = {
        head: "nausea, sensitivity to light, or changes in your vision",
        airway: "fever, a sore throat, or phlegm",
        gut: "nausea, vomiting, diarrhea, or loss of appetite",
        fever: "a cough, sore throat, chills, or body aches",
        skin: "fever, or anything new you've eaten or applied to your skin",
        body: "numbness, swelling, or difficulty moving",
        general: "changes in your sleep, appetite, or energy",
      };
      return `Have you noticed anything else along with it, such as ${examples[group ?? "general"]}?`;
    }
    case "name":
      return "What name should I put on your summary? A first name or nickname is fine.";
    case "age":
      return "How old are you?";
    case "history":
      return "Do you have any ongoing health conditions, such as asthma, diabetes, or high blood pressure?";
    case "medications":
      return "Are you taking any medicines at the moment, including anything for this?";
    case "allergies":
      return "Do you have any allergies, especially to medicines?";
    case "redFlagCheck":
      return "One last safety check. Right now, do you have chest pain, trouble breathing, fainting or confusion, weakness on one side, or heavy bleeding? Please answer yes or no.";
    default:
      return "Is there anything else you'd like your clinician to know?";
  }
}

export const WHY: Partial<Record<FieldId, string>> = {
  onset: "Knowing when it began helps your clinician judge how it is developing.",
  location: "Where you feel it helps your clinician know what to examine.",
  severity: "Your own rating helps your clinician track how much it affects you.",
  progression: "Whether it is changing matters for how soon you should be seen.",
  associated: "Other symptoms can change what your clinician wants to check.",
  name: "It is only used to label your summary.",
  age: "Some conditions and medicines depend on age.",
  history: "Existing conditions can affect your care.",
  medications: "Your clinician needs to know what you already take to avoid interactions.",
  allergies: "This helps prevent you being given something that could harm you.",
  redFlagCheck: "These signs can need emergency care, so I always check before finishing.",
};
