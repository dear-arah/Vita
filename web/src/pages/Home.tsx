import { useState, type CSSProperties } from "react";
import { Icon, Logo, Segmented } from "../ui.tsx";
import "./home.css";

const FINE_PRINT = "No sign-in. Not a doctor. In an emergency, call 911. Use fictional details only.";
const STEPS = ["Talk or type", "Check every answer", "Your clinician reads a summary", "Warning signs stop the questions"];
/** Bar heights, in percent, for the picture of a voice. */
const BARS = [22, 38, 30, 56, 74, 48, 92, 66, 40, 58, 100, 80, 52, 70, 36, 62, 46, 84, 60, 34, 50, 28, 18];

/** A still picture of the product, so a visitor sees it before trying it. */
function Preview() {
  const [view, setView] = useState<"patient" | "provider">("patient");
  return (
    <div className="preview">
      <div className="window" aria-label={`Example of the ${view} screen`}>
        <div className="window-bar" aria-hidden="true"><i /><i /><i /><span>{view === "patient" ? "Patient intake" : "Patient intakes"}</span></div>
        {view === "patient" ? (
          <div className="window-body patient-view">
            <div className="mini-chat">
              <p className="mini them">What's been bothering you?</p>
              <p className="mini me">I've had a headache since yesterday</p>
              <p className="mini them">Where do you feel it?</p>
              <p className="mini me hearing">Mostly on the left side and <span className="dots"><i /><i /><i /></span></p>
            </div>
            <ul className="mini-list">
              <li className="filled"><b><Icon name="check" size={12} /></b>Chief complaint<span>Headache</span></li>
              <li className="filled"><b><Icon name="check" size={12} /></b>Onset<span>Yesterday</span></li>
              <li className="current"><b />Location<span>Listening</span></li>
              <li><b />Severity</li>
              <li><b />Allergies</li>
            </ul>
          </div>
        ) : (
          <div className="window-body">
            <ul className="mini-rows">
              <li className="flag"><strong>Name not given</strong><span>Chest pain, short of breath</span><em className="tag bad">Urgent flag</em></li>
              <li><strong>Andrea</strong><span>Stomach pain since last night</span><em className="tag ok">Completed</em></li>
              <li><strong>Miguel</strong><span>Cough and sore throat, 3 days</span><em className="tag ok">Completed</em></li>
              <li><strong>Name not given</strong><span>Lower back pain since last week</span><em className="tag">In progress</em></li>
            </ul>
          </div>
        )}
      </div>
      <div className="preview-switch">
        <Segmented label="Preview" value={view} onChange={setView} options={[{ value: "patient", label: "Patient" }, { value: "provider", label: "Provider" }]} />
      </div>
    </div>
  );
}

export function Home() {
  return (
    <div className="home">
      <section className="hero">
        <div className="hero-title marked">
          <h1>Walk in already heard.</h1>
          <p className="eyebrow">Voice-first patient intake</p>
        </div>
        <div className="hero-grid">
          <div className="hero-copy">
            <p className="lede">Vita is a voice-first intake assistant. Talk or type before your consultation, check your answers, and your clinician starts with a clear summary.</p>
            <div className="actions">
              <a className="button primary big" href="#/intake"><Icon name="mic" />Start your intake</a>
              <a className="button big" href="#/dashboard">See the provider view</a>
            </div>
            <p className="fine">{FINE_PRINT}</p>
          </div>
          <div className="voice" aria-hidden="true">
            <p className="voice-label"><i />Listening</p>
            <div className="voice-bars">{BARS.map((height, i) => <i key={i} style={{ "--h": `${height}%`, animationDelay: `${(i % 7) * -160}ms` } as CSSProperties} />)}</div>
            <p className="voice-words">I've had a headache since yesterday<span className="dots"><i /><i /><i /></span></p>
          </div>
        </div>
        <ol className="strip">
          {STEPS.map((step, i) => <li key={step}><b aria-hidden="true">{String(i + 1).padStart(2, "0")}</b>{step}</li>)}
        </ol>
      </section>

      <div className="title-band"><h2 className="section-title">See both sides.</h2></div>
      <Preview />

      <section aria-labelledby="features-title">
        <div className="title-band marked"><h2 id="features-title" className="section-title">From first word to report.</h2></div>
        <div className="bento">
          <article className="feature">
            <b aria-hidden="true">01</b>
            <div className="art">
              <p className="mini me">It started three days ago and<span className="dots"><i /><i /><i /></span></p>
              <span className="art-mic"><Icon name="mic" size={26} /></span>
            </div>
            <h3>Talk at your own pace</h3>
            <p>Words appear as you speak. Vita waits through pauses, so one sentence stays one answer.</p>
          </article>
          <article className="feature">
            <b aria-hidden="true">02</b>
            <div className="art">
              <div className="mini-alert">
                <b><Icon name="alert" size={16} />Get help now</b>
                <span><Icon name="phone" size={14} />Call 911</span>
              </div>
            </div>
            <h3>Stops for warning signs</h3>
            <p>Fixed rules end the routine questions and show emergency guidance. The rules await clinical validation.</p>
          </article>
          <article className="feature">
            <b aria-hidden="true">03</b>
            <div className="art">
              <ul className="mini-fields">
                <li><span>Onset</span>3 days ago<Icon name="check" size={16} /></li>
                <li><span>Severity</span>6 out of 10<Icon name="check" size={16} /></li>
                <li><span>Allergies</span>Penicillin<Icon name="check" size={16} /></li>
              </ul>
            </div>
            <h3>Patients check every answer</h3>
            <p>Correct anything before the report is created. Unsure answers stay marked for the clinician.</p>
          </article>
          <article className="feature">
            <b aria-hidden="true">04</b>
            <div className="art">
              <div className="mini-report">
                <Logo size={30} />
                <div><b>Pre-consultation report</b><i /><i /><i /></div>
              </div>
            </div>
            <h3>A report clinicians can scan</h3>
            <p>Chief complaint, timeline, medicines and allergies, built only from what the patient said.</p>
          </article>
          <article className="feature">
            <b aria-hidden="true">05</b>
            <div className="art">
              <ul className="mini-rows compact">
                <li className="flag"><strong>Chest pain</strong><em className="tag bad">Urgent</em></li>
                <li><strong>Sore throat</strong><em className="tag ok">Ready</em></li>
              </ul>
            </div>
            <h3>Flagged patients first</h3>
            <p>The provider list puts warning signs at the top, then the newest intakes.</p>
          </article>
          <article className="feature">
            <b aria-hidden="true">06</b>
            <div className="art code-art">
              <code>&lt;script src="…/widget.js"&gt;<br />&lt;/script&gt;</code>
              <span className="button primary small" aria-hidden="true">Start your intake</span>
            </div>
            <h3>Fits a clinic website</h3>
            <p>One line adds the assistant to an existing page. An API and webhooks connect other systems.</p>
          </article>
        </div>
      </section>

      <section className="closing marked">
        <h2 className="section-title">Ready before the appointment.</h2>
        <p className="lede">Try the intake, then shape the questions for your clinic.</p>
        <div className="actions">
          <a className="button primary big" href="#/intake">Start your intake</a>
          <a className="button big" href="#/configuration">Configure your assistant</a>
        </div>
        <p className="fine">{FINE_PRINT}</p>
      </section>

      <footer className="footer">
        <span><Logo size={20} />Vita is not a medical device.</span>
        <nav aria-label="Footer">
          <a href="#/intake">Patient</a>
          <a href="#/dashboard">Provider</a>
          <a href="#/developers">Developers</a>
        </nav>
      </footer>
    </div>
  );
}
