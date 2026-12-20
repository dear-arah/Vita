import { useEffect, useState, type FormEvent } from "react";
import type { AgentConfig, FieldId, ReportSectionId, WorkflowId } from "../../../shared/types.ts";
import { api, type ConfigResponse } from "../api.ts";
import { canSpeak, speak } from "../voice/speech.ts";

const LOCKED: FieldId[] = ["chiefComplaint", "redFlagCheck"];
const LOCKED_SECTIONS: ReportSectionId[] = ["safety", "verification"];

export function Settings() {
  const [data, setData] = useState<ConfigResponse>();
  const [form, setForm] = useState<AgentConfig>();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [status, setStatus] = useState<{ ok: boolean; text: string }>();

  useEffect(() => {
    api.config().then((d) => { setData(d); setForm(d.config); }).catch((e) => setStatus({ ok: false, text: e.message }));
    if (!canSpeak) return;
    const load = () => setVoices(window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en")));
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);

  if (!data || !form) return <div className="page center">{status ? <p className="alert">{status.text}</p> : <p className="muted">Loading…</p>}</div>;

  const { options } = data;
  const set = (changes: Partial<AgentConfig>) => { setForm({ ...form, ...changes }); setStatus(undefined); };
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const rules = form.customRules;
  const editRule = (i: number, changes: Partial<AgentConfig["customRules"][number]>) =>
    set({ customRules: rules.map((r, j) => (j === i ? { ...r, ...changes } : r)) });

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      const next = await api.saveConfig({
        ...form!,
        customRules: form!.customRules.map((r) => ({ ...r, phrases: r.phrases.map((p) => p.trim()).filter(Boolean) })),
      });
      setData(next);
      setForm(next.config);
      setStatus({ ok: true, text: "Saved. New conversations use this configuration." });
    } catch (e) {
      setStatus({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <form className="page narrow" onSubmit={save}>
      <div className="heading">
        <div>
          <h1>Configuration</h1>
          <p className="muted">Name, voice, questions and safety rules for your assistant.</p>
        </div>
      </div>

      <section className="card block stack">
        <h2>Identity</h2>
        <label>Agent name<input value={form.agentName} maxLength={40} required onChange={(e) => set({ agentName: e.target.value })} /></label>
        <label>Organization name<input value={form.organizationName} maxLength={80} required onChange={(e) => set({ organizationName: e.target.value })} /></label>
        <label>Welcome message<textarea rows={3} maxLength={300} required value={form.welcomeMessage} onChange={(e) => set({ welcomeMessage: e.target.value })} /></label>
      </section>

      <section className="card block stack">
        <h2>Language and browser voice</h2>
        <label>Language
          <select value={form.language} onChange={(e) => set({ language: e.target.value as AgentConfig["language"] })}>
            <option value="en-PH">English (Philippines)</option>
            <option value="en-US">English (United States)</option>
            <option value="en-GB">English (United Kingdom)</option>
          </select>
        </label>
        <label>Voice
          <select value={form.voiceName} onChange={(e) => set({ voiceName: e.target.value })}>
            <option value="">Browser default</option>
            {voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
          </select>
        </label>
        <label>Speaking speed ({form.speechRate.toFixed(1)}×)
          <input type="range" min={0.7} max={1.5} step={0.1} value={form.speechRate} onChange={(e) => set({ speechRate: Number(e.target.value) })} />
        </label>
        <label className="switch-row">Read replies aloud during voice conversations<input type="checkbox" role="switch" checked={form.speakReplies} onChange={(e) => set({ speakReplies: e.target.checked })} /></label>
        <button type="button" className="button small" disabled={!canSpeak} onClick={() => speak(form.welcomeMessage, { language: form.language, voiceName: form.voiceName, rate: form.speechRate }, () => {})}>Play voice sample</button>
        <p className="muted small">Live calls through Agora use an English voice managed by Agora.</p>
      </section>

      <section className="card block">
        <h2>Intake workflow</h2>
        <label className="stack">Workflow
          <select
            value={form.workflow}
            onChange={(e) => {
              const workflow = e.target.value as WorkflowId;
              set({ workflow, requiredFields: options.workflows[workflow].fields });
            }}
          >
            {Object.entries(options.workflows).map(([id, w]) => <option key={id} value={id}>{w.label}</option>)}
          </select>
        </label>
        <h3>Information to collect</h3>
        <div className="switches">
          {options.workflows[form.workflow].fields.map((field) => (
            <label key={field} className="switch-row">
              <span>{options.fieldLabels[field]} {LOCKED.includes(field) && <em className="tag">always on</em>}</span>
              <input type="checkbox" role="switch" disabled={LOCKED.includes(field)} checked={LOCKED.includes(field) || form.requiredFields.includes(field)} onChange={() => set({ requiredFields: toggle(form.requiredFields, field) })} />
            </label>
          ))}
        </div>
      </section>

      <section className="card block">
        <h2>Report sections</h2>
        <div className="switches">
          {(Object.entries(options.reportSections) as [ReportSectionId, string][]).map(([id, title]) => (
            <label key={id} className="switch-row">
              <span>{title} {LOCKED_SECTIONS.includes(id) && <em className="tag">always on</em>}</span>
              <input type="checkbox" role="switch" disabled={LOCKED_SECTIONS.includes(id)} checked={LOCKED_SECTIONS.includes(id) || form.reportSections.includes(id)} onChange={() => set({ reportSections: toggle(form.reportSections, id) })} />
            </label>
          ))}
        </div>
      </section>

      <section className="card block">
        <h2>Safety rules</h2>
        <p className="note">Example rules, not clinically validated. A clinician must define your protocol before patient use.</p>
        <h3>Built-in rules (always on)</h3>
        <ul className="rules">{options.coreRules.map((r) => <li key={r.id}>{r.label} <em className="tag bad">{r.level}</em></li>)}</ul>
        <h3>Your extra rules</h3>
        {rules.map((rule, i) => (
          <div key={i} className="rule">
            <input aria-label="Rule name" placeholder="Rule name" value={rule.label} onChange={(e) => editRule(i, { label: e.target.value })} />
            <input aria-label="Trigger phrases" placeholder="Trigger phrases, separated by commas" value={rule.phrases.join(",")} onChange={(e) => editRule(i, { phrases: e.target.value.split(",") })} />
            <input type="checkbox" role="switch" aria-label="Rule on" checked={rule.enabled} onChange={(e) => editRule(i, { enabled: e.target.checked })} />
            <button type="button" className="button small" onClick={() => set({ customRules: rules.filter((_, j) => j !== i) })}>Remove</button>
          </div>
        ))}
        <button type="button" className="button small" disabled={rules.length >= 20} onClick={() => set({ customRules: [...rules, { id: "", label: "", phrases: [], enabled: true }] })}>Add rule</button>
      </section>

      <div className="savebar">
        <button className="button primary" type="submit">Save changes</button>
        {status && <span role="status" className={status.ok ? "tag ok" : "tag bad"}>{status.text}</span>}
      </div>
    </form>
  );
}
