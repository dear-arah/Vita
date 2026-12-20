// Local persistence using SQLite built into Node. Swap this file to move to a
// production database; nothing else touches storage.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { AgentConfig, Session } from "../shared/types.ts";

export interface Store {
  getSession(id: string): Session | undefined;
  saveSession(session: Session): void;
  listSessions(): Session[];
  clearSessions(): void;
  getConfig(): Partial<AgentConfig> | undefined;
  saveConfig(config: AgentConfig): void;
}

export function createStore(path: string): Store {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, data TEXT NOT NULL);
  `);
  const parse = <T>(row: unknown) => (row ? (JSON.parse((row as { data: string }).data) as T) : undefined);
  return {
    getSession: (id) => parse<Session>(db.prepare("SELECT data FROM sessions WHERE id = ?").get(id)),
    saveSession(session) {
      db.prepare("INSERT INTO sessions (id, updated_at, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET updated_at = excluded.updated_at, data = excluded.data")
        .run(session.id, session.updatedAt, JSON.stringify(session));
    },
    listSessions: () => db.prepare("SELECT data FROM sessions ORDER BY updated_at DESC LIMIT 200").all().map((r) => parse<Session>(r)!),
    clearSessions: () => db.exec("DELETE FROM sessions"),
    getConfig: () => parse<Partial<AgentConfig>>(db.prepare("SELECT data FROM settings WHERE key = 'config'").get()),
    saveConfig(config) {
      db.prepare("INSERT INTO settings (key, data) VALUES ('config', ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data").run(JSON.stringify(config));
    },
  };
}
