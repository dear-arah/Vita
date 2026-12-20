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
      "chest (pains?|pressure|tightness)",
      "chest (really )?(hurts|(is|has been|feels) (very |really )?(tight|hurting|heavy|painful|sore|crushed))",
      "(pains?|pressure|tightness|squeezing|heaviness) (in|on|around) ((the |my )?(left|right|middle|cent(er|re)|upper|lower)( side| part)?( of)? )?(my |the )?chest",
      "(masakit|sumasakit|sakit) (ang |ng |sa )?(aking )?dibdib",
    ],
  },
  {
    id: "breathing",
    label: "Difficulty breathing",
    level: "emergency",
    patterns: [
      "(can't|cannot|can not|couldn't) (\\w+ )?breathe",
      "(barely|hardly) (able to )?breathe",
      "(difficulty|trouble|hard time|struggling) (in |with )?(breathing|to breathe)",
      "breathing (is|has been|feels|is getting) (very |really |so )?(hard|difficult|heavy)",
      "(it'?s |it is )?hard to breathe",
      "short(ness)? of breath",
      "(gasping|choking)",
      "(hirap|nahihirapan)( na)?( akong| ako)?( na)? (huminga|makahinga)",
      "(di|hindi)( na)?( ako)?( na)? makahinga",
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
      "(left|right) (arm|leg|side)( of (my )?(face|body))? (is |feels |has gone |went )?(suddenly )?(numb|weak)",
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
      "(passed|passing|blacked) out|fainted|fainting|lost consciousness|unconscious|nahimatay",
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
      "(kill|hurt|harm|cutt)(ing)? (myself|my self)",
      "self[- ]?harm",
      "end(ing)? (my|it) (life|all)",
      "(want|wish|wanted) (to|i would|i could) die|wanna die",
      "don't want to (live|be alive)",
      "magpakamatay|ayoko na(ng)? mabuhay",
    ],
  },
];
