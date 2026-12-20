import { useEffect, useState } from "react";
import type { Health, WebhookEvent } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { when } from "./Report.tsx";

const ENDPOINTS: [string, string, string][] = [
  ["POST", "/api/sessions", "Start an intake conversation"],
  ["POST", "/api/sessions/{id}/messages", "Send what the patient said; returns the reply and structured fields"],
  ["GET", "/api/sessions/{id}", "Read conversation, fields and status"],
  ["PATCH", "/api/sessions/{id}/fields", "Save the patient's corrections"],
  ["POST", "/api/sessions/{id}/confirm", "Confirm and generate the report"],
  ["GET", "/api/sessions/{id}/report", "Fetch the report as JSON"],
  ["GET", "/api/health", "Integration status"],
];

function Code({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <button
        type="button"
        className="button small"
        onClick={() => navigator.clipboard.writeText(children).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <pre>{children}</pre>
    </div>
  );
}

export function Developers() {
  const [health, setHealth] = useState<Health>();
  const [events, setEvents] = useState<WebhookEvent[]>([]);
  const [result, setResult] = useState("");
  const [running, setRunning] = useState(false);
  const origin = window.location.origin;

  const refresh = () => {
    api.health().then(setHealth).catch(() => setHealth(undefined));
    api.events().then(setEvents).catch(() => {});
  };
  useEffect(refresh, []);

  async function tryIt() {
    setRunning(true);
    try {
      const session = await api.createSession();
      const next = await api.send(session.id, "I have had a sore throat for 2 days", "text");
      setResult(JSON.stringify({
        id: next.id,
        status: next.status,
        reply: next.messages.at(-1)!.text,
        fields: Object.fromEntries(Object.entries(next.fields).map(([k, v]) => [k, v.value])),
      }, null, 2));
      refresh();
    } catch (e) {
      setResult((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  const statuses: [string, boolean, string][] = health ? [
    ["AI model", health.ai.configured && !health.ai.lastError, health.ai.lastError ? `Not responding: ${health.ai.lastError}` : health.ai.configured ? `Connected: ${health.ai.model}` : "Built-in assistant (no external AI)"],
    ["Agora voice", health.agora.configured, health.agora.configured ? "Configured (start a call to verify)" : `Not configured: ${health.agora.missing.join(", ")}`],
    ["Webhook", health.webhook.configured, health.webhook.configured ? "Sending events to your WEBHOOK_URL" : "Not configured (events are logged below)"],
  ] : [];

  return (
    <div className="page narrow">
      <div className="heading">
        <div>
          <h1>Developers</h1>
          <p className="muted">Add Vita to a clinic website or system. The API has no sign-in, so keep it on this computer.</p>
        </div>
      </div>

      <section className="card block statuses">
        <h2>Status</h2>
        <dl>
          {statuses.map(([name, ok, text]) => (
            <div key={name} className="item"><dt>{name}</dt><dd><em className={`tag ${ok ? "ok" : "warn"}`}>{ok ? "On" : "Off"}</em> {text}</dd></div>
          ))}
        </dl>
      </section>

      <section className="card block">
        <h2>Website widget</h2>
        <p>One line adds the assistant to any page.</p>
        <Code>{`<script src="${origin}/widget.js" defer></script>`}</Code>
        <a className="button" href="/widget-preview.html" target="_blank" rel="noreferrer">Preview on a clinic website</a>
      </section>

      <section className="card block">
        <h2>REST API</h2>
        <ul className="endpoints">
          {ENDPOINTS.map(([method, path, about]) => (
            <li key={method + path}><em className="tag ok">{method}</em><code>{path}</code><span className="muted">{about}</span></li>
          ))}
        </ul>
        <h3>Example request</h3>
        <Code>{`curl -X POST ${origin}/api/sessions

curl -X POST ${origin}/api/sessions/SESSION_ID/messages \\
  -H "content-type: application/json" \\
  -d '{"text": "I have had a sore throat for 2 days"}'`}</Code>
        <button className="button primary" onClick={tryIt} disabled={running}>{running ? "Running…" : "Run this request now"}</button>
        {result && <><h3>Live response (shortened)</h3><Code>{result}</Code></>}
      </section>

      <section className="card block">
        <h2>Webhooks</h2>
        <p>Events: <code>intake.started</code>, <code>safety.flagged</code>, <code>report.completed</code>. They carry IDs and status, never health details.</p>
        <Code>{`{
  "id": "b2f1c0de-…",
  "type": "report.completed",
  "createdAt": "2026-01-15T09:30:00.000Z",
  "data": { "sessionId": "9c9ae071-…", "status": "completed" }
}`}</Code>
        <div className="heading">
          <h3>Recent events on this computer</h3>
          <button className="button small" onClick={refresh}>Refresh</button>
        </div>
        {events.length ? (
          <ul className="rules">
            {events.map((e) => <li key={e.id}><code>{e.type}</code> <span className="muted">{when(e.createdAt)}</span> <em className="tag">{e.delivery}</em></li>)}
          </ul>
        ) : <p className="muted">No events since Vita started.</p>}
      </section>

      <p className="muted small">Mobile SDKs and healthcare record integrations (such as HL7 FHIR) are planned, not built.</p>
    </div>
  );
}
