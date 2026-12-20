# Integrations

## REST API

No authentication: local demonstration only.

| Method and path | Body | Returns |
|---|---|---|
| `POST /api/sessions` | | New session with welcome message |
| `POST /api/sessions/:id/messages` | `{"text": "...", "inputMode": "text"}` | Updated session |
| `GET /api/sessions/:id` | | Session |
| `PATCH /api/sessions/:id/fields` | `{"fields": {"onset": "Monday"}}` | Updated session |
| `POST /api/sessions/:id/confirm` | | Session with `report` |
| `GET /api/sessions/:id/report` | | Report JSON |
| `GET /api/health` | | Integration status |

Errors return `{"error": "message"}` with status 400, 404 or 500.

## Website widget

```html
<script src="http://localhost:8787/widget.js" defer></script>
```

## Webhooks

Set `WEBHOOK_URL`. Events: `intake.started`, `safety.flagged`, `report.completed`, with session ID and status only. With `WEBHOOK_SECRET` set, each request has `x-vita-signature: sha256=<HMAC of the body>`. There are no retries.

## Free local AI model with Ollama (optional)

1. Install from <https://ollama.com/download>.
2. Download a small model (1.9 GB). Larger models need more memory:

```bash
ollama pull qwen3.5:2b-q4_K_M
```

3. In `.env` set `AI_BASE_URL=http://localhost:11434/v1` and `AI_MODEL=qwen3.5:2b-q4_K_M`, then restart Vita. Vita turns the model's "thinking" off for Ollama.

If the model is slow or off, Vita carries on with its built-in assistant. Replies can take several seconds on older computers without a graphics processor. On a 4-core Intel MacBook with 16 GB, `qwen3.5:2b-q4_K_M` took about 3 to 6 seconds per reply, longer for the first one after a pause.

Other OpenAI-compatible services work with the same three settings. Check their current price and data terms first.

## Backup AI models (optional)

If the main model fails, is slow (more than 8 seconds) or gives a reply Vita cannot use, Vita asks a backup. If every model fails, the built-in assistant answers. Backups need a main model (`AI_BASE_URL` and `AI_MODEL`).

Add only the keys you have to `.env`, then restart Vita. They are tried in this order:

| Setting | Service | Cost | What happens to messages |
|---|---|---|---|
| `GROQ_API_KEY` | [Groq](https://console.groq.com) (`qwen/qwen3.8-27b`) | Free plan with daily limits | Not kept by default; may be logged for up to 30 days to fix faults or abuse |
| `GEMINI_API_KEY` | [Google Gemini](https://aistudio.google.com) (`gemini-3.5-flash-lite`) | Free tier with daily limits | Google may use them to improve its products, and people may read them |
| `XAI_API_KEY` | [xAI Grok](https://console.x.ai) (`grok-4.20-0309-non-reasoning`) | **Paid**: no free tier found | See xAI's terms |

- **Use fictional details only.** Google's terms say not to send sensitive or personal information to its free service, and not to use it to give medical advice. A real deployment needs services whose terms and agreements cover health data.
- A key billed to a paid account (Google billing, Groq Developer plan, xAI) can be charged.
- To use another model, set `GROQ_MODEL`, `GEMINI_MODEL` or `XAI_MODEL`.
- "Inaccurate" here means a reply that fails Vita's checks: wrong question, a diagnosis or advice, or a broken format. No check can tell whether a well-formed sentence is right.
- Safety warnings never depend on any of these models.

Checked 2026-12-21; limits and terms change.

## Agora live voice (optional)

**Cost, as published on 2026-12-20:** 10,000 RTC minutes free each month, and the [Conversational AI Engine page](https://www.agora.io/en/pricing/agora-conversational-ai-platform/) lists the first 300 minutes free, then US$0.10 per minute. It does not say whether the 300 renew monthly, and neither page says whether a card is required. Check [current pricing](https://www.agora.io/en/pricing/) before relying on it.

1. Sign in at <https://console.agora.io> and create a project that uses an **App Certificate**.
2. Make sure **Conversational AI Engine** is enabled for the project.
3. Put the App ID and App Certificate in `.env` (never in code or chat).
4. Agora's cloud must be able to reach Vita's voice gateway. A free Cloudflare quick tunnel does this without an account. Install it once:

```bash
brew install cloudflared
```

5. In a second Terminal window, keep this running:

```bash
cloudflared tunnel --url http://localhost:8788
```

6. Copy the `https://….trycloudflare.com` address it prints into `AGORA_LLM_PUBLIC_URL`, then restart Vita. The address changes each time the tunnel restarts.
7. Tap the microphone. You should see "Live call through Agora".

Only tunnel port **8788**. Never tunnel 8787: it has no sign-in.

Speech-to-text (Agora ARES) and the voice (MiniMax) are Agora-managed, so no other keys are needed. If a call cannot start, Vita says why and switches to browser voice.

## Talking avatar from Anam (optional)

A face and voice that speak Vita's replies. Vita's own agent still writes every word, so the warning-sign rules run before anything is spoken. Anam's built-in AI is switched off (`llmId` is `CUSTOMER_CLIENT_V1`).

**Plan limits, as published on anam.ai/pricing (page dated 2026-10-22, read 2026-12-21):** the Free plan has 30 minutes a month, 3 minutes per session and one session at a time, with no extra minutes and no card. **Its table says "Commercial use: No" for Free**, so use it for trials and presentations only and recheck the terms before anything else. Time is billed by the second from the moment a session starts, and a silent or idle avatar still uses minutes.

To switch it on, put your key in `.env` and restart:

```
ANAM_API_KEY=your-key
```

How Vita protects the allowance:

- The avatar never starts by itself. The patient taps the avatar button in the chat header.
- The key stays on the server. The page only receives a token that expires after 2 minutes.
- The server keeps a ledger of the seconds it hands out (`avatar_uses` in the database). It refuses new sessions once `ANAM_MONTHLY_MINUTES` (25 by default) is used, and allows one session at a time.
- Each session is capped at `ANAM_SESSION_SECONDS` (170 by default) by Anam and again by the page, which hangs up at the limit. It also hangs up 20 seconds after the intake finishes, and when the tab closes.
- A session that never reports back counts in full. The page's own time report cannot lower the count below the time that really passed.
- Anam is asked not to keep recordings or transcripts of the session.

The ledger counts only what Vita started. Minutes you use on Anam's own site or from another app are not counted, so the real balance is on <https://lab.anam.ai/subscription>. Anam offers no way to read the balance by API.

What leaves this computer: the text Vita speaks (including the patient's own words if Vita repeats them) goes to Anam to be turned into speech and video. The avatar does not listen: Vita still uses the browser microphone, or Agora.

A different face or voice: list them with `GET https://api.anam.ai/v1/avatars` and `GET https://api.anam.ai/v1/voices`, then set `ANAM_AVATAR_ID` and `ANAM_VOICE_ID`.
