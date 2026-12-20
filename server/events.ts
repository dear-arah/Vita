// Webhook events. Payloads carry identifiers and status only, never health details.
import { createHmac } from "node:crypto";
import type { Session, WebhookEvent } from "../shared/types.ts";

export interface Events {
  emit(type: WebhookEvent["type"], session: Session): void;
  recent(): WebhookEvent[];
}

export function createEvents(env: NodeJS.ProcessEnv = {}): Events {
  const log: WebhookEvent[] = [];
  const url = env.WEBHOOK_URL?.trim();
  return {
    recent: () => log,
    emit(type, session) {
      const event: WebhookEvent = {
        id: crypto.randomUUID(),
        type,
        createdAt: new Date().toISOString(),
        data: { sessionId: session.id, status: session.status },
        delivery: "not-configured",
      };
      log.unshift(event);
      log.length = Math.min(log.length, 20);
      if (!url) return;
      const { delivery: _, ...payload } = event;
      const body = JSON.stringify(payload);
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (env.WEBHOOK_SECRET) headers["x-vita-signature"] = `sha256=${createHmac("sha256", env.WEBHOOK_SECRET).update(body).digest("hex")}`;
      fetch(url, { method: "POST", headers, body, signal: AbortSignal.timeout(5000) })
        .then((r) => { event.delivery = r.ok ? "delivered" : "failed"; })
        .catch(() => { event.delivery = "failed"; });
    },
  };
}
