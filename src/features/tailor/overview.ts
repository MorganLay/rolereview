/**
 * Tailoring overview for the resume workspace.
 * Counts and reasons come from the resume on screen, the library snapshot,
 * and requirement ids that exist on the job analysis. A stored strategy
 * can name which included entries carry the emphasis. Its narrative is not shown.
 */

import { strings } from "@/copy/strings";
import type { Requirement } from "@/features/jobs/schemas";
import type { LibrarySnapshot } from "@/features/library/schemas";

import { factConflictDetails, type FactConflictDetail } from "./conflicts";
import { bulletElementId, entryElementId, HEADLINE_ELEMENT_ID, SKILLS_SECTION_ID } from "./evidence";
import { groupMembers } from "./stints";
import { sameWording } from "./grounding";
import { restoreGapText } from "@/features/jobs/requirement-text";
import { shownEntry } from "./presentation";
import { bulletReview, type BulletReview } from "./review";
import type { ContentBullet, ResumeContent } from "./schemas";
import { SUMMARY_SECTION_ID } from "./workspace-nav";

const copy = strings.jobs.workspace.overview;
const MAX_METRICS = 4;
const MAX_NAMED = 4;
const MAX_REWRITE_GROUPS = 3;

const METRIC_PRIORITY = ["summary", "rewritten", "projects", "omitted", "retained"] as const;
const METRIC_DISPLAY = ["summary", "rewritten", "projects", "retained", "omitted"] as const;

export type OverviewMetricId = (typeof METRIC_PRIORITY)[number];

export type OverviewMetric = {
  id: OverviewMetricId;
  label: string;
};

export type OverviewLink = {
  label: string;
  elementId: string;
};

export type OverviewDecision = {
  id: string;
  heading: string;
  body: string;
  links: OverviewLink[];
};

export type TailoringOverview = {
  strategy: string;
  /** Compact counts. The long explanation stays in `decisions`. */
  line: string;
  metrics: OverviewMetric[];
  decisions: OverviewDecision[];
};

type SnapshotEntry = LibrarySnapshot["entries"][number];

type BulletFact = {
  id: string;
  included: boolean;
  reverted: boolean;
  elementId: string;
  entryKey: string;
  entryLabel: string;
  composed: boolean;
  review: BulletReview;
};

type EntryFact = {
  ref: string;
  kind: SnapshotEntry["kind"];
  label: string;
  included: boolean;
  elementId: string;
  bullets: BulletFact[];
};

export function tailoringOverview(input: {
  jobTitle: string;
  content: ResumeContent;
  snapshot: LibrarySnapshot;
  requirements: readonly Requirement[];
  /** Recorded on the version. Older resumes omit it. */
  wordingWhy?: string | null;
}): TailoringOverview {
  const role = input.jobTitle.trim() || copy.thisRole;
  const entries = entryFacts(input.content, input.snapshot, input.requirements);
  const summaryUpdated = summaryWasRewritten(input.content, input.snapshot);
  const lead = entries.find((entry) => entry.included && entry.kind === "EXPERIENCE") ?? null;
  const projects = entries.filter((entry) => entry.included && entry.kind === "PROJECT");
  const omittedEntries = entries.filter((entry) => !entry.included);
  const changed = includedBullets(entries).filter((bullet) => bullet.review.state === "applied");
  const rewritten = changed.filter((bullet) => !bullet.composed);
  const composed = changed.filter((bullet) => bullet.composed);
  const retained = includedBullets(entries).filter(
    (bullet) =>
      !bullet.reverted && (bullet.review.state === "none" || bullet.review.state === "restored"),
  );
  const reverted = includedBullets(entries).filter((bullet) => bullet.reverted);
  const omittedBullets = entries
    .filter((entry) => entry.included)
    .flatMap((entry) => entry.bullets.filter((bullet) => !bullet.included));

  const aimed = strategyText({
    role,
    summaryUpdated,
    rewritten: changed.length,
    lead,
    projects,
    emphasis: emphasisLabel(input.content, entries, input.snapshot),
  });
  const why = input.wordingWhy?.trim() ?? "";
  const strategy = why.length > 0 ? `${why} ${aimed}` : aimed;

  const conflictDetails = factConflictDetails(input.content, input.snapshot);
  const conflictCount =
    conflictDetails.length > 0
      ? conflictDetails.length
      : (input.content.review ?? []).filter(
          (item) => item.reason === "fact_conflict" || item.reason === "unresolved_dates",
        ).length;
  const gaps = (input.content.plan?.gaps ?? [])
    .map((gap) => restoreGapText(gap, input.requirements))
    .filter((gap) => gap.length > 0)
    .slice(0, 3);

  const notes = decisions({
    role,
    summaryUpdated,
    librarySummary: input.snapshot.profile.summary?.trim() ?? "",
    lead,
    includedExperience: entries.filter((entry) => entry.included && entry.kind === "EXPERIENCE"),
    projects,
    rewritten: changed,
    omittedEntries,
    omittedBullets: omittedBullets.length,
    review: input.content.review ?? [],
    roles: entries,
    combinedRefs: new Set(
      (input.content.review ?? [])
        .filter((item) => item.reason === "same_role")
        .map((item) => item.ref),
    ),
    pageNote: pageNote(input.content),
    reverted,
    gaps,
    conflicts: conflictDetails,
    conflictFallback: conflictDetails.length === 0 ? conflictCount : 0,
    shorter:
      input.content.pageLimit === 2 &&
      (input.content.review ?? []).some((item) => item.reason === "within_ceiling"),
    automatic: automaticLength(input.content),
  });
  notes.unshift(...openCheckDecisions(input.content, input.snapshot));

  return {
    strategy,
    line: summaryLine({
      rewritten: rewritten.length,
      composed: composed.length,
      projects: projects.length,
      omitted: omittedEntries.length + omittedBullets.length,
      conflicts: conflictCount,
    }),
    metrics: metrics({
      summaryUpdated,
      rewritten: rewritten.length,
      projects: projects.length,
      retained: retained.length,
      omittedEntries: omittedEntries.length,
      omittedBullets: omittedBullets.length,
    }),
    decisions: notes,
  };
}

function strategyText(input: {
  role: string;
  summaryUpdated: boolean;
  rewritten: number;
  lead: EntryFact | null;
  projects: EntryFact[];
  emphasis: string;
}): string {
  const selection = selectionClause(input.lead, input.projects);
  let body: string;
  if (!input.summaryUpdated && input.rewritten === 0 && selection.length === 0) {
    body = copy.libraryKept(input.role);
  } else {
    const opening = input.summaryUpdated
      ? copy.summaryFor(input.role)
      : input.rewritten > 0
        ? copy.rewrittenFor(input.role, input.rewritten)
        : copy.wordingKept(input.role);
    body = selection.length === 0 ? `${opening}.` : `${opening}. ${sentence(selection)}`;
  }
  if (input.emphasis.length === 0) return body;
  return `${copy.emphasized(input.emphasis)} ${body}`;
}

function emphasisLabel(
  content: ResumeContent,
  entries: readonly EntryFact[],
  snapshot: LibrarySnapshot,
): string {
  const leads = (content.plan?.evidence ?? []).filter((row) => row.use === "lead").map((row) => row.ref);
  if (leads.length === 0) return "";
  const shown = entries.filter((entry) => {
    if (!entry.included) return false;
    if (leads.includes(entry.ref)) return true;
    const members = groupMembers(snapshot.entries, snapshot.takenAt, entry.ref);
    return members.some((ref) => leads.includes(ref));
  });
  return joinAnd(shown.map((entry) => entry.label));
}

function selectionClause(lead: EntryFact | null, projects: EntryFact[]): string {
  const parts: string[] = [];
  if (lead) parts.push(copy.leads(clip(lead.label, 60)));
  const projectsClause = projectClause(projects);
  if (projectsClause) parts.push(projectsClause);
  return joinAnd(parts);
}

function projectClause(projects: EntryFact[]): string | null {
  const first = projects[0];
  if (!first) return null;
  if (projects.length === 1 && first.label.length <= 48) return copy.projectIncluded(first.label);
  return copy.projectsCount(projects.length);
}

function metrics(input: {
  summaryUpdated: boolean;
  rewritten: number;
  projects: number;
  retained: number;
  omittedEntries: number;
  omittedBullets: number;
}): OverviewMetric[] {
  const byId = new Map<OverviewMetricId, OverviewMetric>();
  if (input.summaryUpdated) byId.set("summary", { id: "summary", label: copy.summaryMetric });
  if (input.rewritten > 0) {
    byId.set("rewritten", { id: "rewritten", label: copy.rewrittenMetric(input.rewritten) });
  }
  if (input.projects > 0) {
    byId.set("projects", { id: "projects", label: copy.projectsMetric(input.projects) });
  }
  if (input.omittedEntries > 0) {
    byId.set("omitted", { id: "omitted", label: copy.omittedMetric(input.omittedEntries) });
  } else if (input.omittedBullets > 0) {
    byId.set("omitted", { id: "omitted", label: copy.omittedBulletsMetric(input.omittedBullets) });
  }
  if (input.retained > 0) {
    byId.set("retained", { id: "retained", label: copy.retainedMetric(input.retained) });
  }
  const chosen = new Set(
    METRIC_PRIORITY.filter((id) => byId.has(id)).slice(0, MAX_METRICS),
  );
  return METRIC_DISPLAY.flatMap((id) => {
    if (!chosen.has(id)) return [];
    const metric = byId.get(id);
    return metric ? [metric] : [];
  });
}

function decisions(input: {
  role: string;
  summaryUpdated: boolean;
  librarySummary: string;
  lead: EntryFact | null;
  includedExperience: EntryFact[];
  projects: EntryFact[];
  rewritten: BulletFact[];
  omittedEntries: EntryFact[];
  omittedBullets: number;
  review: readonly { ref: string; reason: string }[];
  roles: readonly EntryFact[];
  combinedRefs: ReadonlySet<string>;
  pageNote: string;
  reverted: BulletFact[];
  gaps: string[];
  conflicts: FactConflictDetail[];
  conflictFallback: number;
  shorter: boolean;
  automatic: "one" | "two" | "sparse" | null;
}): OverviewDecision[] {
  const items: OverviewDecision[] = [];
  if (input.summaryUpdated) {
    items.push({
      id: "summary",
      heading: copy.summaryHeading,
      body:
        input.librarySummary.length > 0
          ? copy.summaryReplaced(input.role)
          : copy.summaryWritten(input.role),
      links: [{ label: copy.summaryLink, elementId: SUMMARY_SECTION_ID }],
    });
  }
  if (input.lead) {
    const rest = input.includedExperience.filter((entry) => entry.ref !== input.lead?.ref);
    items.push({
      id: "experience",
      heading: copy.experienceHeading,
      body:
        rest.length === 0
          ? copy.experienceLeads(input.lead.label)
          : rest.length === 1
            ? copy.experienceAlso(input.lead.label, rest[0]?.label ?? "")
            : copy.experienceFirst(input.lead.label, joinAnd(rest.map((entry) => entry.label))),
      links: input.includedExperience.map(entryLink),
    });
  }
  const rewriteGroups = groupRewrites(input.rewritten);
  if (rewriteGroups.length > 0) {
    items.push({
      id: "rewrites",
      heading: copy.rewritesHeading,
      body: rewriteGroups.map((group) => group.body).join(" "),
      links: rewriteGroups.map((group) => group.link),
    });
  }
  if (input.projects.length > 0) {
    items.push({
      id: "projects",
      heading: copy.projectsHeading,
      body: projectsBody(input.projects),
      links: input.projects.slice(0, MAX_NAMED).map(entryLink),
    });
  }
  if (input.omittedEntries.length > 0 || input.omittedBullets > 0) {
    items.push({
      id: "omitted",
      heading: copy.omittedHeading,
      body: omittedBody(
        input.omittedEntries,
        input.omittedBullets,
        input.combinedRefs,
        input.pageNote,
        input.review,
        input.roles,
      ),
      links: input.omittedEntries.slice(0, MAX_NAMED).map(entryLink),
    });
  }
  if (input.reverted.length > 0) {
    items.push({
      id: "reverts",
      heading: copy.revertsHeading,
      body: copy.reverts(input.reverted.length),
      links: input.reverted.slice(0, MAX_NAMED).map((bullet) => ({
        label: clip(bullet.review.original, 48) || copy.revertedLink,
        elementId: bullet.elementId,
      })),
    });
  }
  if (input.gaps.length > 0) {
    items.push({
      id: "gaps",
      heading: copy.gapsHeading,
      body: copy.gapsBody(joinAnd(input.gaps)),
      links: [],
    });
  }
  if (input.conflicts.length > 0) {
    items.push({
      id: "conflicts",
      heading: copy.conflictsHeading,
      body: input.conflicts.map((conflict) => conflictBody(conflict)).join(" "),
      links: input.conflicts.flatMap((conflict) =>
        conflict.sides.map((side) => ({ label: side.label, elementId: side.elementId })),
      ),
    });
  } else if (input.conflictFallback > 0) {
    items.push({
      id: "conflicts",
      heading: copy.conflictsHeading,
      body: copy.conflictsUnnamed(input.conflictFallback),
      links: [],
    });
  }
  if (input.review.some((item) => item.reason === "page_overflow")) {
    items.push({
      id: "page-overflow",
      heading: copy.lengthHeading,
      body: copy.pageOverflow,
      links: [],
    });
  }
  if (input.automatic === "one") {
    items.push({
      id: "length",
      heading: copy.lengthHeading,
      body: copy.autoOnePage,
      links: [],
    });
  } else if (input.automatic === "two") {
    items.push({
      id: "length",
      heading: copy.lengthHeading,
      body: copy.autoTwoPages,
      links: [],
    });
  } else if (input.automatic === "sparse") {
    items.push({
      id: "length",
      heading: copy.lengthHeading,
      body: copy.autoKeptSparse,
      links: [],
    });
  } else if (input.shorter) {
    items.push({
      id: "length",
      heading: copy.lengthHeading,
      body: copy.shorterThanAllowance,
      links: [],
    });
  }
  return items;
}

function projectsBody(projects: EntryFact[]): string {
  const first = projects[0];
  if (!first) return "";
  const names = joinAnd(projects.map((entry) => entry.label));
  const selected =
    projects.length === 1 ? copy.projectSelected(first.label) : copy.projectsSelected(names);
  const tied = projects
    .map((entry) => ({ entry, requirement: citedRequirement(entry) }))
    .find((item) => item.requirement.length > 0);
  if (!tied) return selected;
  return `${selected} ${copy.projectTied(tied.entry.label, tied.requirement)}`;
}

function citedRequirement(entry: EntryFact): string {
  for (const bullet of entry.bullets) {
    if (!bullet.included || bullet.review.state !== "applied") continue;
    const requirement = bullet.review.requirements[0];
    if (requirement) return requirement.replace(/\s+/g, " ").trim();
  }
  return "";
}

function automaticLength(content: ResumeContent): "one" | "two" | "sparse" | null {
  const reasons = new Set((content.review ?? []).map((item) => item.reason));
  if (reasons.has("auto_one_page")) return "one";
  if (reasons.has("auto_kept_sparse")) return "sparse";
  if (reasons.has("auto_two_pages")) return "two";
  return null;
}

function pageNote(content: ResumeContent): string {
  const reasons = new Set((content.review ?? []).map((item) => item.reason));
  if (reasons.has("page_budget")) return copy.pageBudget;
  return "";
}

function omittedBody(
  entries: EntryFact[],
  bullets: number,
  combinedRefs: ReadonlySet<string>,
  page: string,
  review: readonly { ref: string; reason: string }[],
  roles: readonly EntryFact[],
): string {
  const combined = entries.filter((entry) => combinedRefs.has(entry.ref));
  const other = entries.filter((entry) => !combinedRefs.has(entry.ref));
  const reasoned = other.flatMap((entry) => {
    const sentence = leftOffSentence(entry, review, roles);
    return sentence ? [sentence] : [];
  });
  const plain = other.filter((entry) => leftOffSentence(entry, review, roles) === null);
  const sentences = [
    ...reasoned,
    namedOmission(plain, false),
    namedOmission(combined, true),
    bullets > 0 ? copy.bulletsOmitted(bullets) : "",
    page,
    copy.omittedStays,
  ];
  return sentences.filter((part) => part.length > 0).join(" ");
}

function leftOffSentence(
  entry: EntryFact,
  review: readonly { ref: string; reason: string }[],
  roles: readonly EntryFact[],
): string | null {
  const item = review.find((note) => note.ref === entry.ref || note.ref.startsWith(`${entry.ref}@`));
  if (!item) return null;
  if (item.reason === "left_off_unrelated") return copy.leftOffUnrelated(entry.label);
  if (item.reason === "left_off_overlap") return copy.leftOffOverlap(entry.label);
  if (item.reason === "left_off_kept") return copy.leftOffKept(entry.label);
  if (item.reason === "left_off_closer") {
    const closerRef = item.ref.split("@")[1] ?? "";
    const closer = roles.find((role) => role.ref === closerRef);
    return copy.leftOffCloser(entry.label, closer?.label ?? "Another role");
  }
  return null;
}

function namedOmission(entries: EntryFact[], combined: boolean): string {
  const shown = entries.slice(0, MAX_NAMED).map((entry) => entry.label);
  const rest = entries.length - shown.length;
  if (shown.length === 0) return "";
  if (combined) {
    return shown.length === 1 ? copy.combinedOne(shown[0] ?? "") : copy.combinedMany(joinAnd(shown));
  }
  if (shown.length === 1 && rest === 0) return copy.oneOmitted(shown[0] ?? "");
  if (rest === 0) return copy.manyOmitted(joinAnd(shown));
  return copy.omittedMore(joinAnd(shown), rest);
}

function groupRewrites(bullets: BulletFact[]): { body: string; link: OverviewLink }[] {
  const byEntry = new Map<string, BulletFact[]>();
  for (const bullet of bullets) {
    const list = byEntry.get(bullet.entryKey) ?? [];
    list.push(bullet);
    byEntry.set(bullet.entryKey, list);
  }
  const groups: { body: string; link: OverviewLink }[] = [];
  for (const list of byEntry.values()) {
    if (groups.length >= MAX_REWRITE_GROUPS) break;
    const first = list[0];
    if (!first) continue;
    const noted = list.find((bullet) => bullet.review.what || bullet.review.requirements[0]) ?? first;
    groups.push({
      body: rewriteBody(first.entryLabel, list.length, noted.review, list.every((bullet) => bullet.composed)),
      link: { label: first.entryLabel, elementId: first.elementId },
    });
  }
  return groups;
}

function summaryLine(input: {
  rewritten: number;
  composed: number;
  projects: number;
  omitted: number;
  conflicts: number;
}): string {
  const parts = [
    input.rewritten > 0 ? copy.rewrittenMetric(input.rewritten) : "",
    input.composed > 0 ? copy.composedMetric(input.composed) : "",
    input.projects > 0 ? copy.projectsMetric(input.projects) : "",
    input.omitted > 0 ? copy.leftOffMetric(input.omitted) : "",
    input.conflicts > 0 ? copy.conflictMetric(input.conflicts) : "",
  ].filter((part) => part.length > 0);
  return parts.join(" · ");
}

function conflictBody(conflict: FactConflictDetail): string {
  const values = conflict.sides.map((side) => copy.conflictValue(side.label, side.value));
  return copy.conflictDetail(conflict.role, conflict.field, joinAnd(values));
}

function rewriteBody(label: string, count: number, review: BulletReview, composed: boolean): string {
  const lead = composed ? copy.composedIn(count, label) : copy.rewrittenIn(count, label);
  const what = review.what ? ensurePeriod(review.what) : "";
  const requirement = review.requirements[0]?.replace(/\s+/g, " ").trim() ?? "";
  const tied = requirement ? copy.tiedTo(requirement) : "";
  const detail = [what, tied].filter((part) => part.length > 0).join(" ");
  if (detail.length > 0) return `${lead} ${detail}`;
  if (composed) return lead;
  return `${lead} ${copy.rewriteUnspecified}`;
}

function entryFacts(
  content: ResumeContent,
  snapshot: LibrarySnapshot,
  requirements: readonly Requirement[],
): EntryFact[] {
  const byRef = new Map(snapshot.entries.map((entry) => [entry.ref, entry]));
  return content.entries.flatMap((entry) => {
    const source = byRef.get(entry.ref);
    if (!source) return [];
    const shown = shownEntry(entry, source);
    const label = entryLabel(shown.title, shown.organization);
    return [
      {
        ref: entry.ref,
        kind: source.kind,
        label,
        included: entry.included,
        elementId: entryElementId(entry.ref),
        bullets: entry.bullets.map((bullet) => ({
          id: bullet.id,
          included: bullet.included,
          reverted: bullet.reverted,
          elementId: bulletElementId(bullet.id),
          entryKey: entry.ref,
          entryLabel: label,
          composed: bullet.sourceRefs.length > 1,
          review: bulletReview(bullet, libraryText(bullet, source), requirements),
        })),
      },
    ];
  });
}

function includedBullets(entries: EntryFact[]): BulletFact[] {
  return entries
    .filter((entry) => entry.included)
    .flatMap((entry) => entry.bullets.filter((bullet) => bullet.included));
}

function libraryText(bullet: ContentBullet, entry: SnapshotEntry): string {
  const ref = bullet.sourceRefs[0];
  const source = ref ? entry.bullets.find((item) => item.ref === ref) : undefined;
  return source?.text ?? bullet.originalText ?? "";
}

function summaryWasRewritten(content: ResumeContent, snapshot: LibrarySnapshot): boolean {
  if (!content.summary.included) return false;
  const current = content.summary.text.trim();
  if (current.length === 0) return false;
  return !sameWording(current, snapshot.profile.summary?.trim() ?? "");
}

function entryLabel(title: string, organization: string | null): string {
  const name = title.trim();
  const org = organization?.trim() ?? "";
  if (name && org) return `${name} at ${org}`;
  return name || org || strings.jobs.workspace.untitled;
}

function entryLink(entry: EntryFact): OverviewLink {
  return { label: entry.label, elementId: entry.elementId };
}

function joinAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]}, and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function sentence(clause: string): string {
  const trimmed = clause.trim();
  if (trimmed.length === 0) return "";
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.`;
}

function ensurePeriod(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) return "";
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).trimEnd()}…`;
}

const CITATION_REASONS = new Set(["unknown_source", "attribution_conflict"]);
const CLAIM_REASONS = new Set(["unsupported_number", "unsupported_action", "skill_not_in_role"]);
const RENDER_REASONS = new Set(["render_mismatch", "render_unchecked"]);
const CARRY_REASONS = new Set(["edit_unmapped", "exclusion_unmapped"]);

function openCheckDecisions(content: ResumeContent, snapshot: LibrarySnapshot): OverviewDecision[] {
  const decisions: OverviewDecision[] = [];
  for (const [index, item] of (content.review ?? []).entries()) {
    const decision = describeOpenCheck(item, content, snapshot, index);
    if (decision) decisions.push(decision);
  }
  return decisions;
}

function describeOpenCheck(
  item: { ref: string; reason: string },
  content: ResumeContent,
  snapshot: LibrarySnapshot,
  index: number,
): OverviewDecision | null {
  const quoted = clip(checkSubject(item, content, snapshot), 120);
  if (item.reason === "unknown_source" && (item.ref === "skills" || item.ref.startsWith("skill:"))) {
    const cited = item.ref.startsWith("skill:") ? item.ref.slice("skill:".length) : item.ref;
    return {
      id: `check-${index}`,
      heading: copy.citationHeading,
      body: copy.unknownSkill(cited || "skills"),
      links: [{ label: skillCopyLabel(cited), elementId: SKILLS_SECTION_ID }],
    };
  }
  if (CITATION_REASONS.has(item.reason)) {
    return {
      id: `check-${index}`,
      heading: copy.citationHeading,
      body: item.reason === "attribution_conflict" ? copy.outsideCitation(quoted) : copy.unknownCitation(quoted),
      links: checkLinks(item, content, snapshot),
    };
  }
  if (item.reason === "credential_left_off") {
    const name = item.ref.startsWith("cred:") ? item.ref.slice("cred:".length) : item.ref;
    return {
      id: `check-${index}`,
      heading: copy.claimHeading,
      body: copy.credentialLeftOff(name || "This credential"),
      links: credentialLinks(name, content, snapshot),
    };
  }
  if (CLAIM_REASONS.has(item.reason)) {
    return {
      id: `check-${index}`,
      heading: copy.claimHeading,
      body:
        item.reason === "unsupported_number"
          ? copy.unsupportedNumber(quoted)
          : item.reason === "unsupported_action"
            ? copy.unsupportedAction(quoted)
            : copy.skillNotInRole(quoted),
      links: checkLinks(item, content, snapshot),
    };
  }
  if (item.reason === "render_unchecked") {
    return {
      id: `check-${index}`,
      heading: copy.renderHeading,
      body: copy.renderUnchecked,
      links: [],
    };
  }
  if (RENDER_REASONS.has(item.reason)) {
    const links = renderLinks(item.ref, content, snapshot);
    return {
      id: `check-${index}`,
      heading: copy.renderHeading,
      body: copy.renderMissing(quoted),
      links,
    };
  }
  if (CARRY_REASONS.has(item.reason)) {
    return {
      id: `check-${index}`,
      heading: copy.carryHeading,
      body: item.reason === "edit_unmapped" ? copy.editUnmapped(quoted) : copy.exclusionUnmapped(quoted),
      links: checkLinks(item, content, snapshot),
    };
  }
  return null;
}

function skillCopyLabel(cited: string): string {
  const label = cited.trim();
  return label.length > 0 ? label : "Skills";
}

function checkSubject(
  item: { ref: string; reason: string },
  content: ResumeContent,
  snapshot: LibrarySnapshot,
): string {
  const bullet = findBullet(content, item.ref);
  if (bullet) return bullet.text;
  if (item.ref === "headline") return content.headline ?? "Headline";
  if (item.ref === "summary") return content.summary.text || "Summary";
  if (item.ref === "render") return "the rendered page";
  const entry = content.entries.find((row) => row.ref === item.ref);
  const source = snapshot.entries.find((row) => row.ref === item.ref);
  if (source) return source.title;
  if (entry) return entry.ref;
  return item.ref;
}

function credentialLinks(name: string, content: ResumeContent, snapshot: LibrarySnapshot): OverviewLink[] {
  const needle = name.trim().toLowerCase();
  if (needle.length === 0) return [];
  for (const source of snapshot.entries) {
    const haystack = [source.title, ...source.bullets.map((bullet) => bullet.text)].join("\n").toLowerCase();
    if (!haystack.includes(needle)) continue;
    if (!content.entries.some((entry) => entry.ref === source.ref)) continue;
    return [{ label: source.title, elementId: entryElementId(source.ref) }];
  }
  return [];
}

function checkLinks(
  item: { ref: string },
  content: ResumeContent,
  snapshot: LibrarySnapshot,
): OverviewLink[] {
  const bullet = findBullet(content, item.ref);
  if (bullet) return [{ label: clip(bullet.text, 80), elementId: bulletElementId(bullet.id) }];
  if (item.ref === "headline" || content.headline === item.ref) {
    return [{ label: clip(content.headline ?? "Headline", 80), elementId: HEADLINE_ELEMENT_ID }];
  }
  if (item.ref === "summary") return [{ label: copy.summaryLink, elementId: SUMMARY_SECTION_ID }];
  const entry = snapshot.entries.find((row) => row.ref === item.ref);
  if (entry && content.entries.some((row) => row.ref === entry.ref)) {
    return [{ label: entry.title, elementId: entryElementId(entry.ref) }];
  }
  return renderLinks(item.ref, content, snapshot);
}

function renderLinks(line: string, content: ResumeContent, snapshot: LibrarySnapshot): OverviewLink[] {
  const needle = line.replace(/\s+/g, " ").trim().toLowerCase();
  if (needle.length === 0 || needle === "render") return [];
  for (const entry of content.entries) {
    for (const bullet of entry.bullets) {
      if (bullet.text.replace(/\s+/g, " ").trim().toLowerCase() === needle) {
        return [{ label: clip(bullet.text, 80), elementId: bulletElementId(bullet.id) }];
      }
    }
  }
  if (content.headline && content.headline.replace(/\s+/g, " ").trim().toLowerCase() === needle) {
    return [{ label: clip(content.headline, 80), elementId: HEADLINE_ELEMENT_ID }];
  }
  if (content.summary.text.replace(/\s+/g, " ").trim().toLowerCase() === needle) {
    return [{ label: copy.summaryLink, elementId: SUMMARY_SECTION_ID }];
  }
  for (const source of snapshot.entries) {
    if (!content.entries.some((row) => row.ref === source.ref)) continue;
    const detail = [source.organization, source.location].filter((part) => part && part.trim().length > 0).join(" · ");
    if (source.title.trim().toLowerCase() === needle || detail.toLowerCase() === needle) {
      return [{ label: source.title, elementId: entryElementId(source.ref) }];
    }
  }
  return [];
}

function findBullet(content: ResumeContent, ref: string): ContentBullet | undefined {
  for (const entry of content.entries) {
    const bullet = entry.bullets.find((item) => item.id === ref);
    if (bullet) return bullet;
  }
  return undefined;
}
