// Developer mode: API with auto-restart plus the web app with hot reload.
import { spawn } from "node:child_process";

for (const args of [["node", "--watch", "server/index.ts"], ["npx", "vite"]]) {
  spawn(args[0], args.slice(1), { stdio: "inherit" }).on("exit", (code) => process.exit(code ?? 0));
}
