# Development

| Command | Purpose |
|---|---|
| `npm start` | Build the web app and run Vita on port 8787 |
| `npm run dev` | Auto-reload mode; open <http://localhost:5173> |
| `npm test` | Intake, safety and API tests (fictional cases) |
| `npm run typecheck` | Type checking |

Node 24+ runs the server's TypeScript directly, so there is no server build step.

## Layout

- `server/`: API, agent, safety, reports, storage, voice
- `shared/`: types used by server and web
- `web/`: React app
- `public/`: widget script and sample clinic page
- `tests/`: Node's built-in test runner

## Changing behaviour

- Symptoms the built-in assistant knows: `server/agent/extract.ts`
- Questions and workflows: `server/agent/questions.ts`
- Safety rules: `server/safety/rules.ts`. Add a test in `tests/safety.test.ts` for every change.

## Git

`main` holds presentable versions, `develop` collects finished work, and changes are made on `feature/…` or `fix/…` branches. Do not commit `.env` or `data/`.

## Agora reference

`skills-lock.json` pins the official Agora Skills. To install them locally: `npx skills add AgoraIO/skills`.
