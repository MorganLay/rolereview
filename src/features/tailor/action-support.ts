/**
 * Names an action the cited library text does not state.
 * A paraphrase in the same family is left alone. The line is not rewritten.
 */

const FAMILIES: { id: string; forms: readonly string[] }[] = [
  { id: "install", forms: ["installation", "installing", "installed", "install"] },
  {
    id: "commission",
    forms: ["commissioning", "commissioned", "commission", "starting up", "started up", "start-up", "startup"],
  },
  { id: "maintain", forms: ["maintaining", "maintenance", "maintained", "maintain"] },
  { id: "design", forms: ["designing", "designed", "design"] },
  {
    id: "lead",
    forms: ["directing", "directed", "managing", "managed", "overseeing", "oversaw", "oversee", "steered", "headed", "leading", "lead", "led"],
  },
];

const STOP = new Set([
  "with",
  "from",
  "that",
  "this",
  "have",
  "been",
  "were",
  "your",
  "their",
  "into",
  "over",
  "than",
  "then",
  "them",
  "they",
  "and",
  "the",
  "for",
  "large",
  "across",
  "after",
  "before",
  "about",
  "experience",
]);

export type ActionEntry = { corpus: string };

/** True when `text` states an action family the cited text does not contain. */
export function statesUnsupportedAction(text: string, cited: readonly string[]): boolean {
  const support = cited.join("\n");
  if (support.trim().length === 0) return false;
  return missingFamilies(text, support).length > 0;
}

/**
 * A summary sentence that ties an action to a narrow library topic the
 * supporting entries do not state. An action the whole library never states
 * is also named. A paraphrase that keeps the same action is left alone.
 */
export function overstatedSummarySentence(summary: string, entries: readonly ActionEntry[]): string | null {
  const library = entries.map((entry) => entry.corpus).join("\n");
  for (const sentence of sentences(summary)) {
    const families = familiesIn(sentence);
    if (families.length === 0) continue;
    if (missingFamilies(sentence, library).length > 0) return sentence;
    for (const word of topicWords(sentence, entries)) {
      const support = entries
        .filter((entry) => hasWord(entry.corpus, word))
        .map((entry) => entry.corpus)
        .join("\n");
      if (missingFamilies(sentence, support).length > 0) return sentence;
    }
  }
  return null;
}

function missingFamilies(text: string, support: string): string[] {
  return familiesIn(text).filter((family) => !familySupported(support, family));
}

function familiesIn(text: string): string[] {
  return FAMILIES.filter((family) => family.forms.some((form) => hasForm(text, form))).map((family) => family.id);
}

function familySupported(support: string, familyId: string): boolean {
  const family = FAMILIES.find((item) => item.id === familyId);
  if (!family) return true;
  return family.forms.some((form) => hasForm(support, form));
}

function topicWords(sentence: string, entries: readonly ActionEntry[]): string[] {
  const forms = new Set(FAMILIES.flatMap((family) => family.forms.flatMap((form) => form.split(/[\s-]+/))));
  const words = tokens(sentence).filter((word) => word.length >= 4 && !STOP.has(word) && !forms.has(word));
  const unique = [...new Set(words)];
  return unique.filter((word) => {
    const count = entries.filter((entry) => hasWord(entry.corpus, word)).length;
    return count >= 1 && count <= 2;
  });
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

function tokens(text: string): string[] {
  return normalize(text).match(/[a-z0-9][a-z0-9+#.]{3,}/g) ?? [];
}

function hasWord(text: string, word: string): boolean {
  return hasForm(text, word);
}

function hasForm(text: string, form: string): boolean {
  const body = form
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/-/g, "[- ]"))
    .join("\\s+");
  return new RegExp(`(?:^|[^a-z0-9])${body}(?=$|[^a-z0-9])`, "i").test(normalize(text));
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9+#.\s-]/g, " ");
}
