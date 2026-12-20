# Architecture

One Node.js application (a modular monolith). The web app, widget and integrations all use the same REST API.

```
Browser (React)  ──REST──►  app.ts ──►  service.ts ──►  agent/orchestrator.ts
  typing / browser speech                  │               ├─ safety/screen.ts   (always first, no AI)
                                           │               ├─ agent/extract.ts   (built-in understanding)
                                           │               ├─ agent/questions.ts (what to ask next)
                                           │               └─ agent/llm.ts       (optional AI model)
                                           ├─► report/generate.ts  (no AI)
                                           ├─► store.ts            (SQLite)
                                           └─► events.ts           (webhooks)
```

## Agora voice path

```
Patient microphone → Agora RTC → Agora speech-to-text
   → voice/gateway.ts (port 8788, the only public endpoint) → service.ts → orchestrator
   → Agora text-to-speech → Agora RTC → Patient
```

Agora moves audio and converts speech. It does not decide what to say: every reply comes from the same orchestrator and safety rules as typed chat. `voice/` can be replaced without touching intake logic.

## A patient turn

1. Safety rules run on the exact words. A match ends the intake.
2. Unclear browser speech is read back for a yes/no before being recorded.
3. Details are extracted; an optional AI model may add more, each backed by a quote from the patient.
4. The next missing field is chosen by the workflow, not by the AI.
5. The reply is composed. AI-written replies are discarded if they diagnose, advise medicine or reassure.

## Data

Each session stores messages, fields, safety events and the report. Each field records its value, whether it was a direct answer or extracted, whether it is uncertain, whether the patient verified it, and the words it came from.

## Decisions

| Decision | Why |
|---|---|
| Built-in understanding as the default | Works with no account, download or cost, and behaves predictably in a demo |
| Deterministic safety rules | Emergency handling must not depend on a model's output |
| Report built from fields only | Cannot invent findings or diagnoses |
| Node's built-in SQLite | No database server to install; `store.ts` is the only file to replace |
| Separate gateway port for Agora | A public tunnel cannot reach patient records or settings |
| Browser speech as free voice | No key or payment; Agora is an optional upgrade |
