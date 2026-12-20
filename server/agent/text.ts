const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** Speech recognisers often return numbers as words: "thirty four" -> "34". */
export function normalizeNumbers(text: string): string {
  const words = Object.keys(NUMBER_WORDS).join("|");
  return text
    .replace(/[’‘]/g, "'")
    .replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-](one|two|three|four|five|six|seven|eight|nine)\b/gi,
      (_, a: string, b: string) => String(NUMBER_WORDS[a.toLowerCase()]! + NUMBER_WORDS[b.toLowerCase()]!))
    .replace(new RegExp(`\\b(${words})\\b(?=\\s*(?:/|out of|years?\\b|yrs?\\b|days?\\b|weeks?\\b|months?\\b|hours?\\b|minutes?\\b))`, "gi"),
      (w) => String(NUMBER_WORDS[w.toLowerCase()]))
    .replace(new RegExp(`(\\b(?:out of|i am|i'm|age|aged)\\s+)(${words})\\b`, "gi"),
      (_, pre: string, w: string) => pre + NUMBER_WORDS[w.toLowerCase()]);
}

/** A bare spoken answer such as "seven" or "34". */
export function bareNumber(text: string): number | undefined {
  const t = normalizeNumbers(text).toLowerCase().replace(/[.!?,]/g, "").trim();
  if (t in NUMBER_WORDS) return NUMBER_WORDS[t];
  const m = t.match(/^(?:(?:about|around|maybe|i'd say|it's|its|probably|like|a|an|i am|i'm)\s+)*(\d{1,3})(?:\s*(?:years? old|years?))?$/);
  return m ? Number(m[1]) : undefined;
}

const NEGATOR = "(?:no|not|without|never|none|don't have|do not have|dont have|haven't had|have not had|denies|no signs? of|wala(?:ng)?|hindi)";

/**
 * True when the words just before position `index` negate what follows,
 * e.g. "no chest pain", "I don't have any fever or cough".
 * "Never had chest pain like this" is not a denial.
 * Deliberately narrow: when unsure we treat the statement as present.
 */
export function isNegated(text: string, index: number): boolean {
  const clause = text.slice(0, index).split(/[.;!?]|\bbut\b|\bhowever\b|\bpero\b/i).at(-1)!;
  const filler = "(?:\\s+(?:any|a|an|the|having|have|had|experiencing|feeling|felt|been|more|real|severe|bad|ng|na|akong|ako))*";
  // A negation only carries across a list that ends in "or"/"nor":
  // "no fever, cough or chest pain" is negated, "no fever, chest pain" is not.
  const item = "[\\w'-]+(?:\\s+[\\w'-]+){0,2}";
  const list = `(?:(?:${item}\\s*,\\s*)*${item}\\s+(?:or|nor)\\s+)?`;
  if (/\bnever\b/i.test(clause) && /\b(like (this|that)|this (bad|severe|much)|before|until)\b/i.test(text.slice(index))) return false;
  return new RegExp(`\\b${NEGATOR}\\b(?!\\s+(?:sure|certain))${filler}\\s*${list}(?:(?:any|a)\\s+)?$`, "i").test(clause);
}

export function tidy(text: string): string {
  const t = text.trim().replace(/\s+/g, " ").replace(/[.!\s]+$/, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
}
