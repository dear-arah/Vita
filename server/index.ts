import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createLlm } from "./agent/llm.ts";
import { createApp } from "./app.ts";
import { createEvents } from "./events.ts";
import { seedSamples } from "./seed.ts";
import { createService } from "./service.ts";
import { createStore } from "./store.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
if (existsSync(`${root}.env`)) process.loadEnvFile(`${root}.env`);

const store = createStore(process.env.DATABASE_PATH || `${root}data/vita.db`);
await seedSamples(store);

const service = createService({ store, llm: createLlm(process.env), events: createEvents(process.env) });
const app = createApp({ service, env: process.env, staticDir: `${root}dist` });

const port = Number(process.env.PORT) || 8787;
// Local only by default: this demo has no sign-in, so it must not be exposed to a network.
const host = process.env.HOST || "127.0.0.1";
app.listen(port, host, (error) => {
  if (error) {
    console.error(`Could not start Vita on port ${port}: ${error.message}\nSet PORT in .env to use another port.`);
    process.exit(1);
  }
  console.log(`\n  Vita is running: http://localhost:${port}\n  AI: ${service.aiModel() ?? "built-in assistant (no AI service needed)"}\n  Press Ctrl+C to stop.\n`);
});
