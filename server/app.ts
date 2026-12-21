// REST API. The web app, the widget and third-party integrations all use these routes.
import { existsSync } from "node:fs";
import express, { type ErrorRequestHandler } from "express";
import { FIELD_LABELS, REPORT_SECTION_LABELS, type Health, type Session } from "../shared/types.ts";
import { WORKFLOWS } from "./agent/questions.ts";
import { InputError } from "./config.ts";
import { CORE_RULES } from "./safety/rules.ts";
import { NotFoundError, type Service } from "./service.ts";
import type { Voice } from "./voice/agora.ts";
import { AvatarError, type Avatar } from "./voice/anam.ts";

export interface AppOptions {
  service: Service;
  voice: Voice;
  avatar?: Avatar;
  env?: NodeJS.ProcessEnv;
  staticDir?: string;
}

export function createApp({ service, voice, avatar, env = {}, staticDir }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));

  const id = (req: express.Request) => String(req.params.id);
  const found = (session: Session | undefined) => {
    if (!session) throw new NotFoundError("That session was not found. Start a new one.");
    return session;
  };

  app.get("/api/health", (_req, res) => {
    const health: Health = {
      ai: {
        provider: service.aiModel() ? "external" : "builtin",
        model: service.aiModel() ?? "Vita built-in assistant",
        configured: Boolean(service.aiModel()),
        backups: service.aiBackups(),
        ...(service.aiError() ? { lastError: service.aiError() } : {}),
      },
      agora: voice.status(),
      webhook: { configured: Boolean(env.WEBHOOK_URL) },
    };
    res.json(health);
  });

  const options = {
    workflows: WORKFLOWS,
    fieldLabels: FIELD_LABELS,
    reportSections: REPORT_SECTION_LABELS,
    coreRules: CORE_RULES.map(({ id, label, level }) => ({ id, label, level })),
  };
  app.get("/api/config", (_req, res) => { res.json({ config: service.config(), options }); });
  app.put("/api/config", (req, res) => { res.json({ config: service.updateConfig(req.body), options }); });

  app.post("/api/sessions", (_req, res) => { res.status(201).json(service.createSession()); });
  app.get("/api/sessions", (_req, res) => {
    res.json(service.listSessions().filter((s) => s.messages.some((m) => m.role === "patient")));
  });
  app.get("/api/sessions/:id", (req, res) => { res.json(found(service.getSession(id(req)))); });
  app.post("/api/sessions/:id/messages", async (req, res) => {
    const { text, inputMode, confidence } = req.body ?? {};
    res.json(await service.sendMessage(id(req), {
      text,
      inputMode: inputMode === "voice" ? "voice" : "text",
      confidence: typeof confidence === "number" ? confidence : undefined,
    }));
  });
  app.patch("/api/sessions/:id/fields", (req, res) => { res.json(service.updateFields(id(req), req.body?.fields)); });
  app.post("/api/sessions/:id/confirm", (req, res) => { res.json(service.confirm(id(req))); });
  app.get("/api/sessions/:id/report", (req, res) => {
    const session = found(service.getSession(id(req)));
    if (!session.report) throw new NotFoundError("This intake does not have a report yet.");
    res.json(session.report);
  });

  app.post("/api/sessions/:id/voice/start", async (req, res) => { res.json(await voice.start(id(req))); });
  app.post("/api/sessions/:id/voice/stop", async (req, res) => { await voice.stop(id(req)); res.status(204).end(); });

  // Talking avatar. The Anam key stays on the server; the page only gets a short-lived session token.
  app.get("/api/avatar", (_req, res) => {
    res.json(avatar?.status() ?? { enabled: false, remainingSeconds: 0, sessionSeconds: 0, busy: false });
  });
  app.post("/api/avatar/session", async (_req, res) => {
    if (!avatar) throw new AvatarError("The talking avatar is not set up.", 503);
    res.status(201).json(await avatar.start());
  });
  app.post("/api/avatar/session/:id/end", (req, res) => {
    avatar?.end(id(req), Number(req.body?.seconds));
    res.status(204).end();
  });

  app.get("/api/events", (_req, res) => { res.json(service.events.recent()); });
  app.post("/api/demo/reset", (_req, res) => { service.reset(); res.status(204).end(); });
  app.use("/api", () => { throw new NotFoundError("Unknown API route"); });

  if (staticDir && existsSync(staticDir)) app.use(express.static(staticDir));

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    const status = error instanceof NotFoundError ? 404 : error instanceof InputError ? 400 : error instanceof AvatarError ? error.status : (error.status ?? 500);
    const plain = status < 500 || error instanceof AvatarError;
    if (!plain) console.error(error);
    res.status(status).json({ error: plain ? error.message : "Something went wrong on the server." });
  };
  app.use(onError);
  return app;
}
