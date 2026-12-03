/**
 * Optional wording for one job. An empty choice means the tailor decides.
 * A choice does not change the library's own text.
 */

import { z } from "zod";

import type { LibrarySnapshot } from "@/features/library/schemas";

import { RESUME_LIMITS, type ResumeContent } from "./schemas";

export const wordingChoiceSchema = z.object({
  jobId: z.uuid(),
  headlineId: z.uuid().nullable(),
  summaryId: z.uuid().nullable(),
  bullets: z
    .array(z.object({ bulletId: z.uuid(), variantId: z.uuid() }))
    .max(80),
});

export const AUTOMATIC_WORDING_WHY =
  "Wording was chosen automatically from your library for this posting.";

export const AUTOMATIC_WORDING_WITH_APPROVED_WHY =
  "Wording was chosen automatically, using an approved line when it fit this posting and your library otherwise.";

export const MANUAL_WORDING_WHY = "You chose the wording for this posting.";

export type WordingChoice = {
  headlineId: string | null;
  summaryId: string | null;
  bullets: { bulletId: string; variantId: string }[];
};

export type ChosenLine = {
  id: string;
  kind: "HEADLINE" | "SUMMARY" | "BULLET";
  bulletId: string | null;
  text: string;
};

export function wordingWhy(choice: WordingChoice | null, hasApproved: boolean): string {
  if (choice) return MANUAL_WORDING_WHY;
  return hasApproved ? AUTOMATIC_WORDING_WITH_APPROVED_WHY : AUTOMATIC_WORDING_WHY;
}

/** A choice with nothing selected is the automatic path. */
export function blankWordingChoice(choice: WordingChoice): WordingChoice | null {
  if (choice.headlineId || choice.summaryId || choice.bullets.length > 0) return choice;
  return null;
}

export function applyWordingChoice(
  content: ResumeContent,
  snapshot: LibrarySnapshot,
  lines: readonly ChosenLine[],
): ResumeContent {
  if (lines.length === 0) return content;
  let next = content;
  for (const line of lines) {
    if (line.kind === "HEADLINE") {
      const text = clip(line.text, 120);
      if (text.length > 0) next = { ...next, headline: text };
      continue;
    }
    if (line.kind === "SUMMARY") {
      const text = clip(line.text, RESUME_LIMITS.summary);
      if (text.length > 0) {
        next = { ...next, summary: { text, included: true } };
      }
      continue;
    }
    if (line.kind === "BULLET" && line.bulletId) {
      next = applyBullet(next, snapshot, line.bulletId, line.text);
    }
  }
  return next;
}

function applyBullet(
  content: ResumeContent,
  snapshot: LibrarySnapshot,
  bulletId: string,
  text: string,
): ResumeContent {
  const located = locateBullet(snapshot, bulletId);
  if (!located) return content;
  const wording = clip(text, RESUME_LIMITS.bullet);
  if (wording.length === 0) return content;
  const primary = content.entries.filter(
    (entry) => entry.entryId === located.entryId || entry.ref === located.entryRef,
  );
  const holders =
    primary.length > 0
      ? primary
      : content.entries.filter((entry) => (entry.evidenceEntryRefs ?? []).includes(located.entryRef));
  let replaced = false;
  const entries = content.entries.map((entry) => {
    if (!holders.includes(entry)) return entry;
    let changed = false;
    const bullets = entry.bullets.map((bullet) => {
      if (!soleSource(bullet, located.ref, bulletId)) return bullet;
      replaced = true;
      changed = true;
      return {
        ...bullet,
        text: wording,
        included: true,
        userExcluded: undefined,
        sourceIds: bullet.sourceIds && bullet.sourceIds.length > 0 ? bullet.sourceIds : [bulletId],
      };
    });
    if (!changed) return entry;
    return { ...entry, included: true, userExcluded: undefined, bullets };
  });
  if (replaced) return { ...content, entries };
  const line = {
    id: `choice-${bulletId}`,
    text: wording,
    included: true,
    sourceRefs: [located.ref],
    sourceIds: [bulletId],
    reverted: false,
    edited: false,
    originalText: located.libraryText,
    suggestion: null,
    suggestionNote: null,
    changeWhat: null,
    requirementIds: [],
  };
  const host = holders[0];
  if (host) {
    return {
      ...content,
      entries: entries.map((entry) =>
        entry === host
          ? { ...entry, included: true, userExcluded: undefined, bullets: [...entry.bullets, line] }
          : entry,
      ),
    };
  }
  return {
    ...content,
    entries: [
      ...entries,
      {
        ref: located.entryRef,
        kind: located.kind,
        included: true,
        entryId: located.entryId,
        displayTitle: located.title,
        displayOrganization: located.organization,
        displayStart: located.startDate,
        displayEnd: located.endDate,
        displayCurrent: located.isCurrent,
        bullets: [line],
      },
    ],
  };
}

function locateBullet(snapshot: LibrarySnapshot, bulletId: string): {
  entryRef: string;
  entryId: string;
  kind: LibrarySnapshot["entries"][number]["kind"];
  title: string;
  organization: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  ref: string;
  libraryText: string;
} | null {
  for (const entry of snapshot.entries) {
    const bullet = entry.bullets.find((item) => item.id === bulletId);
    if (bullet) {
      return {
        entryRef: entry.ref,
        entryId: entry.id,
        kind: entry.kind,
        title: entry.title,
        organization: entry.organization,
        startDate: entry.startDate,
        endDate: entry.endDate,
        isCurrent: entry.isCurrent,
        ref: bullet.ref,
        libraryText: bullet.text,
      };
    }
  }
  return null;
}

function soleSource(
  bullet: ResumeContent["entries"][number]["bullets"][number],
  ref: string,
  bulletId: string,
): boolean {
  const ids = bullet.sourceIds ?? [];
  if (ids.length === 1 && ids[0] === bulletId) return true;
  if (ids.length > 1) return false;
  return bullet.sourceRefs.length === 1 && bullet.sourceRefs[0] === ref;
}

function clip(text: string, max: number): string {
  return text.trim().slice(0, max);
}
