import { useCallback, useEffect, useState } from "react";
import type { Session } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { Icon, Segmented } from "../ui.tsx";
import { STATUS_LABELS, when } from "./Report.tsx";

const FILTERS: [string, string, (s: Session) => boolean][] = [
  ["all", "All", () => true],
  ["completed", "Completed", (s) => s.status === "completed"],
  ["pending", "In progress", (s) => s.status === "intake" || s.status === "review"],
  ["flagged", "Flagged", (s) => s.safetyEvents.length > 0],
];

export function Dashboard() {
  const [sessions, setSessions] = useState<Session[]>();
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(() => {
    api.sessions().then((s) => { setSessions(s); setError(""); }).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  if (!sessions) return <div className="page center">{error ? <p className="alert">{error}</p> : <p className="muted">Loading…</p>}</div>;

  const count = (key: string) => sessions.filter(FILTERS.find((f) => f[0] === key)![2]).length;
  const completed = count("completed");
  const flagged = count("flagged");
  const metrics: [string, number, string, string][] = [
    ["Safety flags", flagged, "warning signs reported", flagged ? "bad" : ""],
    ["In progress", count("pending"), "waiting on the patient", ""],
    ["Completed", completed, sessions.length ? `${Math.round((completed / sessions.length) * 100)}% of intakes` : "none yet", ""],
    ["All intakes", sessions.length, `${sessions.filter((s) => s.usedVoice).length} used voice`, ""],
  ];
  // Flagged patients come first; the rest stay newest first.
  const rows = sessions
    .filter(FILTERS.find((f) => f[0] === filter)![2])
    .sort((a, b) => Number(b.status === "urgent") - Number(a.status === "urgent") || b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="page">
      <div className="heading">
        <div>
          <h1>Patient intakes</h1>
          <p className="muted">Stored on this computer. Flagged patients are listed first.</p>
        </div>
        {confirming ? (
          <div className="confirm">
            <span>Delete every intake?</span>
            <button className="button danger small" onClick={async () => { await api.reset(); setConfirming(false); load(); }}>Delete</button>
            <button className="button small" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        ) : (
          <button className="button small" onClick={() => setConfirming(true)} disabled={!sessions.length}>Delete all records</button>
        )}
      </div>
      {error && <p className="alert">{error}</p>}

      <div className="metrics">
        {metrics.map(([label, value, note, tone]) => (
          <div key={label} className={`card metric ${tone}`}><span>{label}</span><strong>{value}</strong><small>{note}</small></div>
        ))}
      </div>

      <section className="card list" aria-label="Recent intakes">
        <div className="filters">
          <h2>Recent</h2>
          <Segmented
            label="Filter intakes"
            value={filter}
            onChange={setFilter}
            options={FILTERS.map(([key, label]) => ({ value: key, label: <>{label} <b>{count(key)}</b></> }))}
          />
        </div>
        {rows.length ? (
          <ul className="rows">
            {rows.map((s) => (
              <li key={s.id} className={s.status === "urgent" ? "urgent-row" : ""}>
                <a className="row" href={`#/report/${s.id}`}>
                  <strong>{s.fields.name?.value ?? <span className="muted">Name not given</span>} {s.isSample && <em className="tag">sample</em>}</strong>
                  <span className="complaint">{s.fields.chiefComplaint?.value ?? s.messages.find((m) => m.role === "patient")?.text}</span>
                  <em className={`tag state ${STATUS_LABELS[s.status][1]}`}>{STATUS_LABELS[s.status][0]}</em>
                  <time dateTime={s.updatedAt}>{when(s.updatedAt)}</time>
                  <Icon name="chevron" size={16} />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{sessions.length ? "No intakes match this filter." : "No intakes yet. New patient conversations appear here."}</p>
        )}
      </section>
    </div>
  );
}
