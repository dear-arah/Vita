import { useEffect, useState } from "react";
import type { ReportItem, Session } from "../../../shared/types.ts";
import { api } from "../api.ts";

export const STATUS_LABELS: Record<Session["status"], [string, string]> = {
  intake: ["In progress", ""],
  review: ["Awaiting patient review", "warn"],
  completed: ["Completed", "ok"],
  urgent: ["Urgent flag", "bad"],
};

export const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Item({ item }: { item: ReportItem }) {
  const empty = item.value === "Not collected" || item.value === "Not answered";
  return (
    <div className="item">
      <dt>{item.label}</dt>
      <dd className={empty ? "muted" : ""}>
        {item.value}{" "}
        {item.uncertain && <em className="tag warn">uncertain</em>}
        {item.origin && <em className="tag">{item.origin === "patient" ? "patient answer" : "AI-extracted"}</em>}
      </dd>
    </div>
  );
}

function Transcript({ session }: { session: Session }) {
  return (
    <details className="card block no-print" open={!session.report}>
      <summary>Conversation transcript ({session.messages.length} messages)</summary>
      {session.messages.map((m) => (
        <p key={m.id} className="line"><b>{m.role === "patient" ? "Patient" : "Assistant"}</b> {m.text}</p>
      ))}
    </details>
  );
}

export function ReportPage({ id }: { id: string }) {
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState("");

  useEffect(() => {
    api.session(id).then(setSession).catch((e) => setError(e.message));
  }, [id]);

  if (error) return <div className="page center"><p className="alert">{error}</p><a className="button" href="#/dashboard">Back to provider demo</a></div>;
  if (!session) return <div className="page center"><p className="muted">Loading report…</p></div>;

  const report = session.report;
  const [statusText, statusTone] = STATUS_LABELS[session.status];

  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
    link.download = `${report!.id}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className="page narrow">
      <div className="toolbar no-print">
        <a className="button" href="#/dashboard">← Provider demo</a>
        <a className="button" href="#/">Patient assistant</a>
        {report && (
          <>
            <button className="button" onClick={download}>Download JSON</button>
            <button className="button primary" onClick={() => window.print()}>Print or save as PDF</button>
          </>
        )}
      </div>

      {report ? (
        <article className="card report">
          <header>
            <div>
              <h1>Pre-consultation report</h1>
              <p className="muted">{report.organizationName} · prepared with {report.agentName}</p>
              <p className="muted small">{report.id} · {when(report.generatedAt)}{session.isSample && " · Sample record"}</p>
            </div>
            <div className="badges">
              <em className={`tag ${statusTone}`}>{statusText}</em>
              <em className={`tag ${report.verificationStatus === "patient-verified" ? "ok" : "warn"}`}>
                {report.verificationStatus === "patient-verified" ? "Patient verified" : "Unverified"}
              </em>
              <em className="tag warn">Clinician review required</em>
            </div>
          </header>
          <p className="disclaimer">Demonstration only, with fictional data. Patient-reported information, not a diagnosis or a validated triage result.</p>
          {report.safetyStatus === "urgent-flag-raised" && (
            <p className="urgent-banner" role="alert">A demonstration warning-sign rule was matched. See safety screening observations.</p>
          )}
          <div className="sections">
            {report.sections.map((section) => (
              <section key={section.id} className={section.id === "safety" && report.safetyStatus === "urgent-flag-raised" ? "flag" : ""}>
                <h2>{section.title}</h2>
                {section.text && <p>{section.text}</p>}
                {section.items.length ? (
                  <dl>{section.items.map((item, i) => <Item key={i} item={item} />)}</dl>
                ) : (
                  <p className="muted">{section.id === "missing" ? "Nothing outstanding." : "None."}</p>
                )}
              </section>
            ))}
          </div>
        </article>
      ) : (
        <article className="card report">
          <header>
            <div>
              <h1>Intake without a report yet</h1>
              <p className="muted small">Started {when(session.createdAt)}{session.isSample && " · Sample record"}</p>
            </div>
            <em className={`tag ${statusTone}`}>{statusText}</em>
          </header>
          <p>The report is created when the patient reviews and confirms the summary.</p>
          <dl>
            {Object.entries(session.fields).map(([key, field]) => (
              <Item key={key} item={{ label: key.replace(/([A-Z])/g, " $1").toLowerCase(), value: field.value, origin: field.origin, uncertain: field.uncertain }} />
            ))}
          </dl>
        </article>
      )}
      <Transcript session={session} />
    </div>
  );
}
