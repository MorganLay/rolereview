/**
 * Structural checks only. This does not replace writer wording with library
 * wording, and it does not drop a second line that cites a source already used.
 */

import type { LibrarySnapshot } from "@/features/library/schemas";
import { formatResumeDateRange } from "@/features/library/dates";
import { strings } from "@/copy/strings";
import { hasUnsupportedNumber } from "@/lib/ai/numbers";
import { groupMembers } from "@/features/tailor/stints";

import type { Mutation, StructureBlock, WriterDraft } from "./types";

export type { StructureBlock };

export type StructureResult = {
  draft: WriterDraft;
  mutations: Mutation[];
  /** Definite number violations. The line is kept for the reviewer. */
  numberViolations: { lineId: string; text: string }[];
  /** Citation and attribution problems. These block a verified result. */
  blocks: StructureBlock[];
};

type SourceBullet = { ref: string; text: string };

export function checkStructure(draft: WriterDraft, snapshot: LibrarySnapshot): StructureResult {
  const mutations: Mutation[] = [];
  const blocks: StructureBlock[] = [];
  const bullets = sourceMap(snapshot);
  let nextId = 1;
  const usedIds = new Set<string>();

  const sections = draft.sections.flatMap((section) => {
    const entry = snapshot.entries.find((item) => item.ref === section.ref);
    if (!entry) {
      mutations.push({
        stage: "structure",
        reason: "unknown-entry",
        lineId: section.ref,
        before: section.ref,
        after: "",
      });
      return [];
    }
    if (section.included === false) {
      mutations.push({
        stage: "structure",
        reason: "section-excluded",
        lineId: section.ref,
        before: section.ref,
        after: "",
      });
      return [];
    }
    const lines = section.lines.flatMap((line) => {
      const id = stableId(line.id, usedIds, () => {
        const assigned = `L${nextId}`;
        nextId += 1;
        return assigned;
      });
      if (id !== line.id) {
        mutations.push({
          stage: "structure",
          reason: "line-id",
          lineId: id,
          before: line.id,
          after: id,
        });
      }
      if (line.text.length === 0) {
        mutations.push({
          stage: "structure",
          reason: "empty-line",
          lineId: id,
          before: line.text,
          after: "",
        });
        return [];
      }
      const group = new Set(groupMembers(snapshot.entries, snapshot.takenAt, entry.ref));
      const unknown = line.sourceRefs.filter((ref) => !bullets.has(ref));
      const outside = line.sourceRefs.filter((ref) => {
        const source = bullets.get(ref);
        return source !== undefined && !group.has(source.entryRef);
      });
      if (line.sourceRefs.length === 0 || unknown.length > 0) {
        blocks.push({
          kind: "unknown-source",
          lineId: id,
          detail: unknown.length > 0 ? unknown.join(", ") : "no source",
        });
      }
      if (outside.length > 0) {
        blocks.push({
          kind: "attribution-conflict",
          lineId: id,
          detail: outside.join(", "),
        });
      }
      const citedCleanly = unknown.length === 0 && outside.length === 0 && line.sourceRefs.length > 0;
      const sources = line.sourceRefs.flatMap((ref) => {
        const source = bullets.get(ref);
        return source && group.has(source.entryRef) ? [source.text] : [];
      });
      const citedEntries = line.sourceRefs.flatMap((ref) => {
        const source = bullets.get(ref);
        if (!source || !group.has(source.entryRef)) return [];
        const owner = snapshot.entries.find((item) => item.ref === source.entryRef);
        return owner ? [owner] : [];
      });
      if (citedCleanly && hasUnsupportedNumber(line.text, numberEvidence([entry, ...citedEntries], sources))) {
        blocks.push({ kind: "unsupported-number", lineId: id, detail: line.text });
      }
      const text = clip(line.text, 400);
      if (text !== line.text) {
        mutations.push({
          stage: "structure",
          reason: "bullet-length",
          lineId: id,
          before: line.text,
          after: text,
        });
      }
      return [{ id, text, sourceRefs: line.sourceRefs }];
    });
    return [{ ref: entry.ref, included: true, lines }];
  });

  for (const ref of draft.skillRefs) {
    if (!snapshot.skills.some((skill) => skill.ref === ref)) {
      blocks.push({ kind: "unknown-source", lineId: "skills", detail: ref });
    }
  }
  const skillRefs = [...draft.skillRefs];
  const headline = clip(draft.headline, 120);
  const summary = clip(draft.summary, 800);
  const evidence = snapshot.entries.flatMap((entry) => numberEvidence([entry], entry.bullets.map((bullet) => bullet.text)));
  if (headline.length > 0 && hasUnsupportedNumber(headline, evidence)) {
    blocks.push({ kind: "unsupported-number", lineId: "headline", detail: headline });
  }
  if (summary.length > 0 && hasUnsupportedNumber(summary, evidence)) {
    blocks.push({ kind: "unsupported-number", lineId: "summary", detail: summary });
  }

  return {
    draft: { headline, summary, sections, skillRefs },
    mutations,
    numberViolations: blocks
      .filter((block) => block.kind === "unsupported-number")
      .map((block) => ({ lineId: block.lineId, text: block.detail })),
    blocks,
  };
}

export function draftLines(draft: WriterDraft): { id: string; text: string; sourceRefs: string[] }[] {
  return draft.sections.flatMap((section) => section.lines);
}

/**
 * A credential or education section that stays included keeps its heading when
 * its bullets are removed. This does not copy those bullets back, and it does
 * not reinsert a section the revision left out. included: false stays off.
 */
export function retainHeadingRecords(before: WriterDraft, after: WriterDraft, snapshot: LibrarySnapshot): WriterDraft {
  const sections = after.sections.map((section) => {
    if (section.included === false) return section;
    const prior = before.sections.find((item) => item.ref === section.ref);
    if (!prior || prior.included === false) return section;
    const entry = snapshot.entries.find((item) => item.ref === section.ref);
    if (!entry || (entry.kind !== "EDUCATION" && entry.kind !== "CERTIFICATION")) return section;
    return { ref: section.ref, included: true, lines: section.lines };
  });
  return { ...after, sections };
}

function numberEvidence(
  entries: readonly LibrarySnapshot["entries"][number][],
  bulletTexts: readonly string[],
): string[] {
  const seen = new Set<string>();
  const headings: string[] = [];
  for (const entry of entries) {
    if (seen.has(entry.ref)) continue;
    seen.add(entry.ref);
    const range = formatResumeDateRange(
      entry.startDate,
      entry.endDate,
      entry.isCurrent,
      strings.library.entries.present,
    );
    headings.push(entry.title, entry.organization ?? "", entry.location ?? "", entry.startDate ?? "", entry.endDate ?? "", range ?? "");
  }
  return [...headings, ...bulletTexts];
}

function sourceMap(snapshot: LibrarySnapshot): Map<string, SourceBullet & { entryRef: string }> {
  const map = new Map<string, SourceBullet & { entryRef: string }>();
  for (const entry of snapshot.entries) {
    for (const bullet of entry.bullets) {
      map.set(bullet.ref, { ref: bullet.ref, text: bullet.text, entryRef: entry.ref });
    }
  }
  return map;
}

function stableId(id: string, used: Set<string>, assign: () => string): string {
  const trimmed = id.trim();
  if (trimmed.length === 0 || used.has(trimmed)) {
    let created = assign();
    while (used.has(created)) created = assign();
    used.add(created);
    return created;
  }
  used.add(trimmed);
  return trimmed;
}

function clip(value: string, max: number): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max).trim() : text;
}
