import { useCallback, useEffect, useState } from "react";
import type { Session } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { STATUS_LABELS, when } from "./Report.tsx";

const FILTERS: [string, string, (s: Session) => boolean][] = [
  ["all", "All", () => true],
  ["completed", "Completed", (s) => s.status === "completed"],
  ["pending", "Pending", (s) => s.status === "intake" || s.status === "review"],
  ["flagged", "Safety flags", (s) => s.safetyEvents.length > 0],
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

  const count = (test: (s: Session) => boolean) => sessions.filter(test).length;
  const completed = count((s) => s.status === "completed");
  const metrics: [string, number | string, string][] = [
    ["Intake sessions", sessions.length, `${count((s) => s.isSample)} samples`],
    ["Completed", completed, sessions.length ? `${Math.round((completed / sessions.length) * 100)}% of sessions` : "—"],
    ["Pending reports", count(FILTERS[2]![2]), "awaiting patient"],
    ["Safety flags", count(FILTERS[3]![2]), "simulated events"],
    ["Voice sessions", count((s) => s.usedVoice), "used the microphone"],
  ];
  const rows = sessions.filter(FILTERS.find((f) => f[0] === filter)![2]);

  return (
    <div className="page">
      <div className="heading">
        <div>
          <h1>Provider demo</h1>
          <p className="muted">Intakes on this computer. All records are fictional demonstration data.</p>
        </div>
        {confirming ? (
          <div className="toolbar">
            <span className="small">Delete all demo intakes?</span>
            <button className="button danger small" onClick={async () => { await api.reset(); setConfirming(false); load(); }}>Delete</button>
            <button className="button small" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        ) : (
          <button className="button small" onClick={() => setConfirming(true)} disabled={!sessions.length}>Clear demo data</button>
        )}
      </div>
      {error && <p className="alert">{error}</p>}

      <div className="metrics">
        {metrics.map(([label, value, note]) => (
          <div key={label} className="card metric"><span>{label}</span><strong>{value}</strong><small className="muted">{note}</small></div>
        ))}
      </div>

      <section className="card block">
        <div className="heading">
          <h2>Recent patient intakes</h2>
          <div className="tabs" role="group" aria-label="Filter intakes">
            {FILTERS.map(([key, label]) => (
              <button key={key} className="button small" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Patient</th><th>Chief complaint</th><th>Status</th><th>Updated</th><th><span className="sr">Open</span></th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td>{s.fields.name?.value ?? <span className="muted">Not given</span>} {s.isSample && <em className="tag">sample</em>}</td>
                    <td className="complaint">{s.fields.chiefComplaint?.value ?? s.messages.find((m) => m.role === "patient")?.text}</td>
                    <td><em className={`tag ${STATUS_LABELS[s.status][1]}`}>{STATUS_LABELS[s.status][0]}</em></td>
                    <td className="nowrap">{when(s.updatedAt)}</td>
                    <td><a className="button small" href={`#/report/${s.id}`}>{s.report ? "Open report" : "View"}</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted empty">{sessions.length ? "Nothing matches this filter." : "No intakes yet. Try the patient assistant and they'll appear here."}</p>
        )}
      </section>
    </div>
  );
}
