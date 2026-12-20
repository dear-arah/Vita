// Fictional sample intakes so the provider dashboard is not empty on first run.
// They are produced by running these scripts through the real intake agent.
import { createService } from "./service.ts";
import type { Store } from "./store.ts";

const SAMPLES: { hoursAgo: number; confirm: boolean; lines: string[] }[] = [
  { hoursAgo: 50, confirm: true, lines: ["I've had a cough and a sore throat for 3 days", "moderate", "getting better", "a little fever last night", "Sample: Miguel", "41", "none", "vitamins", "no allergies", "no"] },
  { hoursAgo: 26, confirm: true, lines: ["My stomach has been hurting since last night", "upper abdomen", "5 out of 10", "comes and goes", "some nausea", "Sample: Andrea", "29", "I have gerd", "antacid", "I'm allergic to ibuprofen", "no"] },
  { hoursAgo: 5, confirm: false, lines: ["I have lower back pain since last week", "lower back", "4"] },
  { hoursAgo: 2, confirm: false, lines: ["I have chest pain and I feel short of breath"] },
];

export async function seedSamples(store: Store) {
  if (store.listSessions().length) return;
  const service = createService({ store });
  for (const sample of SAMPLES) {
    const { id } = service.createSession({ isSample: true });
    for (const text of sample.lines) await service.sendMessage(id, { text });
    if (sample.confirm) service.confirm(id);
    const session = store.getSession(id)!;
    session.createdAt = session.updatedAt = new Date(Date.now() - sample.hoursAgo * 3_600_000).toISOString();
    store.saveSession(session);
  }
}
