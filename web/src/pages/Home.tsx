import { useState } from "react";
import { Sprites, type Placement } from "../sprites.tsx";
import { Icon, Logo, Segmented } from "../ui.tsx";
import "./home.css";

const HERO: Placement[] = [
  ["drop", 9, 16, 62, -10, [3, 2]],
  ["pill", 19, 3, 54, 0, [23, 6]],
  ["spark", 21, 26, 22, 0],
  ["heart", 4, 56, 54, -12, [44, 1]],
  ["plus", 17, 68, 34, 14],
  ["dot", 12, 42, 16, 0],
  ["sun", 83, 12, 64, 12, [82, 2]],
  ["moon", 92, 50, 52, -8, [63, 6]],
  ["check", 76, 4, 34, 0],
  ["bandage", 81, 66, 56, -6],
  ["pulse", 79, 33, 40, -8],
  ["spark", 85, 59, 18, 20],
];

const CLOSING: Placement[] = [
  ["heart", 10, 18, 40, -14, [8, 5]],
  ["pill", 16, 66, 48, 20],
  ["spark", 27, 34, 20, 0],
  ["sun", 84, 58, 50, -10, [78, 5]],
  ["check", 76, 16, 30, 0],
  ["drop", 91, 24, 34, 12],
];

const FINE_PRINT = "No sign-in. Not a doctor. In an emergency, call 911. Use fictional details only.";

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
        <Sprites items={HERO} />
        <h1>Walk in already heard.</h1>
        <p className="lede">Vita is a voice-first intake assistant. Talk or type before your consultation, check your answers, and your clinician starts with a clear summary.</p>
        <div className="actions">
          <a className="button primary big" href="#/intake"><Icon name="mic" />Start your intake</a>
          <a className="button big" href="#/dashboard">See the provider view</a>
        </div>
        <p className="fine">{FINE_PRINT}</p>
      </section>

      <Preview />

      <section aria-labelledby="features-title">
        <h2 id="features-title" className="section-title">From first word to report.</h2>
        <div className="bento">
          <div className="column">
            <article className="card feature">
              <div className="art tall">
                <p className="mini me">It started three days ago and<span className="dots"><i /><i /><i /></span></p>
                <span className="art-mic"><Icon name="mic" size={26} /></span>
              </div>
              <h3>Talk at your own pace</h3>
              <p>Words appear as you speak. Vita waits through pauses, so one sentence stays one answer.</p>
            </article>
            <article className="card feature">
              <div className="art">
                <ul className="mini-rows compact">
                  <li className="flag"><strong>Chest pain</strong><em className="tag bad">Urgent</em></li>
                  <li><strong>Sore throat</strong><em className="tag ok">Ready</em></li>
                </ul>
              </div>
              <h3>Flagged patients first</h3>
              <p>The provider list puts warning signs at the top, then the newest intakes.</p>
            </article>
          </div>
          <div className="column raised">
            <article className="card feature">
              <div className="art">
                <div className="mini-alert">
                  <b><Icon name="alert" size={16} />Get help now</b>
                  <span><Icon name="phone" size={14} />Call 911</span>
                </div>
              </div>
              <h3>Stops for warning signs</h3>
              <p>Fixed rules end the routine questions and show emergency guidance. The rules await clinical validation.</p>
            </article>
            <article className="card feature">
              <div className="art tall">
                <ul className="mini-fields">
                  <li><span>Onset</span>3 days ago<Icon name="check" size={16} /></li>
                  <li><span>Severity</span>6 out of 10<Icon name="check" size={16} /></li>
                  <li><span>Allergies</span>Penicillin<Icon name="check" size={16} /></li>
                </ul>
              </div>
              <h3>Patients check every answer</h3>
              <p>Correct anything before the report is created. Unsure answers stay marked for the clinician.</p>
            </article>
          </div>
          <div className="column">
            <article className="card feature">
              <div className="art">
                <div className="mini-report">
                  <Logo size={30} />
                  <div><b>Pre-consultation report</b><i /><i /><i /></div>
                </div>
              </div>
              <h3>A report clinicians can scan</h3>
              <p>Chief complaint, timeline, medicines and allergies, built only from what the patient said.</p>
            </article>
            <article className="card feature">
              <div className="art tall code-art">
                <code>&lt;script src="…/widget.js"&gt;<br />&lt;/script&gt;</code>
                <span className="button primary small" aria-hidden="true">Start your intake</span>
              </div>
              <h3>Fits a clinic website</h3>
              <p>One line adds the assistant to an existing page. An API and webhooks connect other systems.</p>
            </article>
          </div>
        </div>
      </section>

      <section className="card closing">
        <Sprites items={CLOSING} />
        <div className="orb large" aria-hidden="true"><Icon name="pulse" size={34} /></div>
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
