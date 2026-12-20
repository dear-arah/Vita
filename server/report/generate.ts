// Builds the report only from recorded fields. No AI writes any part of it, so it
// cannot add a diagnosis or a detail the patient never gave.
import {
  FIELD_LABELS, REPORT_SECTION_LABELS,
  type AgentConfig, type FieldId, type Report, type ReportItem, type ReportSectionId, type Session,
} from "../../shared/types.ts";
import { isRelevant } from "../agent/questions.ts";

export function generateReport(session: Session, config: AgentConfig, verified: boolean): Report {
  const now = new Date().toISOString();
  const item = (id: FieldId, label = FIELD_LABELS[id]): ReportItem => {
    const f = session.fields[id];
    if (!f) return { label, value: session.declined.includes(id) ? "Not answered" : "Not collected" };
    return { label, value: f.value, origin: f.origin, uncertain: f.uncertain };
  };

  const symptoms = session.fields.symptoms?.value;
  const summary = [
    symptoms ? `Reports ${symptoms}.` : session.fields.chiefComplaint ? `Reports: “${session.fields.chiefComplaint.value}”.` : "No symptoms recorded.",
    session.fields.onset ? `Onset: ${session.fields.onset.value}.` : "",
    session.fields.location ? `Location: ${session.fields.location.value}.` : "",
    session.fields.severity ? `Severity (self-rated): ${session.fields.severity.value}.` : "",
    session.fields.progression ? `Course: ${session.fields.progression.value}.` : "",
  ].filter(Boolean).join(" ");

  const missing: ReportItem[] = session.requiredFields
    .filter((id) => !session.fields[id] && isRelevant(id, session))
    .map((id) => ({ label: FIELD_LABELS[id], value: session.declined.includes(id) ? "Not answered" : "Not collected" }));
  const uncertain: ReportItem[] = (Object.keys(session.fields) as FieldId[])
    .filter((id) => session.fields[id]!.uncertain)
    .map((id) => ({ label: `${FIELD_LABELS[id]} (uncertain)`, value: session.fields[id]!.value, uncertain: true }));

  const safety: ReportItem[] = session.safetyEvents.length
    ? session.safetyEvents.map((e) => ({ label: `${e.label} (simulated safety event)`, value: `Patient said: “${e.statement}”` }))
    : [{ label: "Demonstration rules", value: "No warning-sign rule matched. This does not mean the patient is safe." }];
  if (session.fields.redFlagCheck) safety.push(item("redFlagCheck"));

  const content: Record<ReportSectionId, { items: ReportItem[]; text?: string }> = {
    patient: { items: [item("name"), item("age")] },
    chiefComplaint: { items: [item("chiefComplaint", "In the patient's words")] },
    symptomSummary: { items: [item("symptoms"), item("location"), item("severity"), item("associated")], text: summary },
    timeline: { items: [item("onset"), item("duration"), item("progression")] },
    history: { items: [item("history")] },
    medications: { items: [item("medications")] },
    allergies: { items: [item("allergies")] },
    additional: { items: session.fields.notes ? [item("notes")] : [] },
    missing: { items: [...missing, ...uncertain] },
    safety: { items: safety },
    verification: {
      items: [
        { label: "Patient verification", value: verified ? "Reviewed and confirmed by the patient" : "Not verified by the patient" },
        { label: "Clinician review", value: "Required. This is not a diagnosis." },
      ],
    },
  };

  // Safety and verification are always included.
  const wanted = new Set<ReportSectionId>([...config.reportSections, "safety", "verification"]);
  const order = Object.keys(REPORT_SECTION_LABELS) as ReportSectionId[];
  return {
    id: session.report?.id ?? `VITA-${session.id.slice(0, 8).toUpperCase()}`,
    sessionId: session.id,
    generatedAt: now,
    demonstrationOnly: true,
    organizationName: config.organizationName,
    agentName: config.agentName,
    sections: order.filter((id) => wanted.has(id)).map((id) => ({ id, title: REPORT_SECTION_LABELS[id], ...content[id] })),
    safetyStatus: session.safetyEvents.length ? "urgent-flag-raised" : "no-warning-signs-matched",
    verificationStatus: verified ? "patient-verified" : "unverified",
    ...(verified ? { verifiedAt: now } : {}),
    clinicianReviewRequired: true,
  };
}
