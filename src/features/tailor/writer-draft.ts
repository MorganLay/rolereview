/**
 * Writer-only resume for development.
 * One experimental writer draft, then deterministic checks.
 * No reviewer, no revision call, and no production composition.
 * The frozen experiment prompts are reused and are not given case answers.
 */

import { z } from "zod";

import type { LibrarySnapshot } from "@/features/library/schemas";
import { formatResumeDate, formatResumeDateRange } from "@/features/library/dates";
import { strings } from "@/copy/strings";
import { checkStructure } from "../../../benchmarks/editorial/structure";
import { draftToContent } from "../../../benchmarks/editorial/content";
import { readDraft } from "../../../benchmarks/editorial/schema";
import { writerSystem, writerUser } from "../../../benchmarks/editorial/prompts";
import type { PagePolicy, WriterDraft } from "../../../benchmarks/editorial/types";

import { overstatedSummarySentence, statesUnsupportedAction } from "./action-support";

import type { ResumeContent, ResumeReviewItem, ValidatedTailorOutput } from "./schemas";
import { ResumeContent as ResumeContentSchema } from "./schemas";

const present = strings.library.entries.present;

/** Reasons that mean a check did not confirm the draft. The line stays visible. */
export const WRITER_UNRESOLVED = [
  "unknown_source",
  "attribution_conflict",
  "unsupported_number",
  "unsupported_action",
  "skill_not_in_role",
  "render_unchecked",
  "render_mismatch",
] as const;

const CREDENTIAL =
  /\b(?:diploma|certificate|certification|licence|license)\b|\b(?:A\.?A\.?|A\.?S\.?|B\.?A\.?|B\.?S\.?|B\.?B\.?A\.?|M\.?A\.?|M\.?S\.?|M\.?B\.?A\.?|Ph\.?D\.?|J\.?D\.?)\b/gi;

export const writerOutputSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  sections: z.array(
    z.object({
      ref: z.string(),
      included: z.boolean().optional(),
      lines: z.array(
        z.object({
          id: z.string(),
          text: z.string(),
          sourceRefs: z.array(z.string()),
        }),
      ),
    }),
  ),
  skillRefs: z.array(z.string()),
});

export function writerRequest(input: {
  snapshot: LibrarySnapshot;
  posting: string;
  policy: PagePolicy;
  /** Approved wording. "none" or blank omits the block. */
  savedWording: string;
  /** Records of one role. "none" omits the block. Rows are not merged in code. */
  sameRole: string;
  /** Iterations of one product. "none" omits the block. */
  lineage: string;
}): { system: string; user: string } {
  const base = writerUser(input.snapshot, input.posting, input.policy);
  const user = [
    base,
    contextBlock(
      "saved-wording",
      input.savedWording,
      "These are lines the candidate already approved. Use one when it cites the same source and already says the fact. Do not add a fact that is only in the posting.",
    ),
    contextBlock(
      "same-role",
      input.sameRole,
      "These library records are one role. Keep their facts distinct. Do not invent a title or a date to combine them.",
    ),
    contextBlock(
      "lineage",
      input.lineage,
      "These records are iterations of one product. Choose what this job needs. Do not merge facts the library keeps apart.",
    ),
  ]
    .filter((part) => part.length > 0)
    .join("\n\n");
  return { system: writerSystem(), user };
}

function contextBlock(tag: string, body: string, note: string): string {
  const text = body.trim();
  if (text.length === 0 || text === "none") return "";
  return `<${tag}>\n${note}\n${text}\n</${tag}>`;
}

export function readWriterDraft(data: unknown): WriterDraft | null {
  return readDraft(data);
}

export function writerIncludedLines(draft: WriterDraft): string[] {
  const lines = draft.sections.flatMap((section) => section.lines.map((line) => line.text));
  if (draft.headline.length > 0) lines.unshift(draft.headline);
  if (draft.summary.length > 0) lines.unshift(draft.summary);
  return lines;
}

export function prepareWriterResume(
  draft: WriterDraft,
  snapshot: LibrarySnapshot,
  pageLimit: 1 | 2,
  posting = "",
): { content: ResumeContent; draft: WriterDraft; unresolved: number } {
  const checked = checkStructure(draft, snapshot);
  const content = draftToContent(checked.draft, snapshot, pageLimit);
  const review: ResumeReviewItem[] = [];

  for (const block of checked.blocks) {
    if (block.lineId === "skills" && block.kind === "unknown-source") {
      const cited = block.detail.trim().slice(0, 60);
      review.push(note(`skill:${cited}`.slice(0, 80), "unknown_source"));
      continue;
    }
    review.push(note(block.lineId, block.kind.replace("-", "_")));
  }

  const entries = content.entries.map((entry) => {
    const source = snapshot.entries.find((item) => item.ref === entry.ref);
    if (!source) return entry;
    let next = entry;
    const closed = closeDanglingParen(source.title);
    if (closed && closed !== source.title) {
      next = { ...next, displayTitle: closed };
      review.push(note(entry.ref, "heading_closed"));
    }
    const title = next.displayTitle ?? source.title;
    if (
      titleAlreadyStatesDates(title, source.startDate, source.endDate, source.isCurrent)
    ) {
      next = { ...next, displayStart: null, displayEnd: null, displayCurrent: false };
      review.push(note(entry.ref, "date_already_in_title"));
    }
    const bullets = next.bullets.map((bullet) => {
      if (!bullet.included) return bullet;
      if (!isHeadingEcho(bullet.text, title)) return bullet;
      review.push(note(bullet.id, "repeated_heading"));
      return { ...bullet, included: false };
    });
    const shown = [title, ...bullets.filter((bullet) => bullet.included).map((bullet) => bullet.text)].join("\n");
    const retained =
      next.included && (source.kind === "EDUCATION" || source.kind === "CERTIFICATION")
        ? bullets.map((bullet) => {
            if (bullet.included) return bullet;
            if (!distinctCredential(bullet.text, shown)) return bullet;
            review.push(note(bullet.id, "credential_retained"));
            return { ...bullet, included: true };
          })
        : bullets;
    return { ...next, bullets: retained };
  });

  for (const line of checked.draft.sections.flatMap((section) =>
    section.lines.map((item) => ({ ...item, ref: section.ref })),
  )) {
    const source = snapshot.entries.find((item) => item.ref === line.ref);
    if (!source || source.kind !== "EXPERIENCE") continue;
    const corpus = citedText(line.sourceRefs, source, snapshot);
    const missing = skillsMissing(line.text, corpus, snapshot.skills.map((skill) => skill.name));
    if (missing.length > 0) review.push(note(line.id, "skill_not_in_role"));
    if (statesUnsupportedAction(line.text, [corpus])) review.push(note(line.id, "unsupported_action"));
  }

  const overstated = overstatedSummarySentence(
    checked.draft.summary,
    snapshot.entries.map((entry) => ({
      corpus: [entry.title, entry.organization ?? "", ...entry.bullets.map((bullet) => bullet.text)].join("\n"),
    })),
  );
  if (overstated) review.push(note("summary", "unsupported_action"));

  review.push(...omissionNotes(entries, snapshot, posting));
  review.push(...credentialNotes(entries, snapshot, posting, content));

  const prepared = ResumeContentSchema.parse({
    ...content,
    entries,
    review: review.slice(0, 80),
  });
  return {
    content: prepared,
    draft: checked.draft,
    unresolved: prepared.review?.filter((item) =>
      (WRITER_UNRESOLVED as readonly string[]).includes(item.reason),
    ).length ?? 0,
  };
}

/** Records a page over the ceiling. Lines stay. A resume that fits is unchanged. */
export function withPageOverflow(content: ResumeContent, overflow: boolean): ResumeContent {
  if (!overflow) return content;
  if (content.review?.some((item) => item.reason === "page_overflow")) return content;
  const review = [...(content.review ?? []), note("page", "page_overflow")].slice(0, 80);
  return ResumeContentSchema.parse({ ...content, review });
}

export function applyWriterMeasurement(
  content: ResumeContent,
  measured: { agrees: boolean | null; missing?: readonly string[]; overflow: boolean },
): ResumeContent {
  return withPageOverflow(withRenderStatus(content, measured.agrees, measured.missing ?? []), measured.overflow);
}

export function withRenderStatus(
  content: ResumeContent,
  agrees: boolean | null,
  missing: readonly string[] = [],
): ResumeContent {
  if (agrees === true) return content;
  const additions =
    agrees === null
      ? [note("render", "render_unchecked")]
      : missing.length > 0
        ? missing.slice(0, 8).map((line) => note(line.replace(/\s+/g, " ").trim().slice(0, 80), "render_mismatch"))
        : [note("render", "render_mismatch")];
  const review = [...(content.review ?? []), ...additions].slice(0, 80);
  return ResumeContentSchema.parse({ ...content, review });
}

/** Stored beside the resume so a later tailor can see what the writer generated. */
export function writerAiOutput(draft: WriterDraft): ValidatedTailorOutput {
  return {
    summary: draft.summary,
    entries: draft.sections
      .filter((section) => section.included !== false)
      .map((section) => ({
        ref: section.ref,
        bullets: section.lines.map((line) => ({
          sourceRefs: line.sourceRefs,
          text: line.text,
          reverted: false,
        })),
      })),
    skills: draft.skillRefs.length > 0 ? [{ category: null, refs: draft.skillRefs }] : [],
    requirementMatches: [],
  };
}

function omissionNotes(
  entries: ResumeContent["entries"],
  snapshot: LibrarySnapshot,
  posting: string,
): ResumeReviewItem[] {
  const postingTerms = terms(posting);
  const notes: ResumeReviewItem[] = [];
  for (const entry of entries) {
    if (entry.included) continue;
    const source = snapshot.entries.find((item) => item.ref === entry.ref);
    if (!source || source.kind !== "EXPERIENCE") continue;
    if (postingTerms.size === 0) {
      notes.push(note(entry.ref, "left_off_kept"));
      continue;
    }
    const mine = sharedTerms(postingTerms, terms(entryCorpus(source)));
    if (mine === 0) {
      notes.push(note(entry.ref, "left_off_unrelated"));
      continue;
    }
    let closer: { ref: string; count: number } | null = null;
    for (const other of entries) {
      if (!other.included) continue;
      const otherSource = snapshot.entries.find((item) => item.ref === other.ref);
      if (!otherSource || otherSource.kind !== "EXPERIENCE") continue;
      const count = sharedTerms(postingTerms, terms(entryCorpus(otherSource)));
      if (count > mine && (closer === null || count > closer.count)) closer = { ref: other.ref, count };
    }
    notes.push(
      closer
        ? note(`${entry.ref}@${closer.ref}`.slice(0, 80), "left_off_closer")
        : note(entry.ref, "left_off_overlap"),
    );
  }
  return notes;
}

function credentialNotes(
  entries: ResumeContent["entries"],
  snapshot: LibrarySnapshot,
  posting: string,
  content: ResumeContent,
): ResumeReviewItem[] {
  if (posting.trim().length === 0) return [];
  const visible = [
    content.headline ?? "",
    content.summary.included ? content.summary.text : "",
    ...entries.flatMap((entry) => {
      if (!entry.included) return [];
      const source = snapshot.entries.find((item) => item.ref === entry.ref);
      return [
        source?.title ?? "",
        source?.organization ?? "",
        ...entry.bullets.filter((bullet) => bullet.included).map((bullet) => bullet.text),
      ];
    }),
    ...content.skills.flatMap((group) => group.names),
  ].join("\n");
  const phrases = new Set<string>();
  for (const skill of snapshot.skills) {
    const phrase = credentialPhrase(skill.name);
    if (phrase) phrases.add(phrase);
  }
  for (const source of snapshot.entries) {
    if (source.kind !== "EDUCATION" && source.kind !== "CERTIFICATION") continue;
    const title = credentialPhrase(source.title);
    if (title) phrases.add(title);
    for (const bullet of source.bullets) {
      const phrase = credentialPhrase(bullet.text);
      if (phrase) phrases.add(phrase);
    }
  }
  const notes: ResumeReviewItem[] = [];
  for (const phrase of phrases) {
    if (!containsPhrase(posting, phrase) || containsPhrase(visible, phrase)) continue;
    notes.push(note(`cred:${phrase}`.slice(0, 80), "credential_left_off"));
  }
  return notes;
}

function credentialPhrase(text: string): string | null {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!CREDENTIAL_WORD.test(trimmed)) return null;
  const clause = trimmed.split(",")[0]?.trim() ?? trimmed;
  if (clause.length < 4 || clause.length > 60) return null;
  if (/^(?:licence|license|diploma|certificate|certification)$/i.test(clause)) return null;
  return clause;
}

function containsPhrase(text: string, phrase: string): boolean {
  const body = phrase
    .trim()
    .toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  return new RegExp(`(?:^|[^a-z0-9])${body}(?=$|[^a-z0-9])`, "i").test(text.toLowerCase());
}

function entryCorpus(entry: LibrarySnapshot["entries"][number]): string {
  return [entry.title, entry.organization ?? "", ...entry.bullets.map((bullet) => bullet.text)].join("\n");
}

const TERM_STOP = new Set([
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
  "role",
  "work",
  "using",
]);

function terms(text: string): Set<string> {
  const found = text.toLowerCase().match(/[a-z][a-z0-9+#.]{3,}/g) ?? [];
  return new Set(found.filter((word) => !TERM_STOP.has(word)));
}

function sharedTerms(posting: Set<string>, entry: Set<string>): number {
  let count = 0;
  for (const word of entry) if (posting.has(word)) count += 1;
  return count;
}

const CREDENTIAL_WORD =
  /\b(?:diploma|certificate|certification|licence|license)\b|\b(?:A\.?A\.?|A\.?S\.?|B\.?A\.?|B\.?S\.?|B\.?B\.?A\.?|M\.?A\.?|M\.?S\.?|M\.?B\.?A\.?|Ph\.?D\.?|J\.?D\.?)\b/i;

function note(ref: string, reason: string): ResumeReviewItem {
  return { code: "PRESENTATION", severity: "warning", ref: ref.slice(0, 80), reason };
}

function closeDanglingParen(title: string): string | null {
  const opens = title.match(/\(/g)?.length ?? 0;
  const closes = title.match(/\)/g)?.length ?? 0;
  if (opens !== closes + 1) return null;
  if (!/\([^)]*$/.test(title)) return null;
  const closed = `${title.trimEnd()})`;
  return closed.length <= 120 ? closed : null;
}

function titleAlreadyStatesDates(
  title: string,
  start: string | null,
  end: string | null,
  isCurrent: boolean,
): boolean {
  const range = formatResumeDateRange(start, end, isCurrent, present);
  if (!range) return false;
  const folded = title.toLowerCase().replace(/[–—]/g, "-");
  const startYear = formatResumeDate(start)?.match(/\d{4}/)?.[0];
  if (!startYear || !folded.includes(startYear)) return false;
  if (isCurrent) return /\b(?:present|current)\b/.test(folded);
  const endYear = formatResumeDate(end)?.match(/\d{4}/)?.[0];
  return endYear ? folded.includes(endYear) : false;
}

function isHeadingEcho(line: string, title: string): boolean {
  const left = normalize(line);
  const right = normalize(title);
  if (left.length < 12 || right.length < 12) return false;
  if (left === right) return true;
  const shorter = Math.min(left.length, right.length);
  const longer = Math.max(left.length, right.length);
  if (shorter / longer < 0.8) return false;
  return left.includes(right) || right.includes(left);
}

function distinctCredential(bullet: string, shown: string): boolean {
  const marks = credentialMarks(bullet);
  if (marks.length === 0) return false;
  const presentMarks = new Set(credentialMarks(shown));
  return marks.some((mark) => !presentMarks.has(mark));
}

function credentialMarks(text: string): string[] {
  return [...text.matchAll(CREDENTIAL)].map((match) => match[0].toLowerCase().replace(/\./g, ""));
}

function citedText(
  refs: readonly string[],
  section: LibrarySnapshot["entries"][number],
  snapshot: LibrarySnapshot,
): string {
  const parts = [section.title];
  for (const ref of refs) {
    for (const entry of snapshot.entries) {
      if (entry.ref === ref) {
        parts.push(entry.title, ...entry.bullets.map((bullet) => bullet.text));
      }
      const bullet = entry.bullets.find((item) => item.ref === ref);
      if (bullet) parts.push(entry.title, bullet.text);
    }
  }
  return parts.join("\n");
}

function skillsMissing(line: string, corpus: string, skills: readonly string[]): string[] {
  return skills.filter((skill) => {
    const name = skill.trim();
    if (name.length < 4) return false;
    return hasTerm(line, name) && !hasTerm(corpus, name);
  });
}

function hasTerm(text: string, term: string): boolean {
  const escaped = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, "i").test(text);
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
