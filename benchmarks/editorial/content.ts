/**
 * Turns a checked writer draft into resume content.
 * Titles, employers, and dates come from the snapshot. Writer wording is kept.
 * Omitted library entries stay off. They are not filled back in.
 * An included section with no bullets still prints its heading.
 */

import type { LibrarySnapshot } from "@/features/library/schemas";
import { ResumeContent, type ResumeContent as ResumeContentData } from "@/features/tailor/schemas";

import type { WriterDraft } from "./types";

export function draftToContent(
  draft: WriterDraft,
  snapshot: LibrarySnapshot,
  pageLimit: 1 | 2,
): ResumeContentData {
  const entries = snapshot.entries.map((entry) => {
    const section = draft.sections.find((item) => item.ref === entry.ref);
    const chosen = section?.included === false ? [] : (section?.lines ?? []);
    const included = section !== undefined && section.included !== false;
    const cited = new Set(chosen.flatMap((line) => line.sourceRefs));
    const written = chosen.map((line) => bullet(line.id, line.text, line.sourceRefs, true, snapshot));
    const omitted = entry.bullets
      .filter((item) => !cited.has(item.ref))
      .map((item) => bullet(item.id, item.text, [item.ref], false, snapshot));
    return {
      ref: entry.ref,
      kind: entry.kind,
      included,
      entryId: entry.id,
      bullets: included ? [...written, ...omitted] : entry.bullets.map((item) => bullet(item.id, item.text, [item.ref], false, snapshot)),
    };
  });

  const names = draft.skillRefs.flatMap((ref) => {
    const skill = snapshot.skills.find((item) => item.ref === ref);
    return skill ? [skill.name] : [];
  });

  return ResumeContent.parse({
    schemaVersion: 1,
    summary: { text: draft.summary, included: draft.summary.length > 0 },
    entries,
    skills: names.length > 0 ? [{ category: null, names }] : [],
    headline: draft.headline.length > 0 ? draft.headline : null,
    pageLimit,
  });
}

function bullet(
  id: string,
  text: string,
  sourceRefs: string[],
  included: boolean,
  snapshot: LibrarySnapshot,
) {
  const sources = sourceRefs.flatMap((ref) => {
    for (const entry of snapshot.entries) {
      const found = entry.bullets.find((item) => item.ref === ref);
      if (found) return [found.text];
    }
    return [];
  });
  return {
    id,
    text,
    included,
    sourceRefs,
    reverted: false,
    edited: false,
    originalText: sources.length > 0 ? sources.join(" ").slice(0, 400) : null,
    suggestion: null,
    suggestionNote: null,
    changeWhat: null,
    requirementIds: [],
    sourceIds: libraryBulletIds(sourceRefs, snapshot),
  };
}

/** Library bullet ids for these refs. A positional label such as E1.B1 is not an id. */
function libraryBulletIds(sourceRefs: readonly string[], snapshot: LibrarySnapshot): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const ref of sourceRefs) {
    const found = snapshotBullet(snapshot, ref);
    if (!found || found.id === ref || /^E\d+\.B\d+$/.test(found.id)) continue;
    if (seen.has(found.id)) continue;
    seen.add(found.id);
    ids.push(found.id);
  }
  return ids;
}

function snapshotBullet(snapshot: LibrarySnapshot, ref: string) {
  for (const entry of snapshot.entries) {
    const found = entry.bullets.find((item) => item.ref === ref);
    if (found) return found;
  }
  return undefined;
}
