import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createLlm } from "./agent/llm.ts";
import { createApp } from "./app.ts";
import { createEvents } from "./events.ts";
import { seedSamples } from "./seed.ts";
import { createService } from "./service.ts";
import { createStore } from "./store.ts";
import { createVoice } from "./voice/agora.ts";
import { createAvatar } from "./voice/anam.ts";
import { createGateway } from "./voice/gateway.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
if (existsSync(`${root}.env`)) process.loadEnvFile(`${root}.env`);

const store = createStore(process.env.DATABASE_PATH || `${root}data/vita.db`);
await seedSamples(store);

const service = createService({ store, llm: createLlm(process.env), events: createEvents(process.env) });
const voice = createVoice({ service, env: process.env });
const avatar = createAvatar({ store, env: process.env });
const app = createApp({ service, voice, avatar, env: process.env, staticDir: `${root}dist` });

const port = Number(process.env.PORT) || 8787;
// Local only by default: this demo has no sign-in, so it must not be exposed to a network.
const host = process.env.HOST || "127.0.0.1";
app.listen(port, host, (error) => {
  if (error) {
    console.error(`Could not start Vita on port ${port}: ${error.message}\nSet PORT in .env to use another port.`);
    process.exit(1);
  }
  console.log(`\n  Vita is running: http://localhost:${port}\n  AI: ${service.aiModel() ?? "built-in assistant (no AI service needed)"}${service.aiBackups().length ? ` (backups: ${service.aiBackups().join(", ")})` : ""}\n  Press Ctrl+C to stop.\n`);
});

if (avatar.status().enabled) console.log(`  Talking avatar: on (${Math.floor(avatar.status().remainingSeconds / 60)} min left this month, ${avatar.status().sessionSeconds}s per session)`);

// The voice gateway only runs when Agora is configured.
if (voice.status().configured) {
  const gatewayPort = Number(process.env.AGORA_LLM_PORT) || 8788;
  createGateway({ service, voice }).listen(gatewayPort, "127.0.0.1", (error) => {
    if (error) console.error(`Agora voice gateway could not start on port ${gatewayPort}: ${error.message}`);
    else console.log(`  Agora voice gateway: http://localhost:${gatewayPort} (point your tunnel here)`);
  });
}
// Hang up any live Agora agent before exiting, so it does not keep using minutes.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void voice.stopAll().finally(() => process.exit(0)));
}
