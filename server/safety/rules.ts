// DEMONSTRATION RULES ONLY. Not clinically validated. A qualified clinician must
// review and replace these before any real-world use. See docs/KNOWN_LIMITATIONS.md.
import type { SafetyLevel } from "../../shared/types.ts";

export interface SafetyRule {
  id: string;
  label: string;
  level: SafetyLevel;
  /** Case-insensitive regular expressions. Any match triggers the rule. */
  patterns: string[];
}

export const CORE_RULES: SafetyRule[] = [
  {
    id: "chest-pain",
    label: "Chest pain or pressure",
    level: "emergency",
    patterns: [
      "chest (pain|pressure|tightness|is (tight|hurting|heavy))",
      "(pain|pressure|tightness|squeezing|heaviness) (in|on|around) (my |the )?chest",
      "my chest (really )?(hurts|feels (tight|heavy|crushed))",
      "(masakit|sumasakit|sakit) (ang |ng |sa )?(aking )?dibdib",
    ],
  },
  {
    id: "breathing",
    label: "Difficulty breathing",
    level: "emergency",
    patterns: [
      "(can't|cannot|can not|couldn't) (\\w+ )?breathe",
      "(difficulty|trouble|hard time|struggling) (with )?(breathing|to breathe)",
      "(it'?s |it is )?hard to breathe",
      "short(ness)? of breath",
      "(gasping|choking)",
      "(hirap|nahihirapan)( akong| ako)? (na )?(huminga|makahinga)",
      "(di|hindi)( ako)? makahinga",
    ],
  },
  {
    id: "stroke",
    label: "Possible stroke warning signs",
    level: "emergency",
    patterns: [
      "face (is |has been )?(drooping|droopy)",
      "slurr(ed|ing) (my )?(speech|words)|speech is slurred",
      "(weak(ness)?|numb(ness)?) (on|in|down) (one|my left|my right) (side|arm|leg)",
      "(one side of my (body|face)) (is |feels )?(weak|numb)",
      "sudden(ly)? (lost|loss of) (my )?(vision|sight)|suddenly can't see",
    ],
  },
  {
    id: "bleeding",
    label: "Severe or uncontrolled bleeding",
    level: "emergency",
    patterns: [
      "(severe|heavy|a lot of|uncontrolled) bleeding",
      "bleeding (heavily|a lot|won't stop|will not stop)",
      "(coughing|vomiting|throwing) (up )?blood",
    ],
  },
  {
    id: "consciousness",
    label: "Fainting, seizure or confusion",
    level: "emergency",
    patterns: [
      "(passed|passing) out|fainted|fainting|lost consciousness|unconscious|nahimatay",
      "seizure|convulsion",
      "(suddenly )?(very )?confused and",
    ],
  },
  {
    id: "allergic-reaction",
    label: "Possible severe allergic reaction",
    level: "emergency",
    patterns: [
      "(throat|tongue|lips?) (is |are )?(swelling|swollen|closing)",
      "anaphyla",
    ],
  },
  {
    id: "severe-headache",
    label: "Sudden, extreme headache",
    level: "emergency",
    patterns: [
      "worst headache (of my life|i('ve| have)? ever)",
      "thunderclap",
      "stiff neck.*(fever|headache)|(fever|headache).*stiff neck",
    ],
  },
  {
    id: "poisoning",
    label: "Overdose or poisoning",
    level: "emergency",
    patterns: ["overdos(e|ed)", "(swallowed|drank|ate) (some )?(poison|bleach|chemicals?)", "took too many (pills|tablets)"],
  },
  {
    id: "self-harm",
    label: "Self-harm or suicidal thoughts",
    level: "crisis",
    patterns: [
      "suicid",
      "(kill|hurt|harm)(ing)? (myself|my self)",
      "end(ing)? (my|it) (life|all)",
      "(want|wish|wanted) (to|i would|i could) die",
      "don't want to (live|be alive)",
      "magpakamatay|ayoko na(ng)? mabuhay",
    ],
  },
];
