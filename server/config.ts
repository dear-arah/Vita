import { REPORT_SECTION_LABELS, type AgentConfig, type FieldId, type ReportSectionId, type WorkflowId } from "../shared/types.ts";
import { ALWAYS_REQUIRED, WORKFLOWS } from "./agent/questions.ts";

export const DEFAULT_CONFIG: AgentConfig = {
  agentName: "Vita",
  organizationName: "Sampaguita Community Clinic (demo)",
  welcomeMessage: "Hi, I'm Vita. I'll help you get ready for your consultation. In your own words, what's been bothering you?",
  language: "en-PH",
  voiceName: "",
  speechRate: 1,
  speakReplies: true,
  workflow: "general",
  requiredFields: WORKFLOWS.general.fields,
  reportSections: Object.keys(REPORT_SECTION_LABELS) as ReportSectionId[],
  disabledRuleIds: [],
  customRules: [],
};

export class InputError extends Error {}

const text = (value: unknown, fallback: string, max: number) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : fallback;

/** Accepts only known settings, so a bad request cannot corrupt the configuration. */
export function sanitizeConfig(input: unknown, current: AgentConfig): AgentConfig {
  if (!input || typeof input !== "object") throw new InputError("Settings must be an object");
  const next = input as Partial<AgentConfig>;
  const workflow: WorkflowId = next.workflow && next.workflow in WORKFLOWS ? next.workflow : current.workflow;
  const allowed = WORKFLOWS[workflow].fields;
  const requested: FieldId[] = Array.isArray(next.requiredFields) ? next.requiredFields : current.requiredFields;
  return {
    agentName: text(next.agentName, current.agentName, 40),
    organizationName: text(next.organizationName, current.organizationName, 80),
    welcomeMessage: text(next.welcomeMessage, current.welcomeMessage, 300),
    language: next.language === "en-US" || next.language === "en-GB" || next.language === "en-PH" ? next.language : current.language,
    voiceName: typeof next.voiceName === "string" ? next.voiceName.slice(0, 80) : current.voiceName,
    speechRate: typeof next.speechRate === "number" ? Math.min(1.5, Math.max(0.7, next.speechRate)) : current.speechRate,
    speakReplies: typeof next.speakReplies === "boolean" ? next.speakReplies : current.speakReplies,
    workflow,
    // Keep the workflow's question order.
    requiredFields: allowed.filter((f) => ALWAYS_REQUIRED.includes(f) || requested.includes(f)),
    reportSections: Array.isArray(next.reportSections)
      ? next.reportSections.filter((s): s is ReportSectionId => s in REPORT_SECTION_LABELS)
      : current.reportSections,
    disabledRuleIds: [],
    customRules: Array.isArray(next.customRules)
      ? next.customRules.slice(0, 20).map((r, i) => ({
          id: `custom-${i + 1}`,
          label: text(r?.label, "Custom rule", 60),
          phrases: Array.isArray(r?.phrases) ? r.phrases.filter((p): p is string => typeof p === "string" && p.trim().length >= 3).map((p) => p.trim().slice(0, 60)).slice(0, 20) : [],
          enabled: r?.enabled !== false,
        }))
      : current.customRules,
  };
}
