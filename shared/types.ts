export type FieldId =
  | "name" | "age" | "chiefComplaint" | "symptoms" | "onset" | "duration" | "location"
  | "severity" | "progression" | "associated" | "history" | "medications" | "allergies"
  | "redFlagCheck" | "notes";

export const FIELD_LABELS: Record<FieldId, string> = {
  name: "Name or preferred identifier",
  age: "Age",
  chiefComplaint: "Chief complaint",
  symptoms: "Symptoms",
  onset: "Onset",
  duration: "Duration",
  location: "Location",
  severity: "Severity (patient-reported)",
  progression: "Progression",
  associated: "Associated symptoms",
  history: "Medical history",
  medications: "Current medications",
  allergies: "Allergies",
  redFlagCheck: "Warning-sign check",
  notes: "Additional information",
};

export interface IntakeField {
  value: string;
  /** "patient": a direct answer. "ai": extracted or interpreted from free text. */
  origin: "patient" | "ai";
  /** Needs clinician review (unsure answer, unclear speech, vague statement). */
  uncertain: boolean;
  /** Confirmed by the patient on the review screen. */
  verified: boolean;
  updatedAt: string;
  /** The patient's own words the value came from. */
  evidence?: string;
}

export type Fields = Partial<Record<FieldId, IntakeField>>;

export interface Message {
  id: string;
  role: "patient" | "assistant";
  text: string;
  at: string;
  inputMode?: "text" | "voice";
  urgent?: boolean;
}

export type SafetyLevel = "emergency" | "crisis";

export interface SafetyEvent {
  id: string;
  ruleId: string;
  label: string;
  level: SafetyLevel;
  statement: string;
  at: string;
  simulated: true;
}

export type SessionStatus = "intake" | "review" | "completed" | "urgent";

export interface CustomRule {
  id: string;
  label: string;
  phrases: string[];
  enabled: boolean;
}

export type WorkflowId = "general" | "brief" | "followup";

export interface AgentConfig {
  agentName: string;
  organizationName: string;
  welcomeMessage: string;
  language: "en-PH" | "en-US" | "en-GB";
  voiceName: string;
  speechRate: number;
  speakReplies: boolean;
  workflow: WorkflowId;
  requiredFields: FieldId[];
  reportSections: ReportSectionId[];
  disabledRuleIds: string[];
  customRules: CustomRule[];
}

export type ReportSectionId =
  | "patient" | "chiefComplaint" | "symptomSummary" | "timeline" | "history"
  | "medications" | "allergies" | "additional" | "missing" | "safety" | "verification";

export const REPORT_SECTION_LABELS: Record<ReportSectionId, string> = {
  patient: "Patient information",
  chiefComplaint: "Chief complaint",
  symptomSummary: "Symptom summary",
  timeline: "Symptom timeline",
  history: "Relevant medical history",
  medications: "Medications reported",
  allergies: "Allergies reported",
  additional: "Additional information",
  missing: "Missing information",
  safety: "Safety screening observations",
  verification: "Patient verification status",
};

export interface ReportItem {
  label: string;
  value: string;
  origin?: "patient" | "ai";
  uncertain?: boolean;
}

export interface Report {
  id: string;
  sessionId: string;
  generatedAt: string;
  notClinicallyValidated: true;
  organizationName: string;
  agentName: string;
  sections: { id: ReportSectionId; title: string; items: ReportItem[]; text?: string }[];
  safetyStatus: "no-warning-signs-matched" | "urgent-flag-raised";
  verificationStatus: "patient-verified" | "unverified";
  verifiedAt?: string;
  clinicianReviewRequired: true;
}

export interface Session {
  id: string;
  createdAt: string;
  updatedAt: string;
  status: SessionStatus;
  isSample: boolean;
  usedVoice: boolean;
  messages: Message[];
  fields: Fields;
  asking?: FieldId;
  /** How many times the current question has been asked. */
  asks: number;
  declined: FieldId[];
  /** Speech the assistant was unsure about, waiting for the patient to confirm. */
  pendingConfirm?: string;
  safetyEvents: SafetyEvent[];
  requiredFields: FieldId[];
  /** "builtin" or the model name that phrased the latest reply. */
  engine: string;
  aiUnavailable?: boolean;
  report?: Report;
}

export interface Health {
  ai: { provider: "builtin" | "external"; model: string; configured: boolean; backups: string[]; lastError?: string };
  agora: { configured: boolean; missing: string[] };
  webhook: { configured: boolean };
}

export interface WebhookEvent {
  id: string;
  type: "intake.started" | "safety.flagged" | "report.completed";
  createdAt: string;
  data: { sessionId: string; status: SessionStatus };
  delivery: "not-configured" | "delivered" | "failed";
}
