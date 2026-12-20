// Rules for speech that arrives in pieces, used by the server and the browser.

const words = (text: string) => text.toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{N}']+/gu, " ").trim().split(" ").filter(Boolean);

export const wordCount = (text: string) => words(text).length;
export const sameSpeech = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

/** True when `longer` is `shorter` with more said after it. The last word of `shorter` may be half-heard. */
export function extendsSpeech(longer: string, shorter: string): boolean {
  const [long, short] = [words(longer), words(shorter)];
  if (!short.length || sameSpeech(longer, shorter) || long.length < short.length) return false;
  return short.every((word, i) => (i === short.length - 1 ? long[i]!.startsWith(word) : long[i] === word));
}

/** Adds a newly heard segment. Some browsers repeat everything so far instead of only the new words. */
export function joinSpeech(sofar: string, next: string): string {
  if (!sofar || extendsSpeech(next, sofar) || sameSpeech(sofar, next)) return next;
  return `${sofar} ${next}`;
}

const UNFINISHED = /([,…-]|\b(and|but|or|so|because|since|um+|uh+|er|like|also|then|the|a|an|to|of|with|for|about|my|is|it's|i|i'm|i've))\s*$/i;

/** How long the browser voice path waits in silence before treating a phrase as finished. */
export const settleDelay = (text: string) => (UNFINISHED.test(text.trim()) ? 3200 : 1600);

export interface Caption {
  text: string;
  startedAt: number;
  /** Vita has started replying to these words. */
  answered: boolean;
}

/** Whether words still being heard should be shown, or are already a message in the conversation. */
export function captionVisible(caption: Caption, messages: { role: string; text: string; at: string }[]): boolean {
  const recorded = messages.filter((m) => m.role === "patient" && Date.parse(m.at) >= caption.startedAt - 1000);
  if (caption.answered && recorded.length) return false;
  return !recorded.some((m) => sameSpeech(m.text, caption.text) || extendsSpeech(m.text, caption.text));
}

/**
 * What the patient has said since Vita last finished a reply. A reply that was cut off
 * doesn't count: the patient was still talking.
 */
export function openSpeech(items: { patient: boolean; turn: number; text: string; interrupted: boolean }[]): { text: string; turn: number } | undefined {
  const pieces: { turn: number; text: string }[] = [];
  for (const item of [...items].reverse()) {
    if (item.patient) pieces.unshift(item);
    else if (!item.interrupted) break;
  }
  if (!pieces.length) return undefined;
  return { text: pieces.reduce((all, piece) => joinSpeech(all, piece.text.trim()), ""), turn: pieces[0]!.turn };
}
