import "server-only";

import { can } from "@/features/billing/entitlements";
import { quotaSnapshot } from "@/features/billing/quota";
import { formatJobInstant } from "@/features/jobs/format";
import { recoverRequirements } from "@/features/jobs/requirement-text";
import { JobAnalysis } from "@/features/jobs/schemas";
import { ENTRY_KINDS, LibrarySnapshot } from "@/features/library/schemas";
import type { Plan } from "@/generated/prisma/enums";
import { db } from "@/lib/db";
import { resolveResumeTemplate } from "@/lib/pdf/template";

import type { LibraryEntryOption, ResumeWorkspaceData } from "./content";
import { MatchReport, ResumeContent, TailorOptions } from "./schemas";
import {
  blankWordingChoice,
  wordingWhy,
  type ChosenLine,
  type WordingChoice,
} from "./wording-choice";
import {
  displayedTailorStatus,
  tailorRetry,
  type JobDocuments,
} from "./status";
import { versionIsFrozen, versionTitle } from "./version";

export type { JobDocuments };

/** Version cards and whether this library can be tailored. Scoped to the user. */
export async function getJobDocuments(
  userId: string,
  plan: Plan,
  jobId: string,
): Promise<JobDocuments> {
  const [entries, skills, quota, row] = await Promise.all([
    db.entry.count({ where: { userId } }),
    db.skill.count({ where: { userId } }),
    quotaSnapshot({ id: userId, plan }, "TAILOR"),
    db.job.findFirst({
      where: { id: jobId, userId },
      select: {
        company: true,
        user: { select: { timezone: true } },
        tailoredResumes: {
          orderBy: { version: "desc" },
          select: {
            id: true,
            version: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            matchScore: true,
            templateId: true,
            rating: true,
            label: true,
            submittedAt: true,
            exportedAt: true,
            options: true,
          },
        },
      },
    }),
  ]);

  const now = new Date();
  const timeZone = row?.user.timezone || "America/Toronto";
  const versions = (row?.tailoredResumes ?? []).map((resume) => {
    const retry = tailorRetry(resume.options);
    return {
      id: resume.id,
      version: resume.version,
      status: displayedTailorStatus(resume.status, resume.updatedAt, now),
      createdLabel: formatJobInstant(resume.createdAt.toISOString(), timeZone),
      matchScore: resume.matchScore,
      templateId: resume.templateId,
      rating: ratingValue(resume.rating),
      submitted: versionIsFrozen(resume.submittedAt),
      exported: resume.exportedAt !== null,
      title: versionTitle({
        label: resume.label,
        company: row?.company ?? "",
        createdAt: resume.createdAt,
        timeZone,
      }),
      length: retry.length,
      emphasis: retry.emphasis,
    };
  });

  const wording = await jobWording(userId, jobId);
  return {
    canTailor: entries + skills > 0,
    tailorsLeft: quota.remaining,
    pending: versions.some((version) => version.status === "PENDING"),
    versions,
    wording: {
      choice: wording.choice,
      headlines: wording.headlines,
      summaries: wording.summaries,
      bullets: wording.bullets,
    },
  };
}

function ratingValue(value: number | null): 1 | -1 | null {
  if (value === 1 || value === -1) return value;
  return null;
}

/** A READY resume the user can edit. Missing, pending, or failed → null. */
export async function getResumeWorkspace(
  userId: string,
  plan: Plan,
  jobId: string,
  resumeId: string,
): Promise<ResumeWorkspaceData | null> {
  const [row, entries] = await Promise.all([
    db.tailoredResume.findFirst({
      where: { id: resumeId, jobId, userId },
      select: {
        id: true,
        version: true,
        status: true,
        updatedAt: true,
        templateId: true,
        label: true,
        submittedAt: true,
        createdAt: true,
        content: true,
        librarySnapshot: true,
        matchReport: true,
        options: true,
        job: {
          select: {
            title: true,
            company: true,
            rawText: true,
            analysis: true,
            status: true,
            submittedResumeId: true,
          },
        },
        user: { select: { timezone: true } },
      },
    }),
    db.entry.findMany({
      where: { userId },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: {
        id: true,
        title: true,
        organization: true,
        kind: true,
        sortOrder: true,
      },
    }),
  ]);
  if (!row || row.status !== "READY") return null;

  const content = ResumeContent.safeParse(row.content);
  const snapshot = LibrarySnapshot.safeParse(row.librarySnapshot);
  if (!content.success || !snapshot.success) return null;

  const report = MatchReport.safeParse(row.matchReport);
  const analysis = JobAnalysis.safeParse(row.job.analysis);

  return {
    jobId,
    jobTitle: row.job.title,
    company: row.job.company,
    resumeId: row.id,
    version: row.version,
    savedAt: row.updatedAt.toISOString(),
    timeZone: row.user.timezone || "America/Toronto",
    content: content.data,
    snapshot: snapshot.data,
    match: report.success ? report.data : { verdicts: [], score: null },
    requirements: analysis.success
      ? recoverRequirements(analysis.data.requirements, row.job.rawText)
      : [],
    keywords: analysis.success ? analysis.data.keywords : [],
    libraryEntries: sortLibraryEntries(entries),
    templateId: resolveResumeTemplate(null, row.templateId, {
      modern: true,
      compact: true,
    }),
    submitted: row.id === row.job.submittedResumeId,
    label: row.label,
    title: versionTitle({
      label: row.label,
      company: row.job.company,
      createdAt: row.createdAt,
      timeZone: row.user.timezone || "America/Toronto",
    }),
    frozen: versionIsFrozen(row.submittedAt),
    submittedOn: row.submittedAt
      ? formatJobInstant(row.submittedAt.toISOString(), row.user.timezone || "America/Toronto")
      : null,
    jobStatus: row.job.status,
    wordingWhy: TailorOptions.safeParse(row.options ?? {}).data?.wordingWhy ?? null,
    templates: {
      modern: can({ plan }, "template:modern"),
      compact: can({ plan }, "template:compact"),
      docx: can({ plan }, "docx"),
    },
  };
}

/** Same order as the library page: section, then sort order. */
export type ResolvedWording = {
  choice: WordingChoice | null;
  lines: ChosenLine[];
  why: string;
  headlines: { id: string; text: string }[];
  summaries: { id: string; text: string }[];
  bullets: { bulletId: string; libraryText: string; variants: { id: string; text: string }[] }[];
};

/** Approved lines for this job, and the manual choice when one is saved. */
export async function jobWording(userId: string, jobId: string): Promise<ResolvedWording> {
  const [job, variants, libraryBullets] = await Promise.all([
    db.job.findFirst({
      where: { id: jobId, userId },
      select: { wordingChoice: true },
    }),
    db.wordingVariant.findMany({
      where: {
        userId,
        status: "APPROVED",
        OR: [{ jobId: null }, { jobId }],
      },
      select: { id: true, kind: true, bulletId: true, jobId: true, text: true },
      orderBy: { createdAt: "asc" },
    }),
    db.bullet.findMany({
      where: { userId },
      select: { id: true, text: true },
    }),
  ]);
  const saved = blankWordingChoice(readChoice(job?.wordingChoice));
  const byId = new Map(variants.map((variant) => [variant.id, variant]));
  const lines: ChosenLine[] = [];
  const headline = saved?.headlineId ? byId.get(saved.headlineId) : undefined;
  if (headline && headline.kind === "HEADLINE" && headline.jobId === null) {
    lines.push({ id: headline.id, kind: "HEADLINE", bulletId: null, text: headline.text });
  }
  const summary = saved?.summaryId ? byId.get(saved.summaryId) : undefined;
  if (summary && summary.kind === "SUMMARY" && (summary.jobId === null || summary.jobId === jobId)) {
    lines.push({ id: summary.id, kind: "SUMMARY", bulletId: null, text: summary.text });
  }
  const bulletChoices: { bulletId: string; variantId: string }[] = [];
  for (const pick of saved?.bullets ?? []) {
    const variant = byId.get(pick.variantId);
    if (
      !variant ||
      variant.kind !== "BULLET" ||
      variant.bulletId !== pick.bulletId ||
      (variant.jobId !== null && variant.jobId !== jobId)
    ) {
      continue;
    }
    lines.push({
      id: variant.id,
      kind: "BULLET",
      bulletId: pick.bulletId,
      text: variant.text,
    });
    bulletChoices.push(pick);
  }
  const choice =
    saved && lines.length > 0
      ? {
          headlineId: lines.some((line) => line.kind === "HEADLINE") ? saved.headlineId : null,
          summaryId: lines.some((line) => line.kind === "SUMMARY") ? saved.summaryId : null,
          bullets: bulletChoices,
        }
      : null;
  const textByBullet = new Map(libraryBullets.map((bullet) => [bullet.id, bullet.text]));
  const grouped = new Map<string, { id: string; text: string }[]>();
  for (const variant of variants) {
    if (variant.kind !== "BULLET" || !variant.bulletId) continue;
    const list = grouped.get(variant.bulletId) ?? [];
    list.push({ id: variant.id, text: variant.text });
    grouped.set(variant.bulletId, list);
  }
  return {
    choice: choice && (choice.headlineId || choice.summaryId || choice.bullets.length > 0) ? choice : null,
    lines: choice ? lines : [],
    why: wordingWhy(choice && lines.length > 0 ? choice : null, variants.length > 0),
    headlines: variants
      .filter((variant) => variant.kind === "HEADLINE" && variant.jobId === null)
      .map((variant) => ({ id: variant.id, text: variant.text })),
    summaries: variants
      .filter((variant) => variant.kind === "SUMMARY")
      .map((variant) => ({ id: variant.id, text: variant.text })),
    bullets: [...grouped.entries()].map(([bulletId, options]) => ({
      bulletId,
      libraryText: textByBullet.get(bulletId) ?? "",
      variants: options,
    })),
  };
}

function readChoice(value: unknown): WordingChoice {
  if (!value || typeof value !== "object") {
    return { headlineId: null, summaryId: null, bullets: [] };
  }
  const row = value as {
    headlineId?: unknown;
    summaryId?: unknown;
    bullets?: unknown;
  };
  const bullets = Array.isArray(row.bullets) ? row.bullets : [];
  return {
    headlineId: typeof row.headlineId === "string" ? row.headlineId : null,
    summaryId: typeof row.summaryId === "string" ? row.summaryId : null,
    bullets: bullets.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const pick = item as { bulletId?: unknown; variantId?: unknown };
      if (typeof pick.bulletId !== "string" || typeof pick.variantId !== "string") return [];
      return [{ bulletId: pick.bulletId, variantId: pick.variantId }];
    }),
  };
}

function sortLibraryEntries(
  entries: (LibraryEntryOption & { sortOrder: number })[],
): LibraryEntryOption[] {
  return [...entries]
    .sort((a, b) => {
      const kindDelta = ENTRY_KINDS.indexOf(a.kind) - ENTRY_KINDS.indexOf(b.kind);
      if (kindDelta !== 0) return kindDelta;
      return a.sortOrder - b.sortOrder || a.id.localeCompare(b.id);
    })
    .map((entry) => ({
      id: entry.id,
      title: entry.title,
      organization: entry.organization,
      kind: entry.kind,
    }));
}
