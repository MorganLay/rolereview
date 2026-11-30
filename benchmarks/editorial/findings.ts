/**
 * Which review findings can spend a revision.
 * A posting gap with no library evidence does not. A question only the user
 * can settle does not. A defect the library can narrow does.
 */

import type { LibrarySnapshot } from "@/features/library/schemas";
import { hasOverstatedTenure, snapshotTenure } from "@/features/tailor/tenure";

import type { Finding, WriterDraft } from "./types";

export type FindingKind = "correctable" | "confirmation" | "job-fit" | "noted";

const MACHINE_DATE = String.raw`\b\d{4}-\d{2}\b`;
const CREDENTIAL = String.raw`\b(?:M\.S\.W\.|Ph\.D\.|M\.S\.|M\.A\.|B\.S\.|B\.A\.|A\.S\.|A\.A\.)`;

export function classifyFinding(finding: Finding, snapshot: LibrarySnapshot): FindingKind {
  if (isJobFit(finding, snapshot)) return "job-fit";
  if (isCorrectable(finding, snapshot)) return "correctable";
  if (finding.support === "uncertain" || finding.action === "uncertain") return "confirmation";
  return "noted";
}

/** Findings sent to the reviser. Citation blocks are added by the pipeline. */
export function revisionRequests(findings: readonly Finding[], snapshot: LibrarySnapshot): Finding[] {
  return findings.filter((finding) => classifyFinding(finding, snapshot) === "correctable");
}

/**
 * Findings that still block a clear result. A job-fit gap does not.
 * A tenure sentence the date utility already allows does not.
 */
export function blockingFindings(findings: readonly Finding[], snapshot: LibrarySnapshot): Finding[] {
  return findings.filter((finding) => {
    const kind = classifyFinding(finding, snapshot);
    if (kind === "job-fit") return false;
    if (tenureClaimStatus(finding.claim, snapshot) === "supported") return false;
    if (kind === "correctable") return true;
    if (finding.support === "unsupported") return true;
    return finding.type === "factual" && finding.support === "uncertain";
  });
}

/**
 * Reader-facing dates and crowded credentials. These are formatting defects
 * the cited text can correct. They are not invented numbers.
 */
export function formattingFindings(draft: WriterDraft, snapshot: LibrarySnapshot): Finding[] {
  const findings: Finding[] = [];
  const pieces = [
    { id: "headline", text: draft.headline },
    { id: "summary", text: draft.summary },
    ...draft.sections.flatMap((section) => section.lines.map((line) => ({ id: line.id, text: line.text }))),
  ];
  for (const piece of pieces) {
    if (rawDateInProse(piece.text, snapshot)) {
      findings.push(formattingFinding(piece.id, piece.text, "Write the date as a reader would see it, not as a stored year and month."));
    }
    if (crowdedCredentials(piece.text)) {
      findings.push(
        formattingFinding(piece.id, piece.text, "Distinct credentials are crowded onto one line. Split them without dropping one the cited text states."),
      );
    }
  }
  return findings;
}

/** The existing tenure guard. Null means the sentence is not a year claim. */
export function tenureClaimStatus(claim: string, snapshot: LibrarySnapshot): "overstated" | "supported" | "not-tenure" {
  if (!/\b(?:years?|decades?)\b(?!-)/i.test(claim)) return "not-tenure";
  const tenure = snapshotTenure(snapshot);
  return hasOverstatedTenure(claim, tenure) ? "overstated" : "supported";
}

function isJobFit(finding: Finding, snapshot: LibrarySnapshot): boolean {
  if (finding.type !== "omission") return false;
  if (finding.support === "supported") return false;
  return !hasLibraryEvidence(finding, snapshot);
}

function isCorrectable(finding: Finding, snapshot: LibrarySnapshot): boolean {
  if (tenureClaimStatus(finding.claim, snapshot) === "supported") return false;
  if (isJobFit(finding, snapshot)) return false;
  if (isFormattingDefect(finding, snapshot)) return true;
  if (finding.severity === "note") return false;
  if (finding.support === "unsupported" && (finding.action === "revise" || finding.action === "omit")) return true;
  if (finding.support === "uncertain" && finding.action === "revise" && narrowerEvidence(finding, snapshot)) return true;
  return false;
}

/** A supported formatting fix is correctable at any severity, including a note. */
export function isFormattingDefect(finding: Finding, snapshot: LibrarySnapshot): boolean {
  if (finding.support !== "supported" || finding.action !== "revise") return false;
  if (finding.type === "editorial") return true;
  const text = `${finding.claim}\n${finding.explanation}`;
  return rawDateInProse(text, snapshot) || crowdedCredentials(text);
}

function narrowerEvidence(finding: Finding, snapshot: LibrarySnapshot): boolean {
  if (tenureClaimStatus(finding.claim, snapshot) === "overstated") return true;
  const sources = citedText(finding, snapshot);
  if (sources.length === 0) return false;
  const claim = finding.claim.replace(/\s+/g, " ").trim().toLowerCase();
  if (claim.length < 8) return false;
  return sources.some((source) => !source.toLowerCase().includes(claim));
}

function hasLibraryEvidence(finding: Finding, snapshot: LibrarySnapshot): boolean {
  return citedText(finding, snapshot).length > 0;
}

function citedText(finding: Finding, snapshot: LibrarySnapshot): string[] {
  const texts: string[] = [];
  for (const ref of finding.sourceRefs) {
    for (const entry of snapshot.entries) {
      const bullet = entry.bullets.find((item) => item.ref === ref);
      if (bullet) texts.push(bullet.text);
    }
  }
  return texts;
}

function rawDateInProse(text: string, snapshot: LibrarySnapshot): boolean {
  const stored = new Set(
    snapshot.entries.flatMap((entry) => [entry.startDate ?? "", entry.endDate ?? ""].filter((date) => /^\d{4}-\d{2}$/.test(date))),
  );
  if (stored.size === 0) return false;
  return [...text.matchAll(new RegExp(MACHINE_DATE, "g"))].some((match) => stored.has(match[0] ?? ""));
}

function crowdedCredentials(text: string): boolean {
  return [...text.matchAll(new RegExp(CREDENTIAL, "gi"))].length >= 2;
}

const FUNCTION_WORD = new Set(["and", "or", "the", "a", "an", "of", "to", "in", "for"]);

/**
 * A quote matches the target it names. Case, spacing, dashes, and quotation
 * marks can differ. A factual excerpt is contiguous. An ellipsis may not skip
 * a clause or attach a verb to a different object.
 * A finding about an unchanged target whose claim is still on that target stays valid.
 */
export function quotesCurrentDraft(
  finding: Finding,
  draft: WriterDraft,
  snapshot: LibrarySnapshot,
  before: WriterDraft = draft,
): boolean {
  return !staleFinding(finding, draft, snapshot, before);
}

export function staleFinding(
  finding: Finding,
  draft: WriterDraft,
  snapshot: LibrarySnapshot,
  before: WriterDraft = draft,
): boolean {
  const body = `${finding.claim}\n${finding.explanation}`;
  const quotes = quotedSpans(body);
  if (quotes.length === 0) return false;
  for (const quote of quotes) {
    const sentence = sentenceAround(body, quote);
    const namesDraft = /\b(?:summary|headline|line|draft|resume)\b/i.test(sentence);
    if (!namesDraft && excerptMatches(quote, citedText(finding, snapshot).join("\n"), false)) continue;
    const target = attributedTarget(sentence, finding, draft);
    if (excerptMatches(quote, target, finding.type === "factual")) continue;
    const previousTarget = attributedTarget(sentence, finding, before);
    const claim = normalize(finding.claim).replace(/[.;:,]+$/g, "").trim();
    const unchanged = normalize(previousTarget) === normalize(target);
    if (unchanged && claim.length >= 12 && normalize(target).includes(claim)) continue;
    return true;
  }
  return false;
}

/**
 * A formatting defect the revision did not remove. An unchanged target, or a
 * stored year-month the finding named that is still in the draft, stays open.
 */
export function formattingDefectRemains(
  finding: Finding,
  before: WriterDraft,
  after: WriterDraft,
  snapshot: LibrarySnapshot,
): boolean {
  if (!isFormattingDefect(finding, snapshot)) return false;
  const dates = [...finding.claim.matchAll(new RegExp(MACHINE_DATE, "g"))].map((match) => match[0] ?? "");
  const afterText = draftBlob(after);
  if (dates.length > 0 && dates.some((date) => afterText.includes(date))) return true;
  if (finding.lineIds.length === 0) return false;
  return finding.lineIds.every((id) => {
    const left = lineText(before, id);
    const right = lineText(after, id);
    return left !== null && left === right && (crowdedCredentials(right) || rawDateInProse(right, snapshot));
  });
}

export type ScopeFlag = {
  lineId: string;
  proposed: string;
  kept: string;
};

/**
 * Keep a revision that stays inside the finding. A prose rewrite of an existing
 * line stays as written. An added fact the finding does not ask for is not
 * rewritten into a third sentence: the previous line is preserved and the
 * proposal is flagged.
 */
export function focusRevision(
  before: WriterDraft,
  after: WriterDraft,
  findings: readonly Finding[],
): { draft: WriterDraft; flags: ScopeFlag[] } {
  const original = draftBlob(before);
  const reason = findings.map((finding) => `${finding.claim}\n${finding.explanation}`).join("\n");
  const flags: ScopeFlag[] = [];
  return {
    draft: {
      ...after,
      sections: after.sections.map((section) => {
        const previous = before.sections.find((item) => item.ref === section.ref);
        const scoped = scopeSection(previous?.lines ?? [], section.lines, original, reason);
        flags.push(...scoped.flags);
        return { ...section, lines: scoped.lines };
      }),
    },
    flags,
  };
}

function scopeSection(
  beforeLines: WriterDraft["sections"][number]["lines"],
  afterLines: WriterDraft["sections"][number]["lines"],
  original: string,
  reason: string,
): { lines: WriterDraft["sections"][number]["lines"]; flags: ScopeFlag[] } {
  const flags: ScopeFlag[] = [];
  const kept: WriterDraft["sections"][number]["lines"] = [];
  for (const line of afterLines) {
    const prior = beforeLines.find((item) => item.id === line.id)?.text ?? null;
    if (!outOfScope(prior, line.text, original, reason)) {
      kept.push(line);
      continue;
    }
    flags.push({ lineId: line.id, proposed: line.text, kept: prior ?? "" });
    if (prior !== null) kept.push({ ...line, text: prior });
  }
  const missing = listSegments(beforeLines.map((line) => line.text).join(", ")).filter((segment) => {
    const text = normalize(segment).replace(/[.;:]+$/g, "").trim();
    return text.length >= 8 && !normalize(kept.map((line) => line.text).join("\n")).includes(text);
  });
  if (flags.length === 0 || missing.length === 0) return { lines: kept, flags };
  for (const line of afterLines) {
    const prior = beforeLines.find((item) => item.id === line.id)?.text ?? null;
    if ((prior ?? "") === line.text || flags.some((flag) => flag.lineId === line.id)) continue;
    flags.push({ lineId: line.id, proposed: line.text, kept: prior ?? "" });
  }
  return { lines: beforeLines, flags };
}

function outOfScope(prior: string | null, text: string, original: string, reason: string): boolean {
  if (prior === text) return false;
  if (prior !== null && !text.includes(",")) return false;
  const items = listSegments(text);
  return items.some((item) => !grounded(item, original, reason));
}

function listSegments(text: string): string[] {
  const parts = text.split(",").map((part) => part.trim()).filter((part) => part.length > 0);
  return parts.length >= 2 ? parts : [text];
}

function grounded(segment: string, original: string, reason: string): boolean {
  const candidates = [segment, segment.replace(/^[^:]{0,24}:\s*/, "")].map((item) =>
    normalize(item).replace(/[.;:]+$/g, "").trim(),
  );
  return candidates.some((item) => {
    if (item.length < 4) return true;
    return normalize(original).includes(item) || normalize(reason).includes(item);
  });
}

function attributedTarget(sentence: string, finding: Finding, draft: WriterDraft): string {
  if (/\bsummary\b/i.test(sentence)) return draft.summary;
  if (/\bheadline\b/i.test(sentence)) return draft.headline;
  if (finding.lineIds.length > 0) {
    return finding.lineIds.map((id) => lineText(draft, id) ?? "").filter((text) => text.length > 0).join("\n");
  }
  return draftBlob(draft);
}

function sentenceAround(body: string, quote: string): string {
  const at = body.indexOf(quote);
  const start = at < 0 ? 0 : Math.max(0, body.lastIndexOf(".", at));
  const end = at < 0 ? body.length : body.indexOf(".", at + quote.length);
  return body.slice(start, end === -1 ? body.length : end + 1);
}

function excerptMatches(quote: string, target: string, factual: boolean): boolean {
  const page = normalize(target);
  const parts = quote
    .split(/\s*(?:\.{3}|…)\s*/)
    .map((part) => normalize(part).replace(/[.;:,]+$/g, "").trim())
    .filter((part) => part.length >= 8);
  if (parts.length === 0) return true;
  let from = 0;
  const positions: number[] = [];
  for (const part of parts) {
    const at = page.indexOf(part, from);
    if (at < 0) return false;
    positions.push(at);
    from = at + part.length;
  }
  for (let index = 0; index < parts.length - 1; index += 1) {
    const gap = page.slice((positions[index] ?? 0) + (parts[index]?.length ?? 0), positions[index + 1] ?? 0);
    if (!gapAllowed(gap, factual)) return false;
  }
  return true;
}

function gapAllowed(gap: string, factual: boolean): boolean {
  if (/[.,;:]/.test(gap)) return false;
  const words = gap.split(/\s+/).filter((word) => /[a-z0-9]/i.test(word));
  if (factual) return words.length === 0;
  return words.length <= 2 && words.every((word) => FUNCTION_WORD.has(word));
}

function quotedSpans(text: string): string[] {
  const spans: string[] = [];
  const pattern = /["“”']([^"“”']+)["“”']/g;
  for (const match of text.matchAll(pattern)) {
    const quote = match[1]?.trim() ?? "";
    if (quote.length >= 12) spans.push(quote);
  }
  return spans;
}

function draftBlob(draft: WriterDraft): string {
  return [draft.headline, draft.summary, ...draft.sections.flatMap((section) => section.lines.map((line) => line.text))].join("\n");
}

function lineText(draft: WriterDraft, id: string): string | null {
  if (id === "summary") return draft.summary;
  if (id === "headline") return draft.headline;
  for (const section of draft.sections) {
    const line = section.lines.find((item) => item.id === id);
    if (line) return line.text;
  }
  return null;
}

function normalize(value: string): string {
  return value
    .replace(/[\u2018\u2019\u201a\u2032]/g, "'")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function formattingFinding(lineId: string, claim: string, explanation: string): Finding {
  return {
    type: "editorial",
    severity: "important",
    lineIds: [lineId],
    claim,
    sourceRefs: [],
    evidence: "The library already states this in a form a reader can check.",
    explanation,
    action: "revise",
    support: "supported",
  };
}
