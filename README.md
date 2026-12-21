# Vita

**Voice-first conversational AI for smarter telehealth intake.**

A patient talks or types about what's bothering them. Vita asks follow-up questions, organises the answers, watches for warning signs, lets the patient correct the summary, and produces a pre-consultation report for a clinician.

> **Demonstration only.** Vita is not a doctor or a medical device. It does not diagnose or prescribe, and its safety rules are not clinically validated. Use fictional patients only.

## What works today

- Text conversation with follow-up questions, no account and no paid service
- Voice conversation using your browser's built-in speech (Chrome, Edge or Safari)
- Live structured summary, with patient review and correction
- Warning-sign screening that stops the intake and shows emergency guidance
- Printable report (save as PDF) and structured JSON
- Provider dashboard, agent settings, developer preview and website widget
- Agora live voice: **built, but not yet tested with real Agora credentials**
- Optional talking avatar from Anam, with a monthly minute cap to protect the free plan ([details](docs/INTEGRATIONS.md#talking-avatar-from-anam-optional))

## Install (first time only)

1. Install **Node.js 24 or newer** (the LTS installer) from <https://nodejs.org>.
2. Open **Terminal**. On a Mac, press `Command + Space`, type `Terminal`, press Enter.
3. Download Vita. Skip this step if you already have the folder.

```bash
git clone https://github.com/dear-arah/Vita.git
```

4. Go into the folder. (If you already had it, type `cd ` then drag the folder onto the Terminal window and press Enter.)

```bash
cd Vita
```

5. Install what Vita needs.

```bash
npm install
```

## Start Vita

```bash
npm start
```

Wait for `Vita is running`, then open <http://localhost:8787>. Leave the Terminal window open while you use it. To stop, click the window and press `Control + C`.

## Settings file (optional)

Everything works without it. To connect Agora, an AI model or a webhook:

```bash
cp .env.example .env
```

Then open it, fill in values, and restart Vita.

```bash
open -e .env
```

| Setting | What it does |
|---|---|
| `PORT` | Change if 8787 is already in use |
| `AI_BASE_URL`, `AI_MODEL`, `AI_API_KEY` | Use an AI model to phrase replies |
| `GROQ_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY` | Backup AI models ([details](docs/INTEGRATIONS.md#backup-ai-models-optional)) |
| `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `AGORA_LLM_PUBLIC_URL` | Agora live voice |
| `ANAM_API_KEY` | Talking avatar. `ANAM_MONTHLY_MINUTES` and `ANAM_SESSION_SECONDS` set the caps |
| `WEBHOOK_URL`, `WEBHOOK_SECRET` | Send events to another system |

Step-by-step setup: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

## Troubleshooting

| Problem | Fix |
|---|---|
| `command not found: npm` | Install Node.js, then close and reopen Terminal |
| `port 8787` already in use | Vita may already be running. Otherwise set `PORT=8790` in `.env` |
| Page won't open | Check Terminal still shows Vita running |
| Microphone blocked | Click the icon in the browser's address bar, allow the microphone, reload |
| Voice does nothing | Use Chrome, Edge or Safari with an internet connection, or type instead |
| Old test conversations clutter the dashboard | **Provider → Delete all records**, then restart Vita to restore the samples |
| Want to reset settings too | Stop Vita, delete the `data` folder, start again |

## Built with

TypeScript, Node.js (with its built-in SQLite database), Express, React, Vite, the browser's Web Speech API, and Agora's RTC and Conversational AI SDKs.

## More

- [Presentation guide](docs/DEMO_GUIDE.md): what to show business partners
- [Architecture](docs/ARCHITECTURE.md)
- [Development](docs/DEVELOPMENT.md)
- [Integrations](docs/INTEGRATIONS.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
