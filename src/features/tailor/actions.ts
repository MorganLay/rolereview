"use server";

import { revalidatePath } from "next/cache";
import { nanoid } from "nanoid";

import { strings } from "@/copy/strings";
import { can } from "@/features/billing/entitlements";
import { checkQuota } from "@/features/billing/quota";
import { applyStatusChange } from "@/features/jobs/pipeline";
import { getLibrary } from "@/features/library/queries";
import { LibrarySnapshot, zodFieldErrors } from "@/features/library/schemas";
import { serializeLibrary } from "@/features/library/serialize";
import { approvedBulletWordings } from "@/features/library/wording-store";
import type { Library } from "@/features/library/types";
import { recoverRequirements } from "@/features/jobs/requirement-text";
import { JobAnalysis } from "@/features/jobs/schemas";
import { Prisma } from "@/generated/prisma/client";
import type { JobStatus } from "@/generated/prisma/enums";
import {
  buildRepairContent,
  REPAIR_SYSTEM,
  RepairSchema,
} from "@/lib/ai/prompts/tailor-repair";
import {
  buildEditorialContent,
  buildReviseContent,
  EDITORIAL_SYSTEM,
  EditorialSchema,
  REVISE_SYSTEM,
  ReviseSchema,
} from "@/lib/ai/prompts/tailor-revise";
import { buildContent, normalizeTailorOutput, OutputSchema, SYSTEM } from "@/lib/ai/prompts/tailor";
import { settlePageLength } from "@/features/tailor/page-fit";
import { lineageText } from "@/features/tailor/canonical";
import { sameRoleText } from "@/features/tailor/stints";
import { modelFailure, runStructured } from "@/lib/ai/run";
import { requireUserForAction } from "@/lib/auth";
import { tailorPipeline } from "@/lib/env";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/result";

import { assembleResumeContent } from "./assemble";
import { composeResume } from "./compose";
import {
  applyAcceptedRepairs,
  countRevertedBullets,
  mergeRepair,
  repairTargets,
  withRepairNotes,
} from "./repair";
import {
  acceptEditorial,
  acceptRevision,
  editorialLibrary,
  mergeRevision,
  notesForAccepted,
  notesForEditorial,
  revisionRoute,
} from "./revise";
import { preferSavedWording, variantPrompt } from "./variants";
import { applyWordingChoice, type ChosenLine } from "./wording-choice";
import { jobWording } from "./queries";
import { applyResumeEdit, preserveUserEdits, preserveUserExclusions } from "./content";
import { TAILOR_STALE_MS } from "./status";
import { scoreMatch } from "./score";
import {
  ResumeContent,
  TailorOptions,
  ValidatedTailorOutput,
  pageCeiling,
  type ResumeLengthChoice,
  markResumeSubmittedSchema,
  rateResumeSchema,
  saveResumeContentSchema,
  setResumeLabelSchema,
  setResumeTemplateSchema,
  tailorResumeSchema,
} from "./schemas";
import { validateTailorOutput } from "./validate";
import {
  applyWriterMeasurement,
  prepareWriterResume,
  readWriterDraft,
  writerAiOutput,
  WRITER_UNRESOLVED,
  writerIncludedLines,
  writerOutputSchema,
  writerRequest,
} from "./writer-draft";
import { nextVersionNumber, normalizeVersionLabel, versionIsFrozen } from "./version";

const copy = strings.jobs.documents;

export type TailorResumeResult = {
  resumeId: string;
};

/** Tailor a resume for one job. docs/03-ARCHITECTURE.md → Data flow: tailor. */
export async function tailorResume(
  input: unknown,
): Promise<ActionResult<TailorResumeResult>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = tailorResumeSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  const job = await db.job.findFirst({
    where: { id: parsed.data.jobId, userId: user.id },
    select: {
      id: true,
      title: true,
      company: true,
      rawText: true,
      analysisStatus: true,
      analysis: true,
    },
  });
  if (!job) return fail("NOT_FOUND");

  const parsedAnalysis =
    job.analysisStatus === "READY" ? JobAnalysis.safeParse(job.analysis) : null;
  if (!parsedAnalysis?.success) {
    return fail("VALIDATION", { job: [copy.disabledAnalysis] });
  }
  const analysis = {
    success: true as const,
    data: {
      ...parsedAnalysis.data,
      requirements: recoverRequirements(parsedAnalysis.data.requirements, job.rawText),
    },
  };

  const library = await getLibrary(user.id);
  if (!library) return fail("NOT_FOUND");
  if (!libraryHasMaterial(library)) {
    return fail("VALIDATION", { library: [copy.disabledLibrary] });
  }

  const quota = await checkQuota(user, "TAILOR");
  if (!quota.allowed) return fail("QUOTA_EXCEEDED");

  const pipeline = tailorPipeline();
  const wording = await jobWording(user.id, job.id);
  const options = TailorOptions.parse({
    length: parsed.data.length,
    ...(parsed.data.emphasis ? { emphasis: parsed.data.emphasis } : {}),
    pipeline,
    wordingWhy: wording.why,
  });
  const now = new Date();
  const serialized = serializeLibrary(library, now.toISOString());
  const savedWordings = await approvedBulletWordings(user.id, job.id);

  let resumeId: string;
  try {
    const claimed = await claimVersion({
      userId: user.id,
      jobId: job.id,
      now,
      options,
      snapshot: serialized.snapshot,
    });
    if (claimed === "conflict") return fail("CONFLICT");
    resumeId = claimed.id;
  } catch {
    return fail("INTERNAL");
  }

  try {
    if (pipeline === "writer") {
      return await saveWriterResume({
        userId: user.id,
        resumeId,
        jobId: job.id,
        posting: job.rawText,
        analysis: analysis.data,
        snapshot: serialized.snapshot,
        length: options.length,
        savedWording: variantPrompt(serialized.snapshot, savedWordings),
        sameRole: sameRoleText(serialized.snapshot.entries, serialized.snapshot.takenAt),
        lineage: lineageText(serialized.snapshot.entries, serialized.snapshot.takenAt),
        chosenLines: wording.lines,
      });
    }
    const result = await runStructured({
      kind: "TAILOR",
      userId: user.id,
      system: SYSTEM,
      content: buildContent({
        libraryText: serialized.text,
        title: job.title,
        company: job.company,
        seniority: analysis.data.seniority,
        requirements: analysis.data.requirements,
        keywords: analysis.data.keywords,
        posting: job.rawText,
        length: options.length,
        emphasis: options.emphasis ?? null,
        variantsText: variantPrompt(serialized.snapshot, savedWordings),
        sameRole: sameRoleText(serialized.snapshot.entries, serialized.snapshot.takenAt),
        lineage: lineageText(serialized.snapshot.entries, serialized.snapshot.takenAt),
      }),
      schema: OutputSchema,
      normalize: normalizeTailorOutput,
      refId: resumeId,
    });
    if (!result.ok) {
      await markFailed(user.id, resumeId, result.code, "legacy");
      revalidateJob(job.id);
      return fail(modelFailure(result.code));
    }

    const prepared = preferSavedWording(result.data, savedWordings, serialized.snapshot);
    let guard = validateTailorOutput(
      prepared.output,
      serialized.snapshot,
      analysis.data,
    );
    let notes = prepared.why;
    const targets = repairTargets(prepared.output, guard, serialized.snapshot);
    if (targets.length > 0) {
      try {
        const repair = await runStructured({
          kind: "TAILOR",
          userId: user.id,
          countsTowardQuota: false,
          system: REPAIR_SYSTEM,
          content: buildRepairContent({
            title: job.title,
            company: job.company,
            requirements: analysis.data.requirements,
            targets,
          }),
          schema: RepairSchema,
          refId: resumeId,
        });
        const parsed = repair.ok ? RepairSchema.safeParse(repair.data) : null;
        if (parsed?.success) {
          const merged = mergeRepair(prepared.output, parsed.data.bullets, targets);
          const second = validateTailorOutput(
            merged,
            serialized.snapshot,
            analysis.data,
          );
          const chosen = applyAcceptedRepairs(guard.output, second.output, targets);
          if (chosen.accepted.length > 0) {
            const summaryReverts = Math.max(
              0,
              guard.reverts - countRevertedBullets(guard.output),
            );
            const accepted = new Set(chosen.accepted);
            guard = {
              output: chosen.output,
              reverts: summaryReverts + countRevertedBullets(chosen.output),
              issues: guard.issues.filter(
                (issue) =>
                  !(
                    accepted.has(issue.ref) &&
                    (issue.code === "G4" || issue.code === "G13" || issue.code === "G16")
                  ),
              ),
            };
            notes = withRepairNotes(notes, parsed.data.bullets, chosen.accepted);
          }
        }
      } catch {
        // The first guarded resume still stands.
      }
    }
    const route = revisionRoute({
      output: guard.output,
      snapshot: serialized.snapshot,
      analysis: analysis.data,
    });
    let editorialApplied = false;
    if (route.kind === "editorial" && guard.output.plan) {
      try {
        const revised = await runStructured({
          kind: "TAILOR",
          userId: user.id,
          countsTowardQuota: false,
          system: EDITORIAL_SYSTEM,
          content: buildEditorialContent({
            title: job.title,
            company: job.company,
            length: options.length,
            strategy: guard.output.plan,
            doubts: route.doubts,
            draft: guard.output.entries.map((entry) => ({
              ref: entry.ref,
              bullets: entry.bullets.map((bullet) => ({
                sourceRefs: bullet.sourceRefs,
                text: bullet.text,
              })),
            })),
            library: editorialLibrary({
              output: guard.output,
              snapshot: serialized.snapshot,
              targets: route.targets,
            }),
            sameRole: sameRoleText(serialized.snapshot.entries, serialized.snapshot.takenAt),
          }),
          schema: EditorialSchema,
          refId: resumeId,
        });
        const parsed = revised.ok ? EditorialSchema.safeParse(revised.data) : null;
        if (parsed?.success && parsed.data.changed) {
          const second = validateTailorOutput(
            {
              ...guard.output,
              summary: parsed.data.summary,
              entries: parsed.data.entries.map((entry) => ({
                ref: entry.ref,
                bullets: entry.bullets.map((bullet) => ({
                  sourceRefs: bullet.sourceRefs,
                  text: bullet.text,
                })),
              })),
              requirementMatches: guard.output.requirementMatches.map((match) => ({
                requirementId: match.requirementId,
                verdict: match.verdict === "unassessed" ? "missing" : match.verdict,
                evidenceRefs: [...match.evidenceRefs],
                note: match.note,
              })),
            },
            serialized.snapshot,
            analysis.data,
          );
          const chosen = acceptEditorial(guard.output, second.output);
          if (chosen.accepted && second.reverts <= guard.reverts) {
            editorialApplied = true;
            guard = {
              output: chosen.output,
              reverts: second.reverts,
              issues: second.issues,
            };
            notes = notesForEditorial(notes, parsed.data.entries);
          }
        }
      } catch {
        // The guarded draft still stands.
      }
    }
    if (!editorialApplied && route.kind !== "none" && route.targets.length > 0) {
      const gaps = route.targets;
      try {
        const revised = await runStructured({
          kind: "TAILOR",
          userId: user.id,
          countsTowardQuota: false,
          system: REVISE_SYSTEM,
          content: buildReviseContent({
            title: job.title,
            company: job.company,
            targets: gaps,
          }),
          schema: ReviseSchema,
          refId: resumeId,
        });
        if (revised.ok) {
          const merged = mergeRevision(guard.output, revised.data.entries, gaps);
          const second = validateTailorOutput(
            merged.output,
            serialized.snapshot,
            analysis.data,
          );
          const chosen = acceptRevision(
            guard.output,
            second.output,
            gaps.map((target) => target.entryRef),
          );
          if (chosen.accepted.length > 0) {
            const summaryReverts = Math.max(
              0,
              guard.reverts - countRevertedBullets(guard.output),
            );
            guard = {
              output: chosen.output,
              reverts: summaryReverts + countRevertedBullets(chosen.output),
              issues: guard.issues,
            };
            notes = notesForAccepted(notes, merged.notes, chosen.accepted, chosen.output);
          }
        }
      } catch {
        // The guarded draft still stands.
      }
    }
    logGuard(user.id, resumeId, guard.reverts, guard.issues);
    const composition = composeResume({
      output: guard.output,
      snapshot: serialized.snapshot,
      analysis: analysis.data,
      length: options.length,
    });
    const assembled = assembleResumeContent(
      composition.output,
      serialized.snapshot,
      nanoid,
      notes,
      composition,
    );
    const previous = await db.tailoredResume.findFirst({
      where: {
        userId: user.id,
        jobId: job.id,
        status: "READY",
        NOT: { id: resumeId },
      },
      orderBy: { version: "desc" },
      select: { content: true, aiOutput: true },
    });
    const previousContent = previous
      ? ResumeContent.safeParse(previous.content)
      : null;
    const previousAi = previous
      ? ValidatedTailorOutput.safeParse(previous.aiOutput)
      : null;
    const edited = preserveUserEdits(
      assembled,
      previousContent?.success ? previousContent.data : null,
      previousAi?.success ? previousAi.data : null,
    );
    const fitted = await settlePageLength(edited, serialized.snapshot, options.length);
    const content = applyWordingChoice(fitted, serialized.snapshot, wording.lines);
    const report = scoreMatch(analysis.data, guard.output.requirementMatches);
    const saved = await db.$transaction(async (tx) => {
      const updated = await tx.tailoredResume.updateMany({
        where: { id: resumeId, userId: user.id, status: "PENDING" },
        data: {
          status: "READY",
          aiOutput: toJson(guard.output),
          content: toJson(content),
          matchReport: toJson(report),
          matchScore: report.score,
          guardReverts: guard.reverts,
          error: null,
        },
      });
      if (updated.count === 0) return false;
      await tx.jobEvent.create({
        data: {
          userId: user.id,
          jobId: job.id,
          type: "RESUME_TAILORED",
        },
      });
      return true;
    });
    if (!saved) return fail("NOT_FOUND");
    console.info(
      JSON.stringify({
        event: "tailor.legacy",
        pipeline: "legacy",
        userId: user.id,
        resumeId,
      }),
    );
    revalidateJob(job.id);
    return ok({ resumeId });
  } catch {
    try {
      await markFailed(user.id, resumeId, "INTERNAL", "legacy");
    } catch {
      return fail("INTERNAL");
    }
    revalidateJob(job.id);
    return fail("AI_FAILED");
  }
}

/** Set helpful or not helpful. The same choice again clears it. */
export async function rateTailoredResume(
  input: unknown,
): Promise<ActionResult<{ rating: 1 | -1 | null }>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = rateResumeSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  const existing = await db.tailoredResume.findFirst({
    where: { id: parsed.data.resumeId, userId: user.id, status: "READY" },
    select: { id: true, jobId: true, rating: true },
  });
  if (!existing) return fail("NOT_FOUND");

  const rating = existing.rating === parsed.data.rating ? null : parsed.data.rating;
  const updated = await db.tailoredResume.updateMany({
    where: { id: existing.id, userId: user.id },
    data: { rating, ratingReason: null },
  });
  if (updated.count === 0) return fail("NOT_FOUND");
  revalidateJob(existing.jobId);
  return ok({ rating });
}

/** Save the PDF template. Modern and Compact require Pro. */
export async function setResumeTemplate(
  input: unknown,
): Promise<ActionResult<{ templateId: "classic" | "modern" | "compact" }>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = setResumeTemplateSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  const feature =
    parsed.data.templateId === "modern"
      ? "template:modern"
      : parsed.data.templateId === "compact"
        ? "template:compact"
        : null;
  if (feature && !can(user, feature)) return fail("PRO_REQUIRED");

  const existing = await db.tailoredResume.findFirst({
    where: {
      id: parsed.data.resumeId,
      jobId: parsed.data.jobId,
      userId: user.id,
      status: "READY",
    },
    select: { submittedAt: true },
  });
  if (!existing) return fail("NOT_FOUND");
  if (versionIsFrozen(existing.submittedAt)) return fail("CONFLICT");

  const updated = await db.tailoredResume.updateMany({
    where: {
      id: parsed.data.resumeId,
      jobId: parsed.data.jobId,
      userId: user.id,
      status: "READY",
      submittedAt: null,
    },
    data: { templateId: parsed.data.templateId },
  });
  if (updated.count === 0) return fail("NOT_FOUND");

  revalidateJob(parsed.data.jobId);
  revalidatePath(`/jobs/${parsed.data.jobId}/resumes/${parsed.data.resumeId}`);
  return ok({ templateId: parsed.data.templateId });
}

/** Point the job at this resume. Does not change status. */
export async function markResumeSubmitted(
  input: unknown,
): Promise<ActionResult<{ submitted: true }>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = markResumeSubmittedSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  const assigned = await assignSubmittedResume(
    user.id,
    parsed.data.jobId,
    parsed.data.resumeId,
  );
  if (!assigned) return fail("NOT_FOUND");

  revalidateJob(parsed.data.jobId);
  revalidatePath(`/jobs/${parsed.data.jobId}/resumes/${parsed.data.resumeId}`);
  return ok({ submitted: true });
}

export type MarkSubmittedAndApplyResult = {
  submitted: true;
  status: JobStatus;
  moved: boolean;
};

/**
 * Yes on the first-export prompt.
 * Sets this resume as submitted, then moves a Saved job to Applied.
 */
export async function markSubmittedAndApply(
  input: unknown,
): Promise<ActionResult<MarkSubmittedAndApplyResult>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = markResumeSubmittedSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  const assigned = await assignSubmittedResume(
    user.id,
    parsed.data.jobId,
    parsed.data.resumeId,
  );
  if (!assigned) return fail("NOT_FOUND");

  let status = assigned.status;
  let moved = false;
  if (assigned.status === "SAVED") {
    try {
      const result = await applyStatusChange(user.id, parsed.data.jobId, "APPLIED");
      if (result) {
        status = result.status;
        moved = result.changed;
      }
    } catch {
      moved = false;
    }
  }

  revalidateJob(parsed.data.jobId);
  revalidatePath(`/jobs/${parsed.data.jobId}/resumes/${parsed.data.resumeId}`);
  return ok({ submitted: true, status, moved });
}

/** Owned READY resume on this job. Status is the job's status when the id is set. */
async function assignSubmittedResume(
  userId: string,
  jobId: string,
  resumeId: string,
): Promise<{ status: JobStatus } | null> {
  const resume = await db.tailoredResume.findFirst({
    where: { id: resumeId, jobId, userId, status: "READY" },
    select: { id: true },
  });
  if (!resume) return null;

  const job = await db.job.findFirst({
    where: { id: jobId, userId },
    select: { status: true },
  });
  if (!job) return null;

  const submittedAt = new Date();
  try {
    const updated = await db.$transaction(async (tx) => {
      const jobUpdated = await tx.job.updateMany({
        where: { id: jobId, userId },
        data: { submittedResumeId: resumeId },
      });
      if (jobUpdated.count === 0) return 0;
      await tx.tailoredResume.updateMany({
        where: { id: resumeId, jobId, userId, submittedAt: null },
        data: { submittedAt },
      });
      return jobUpdated.count;
    });
    if (updated === 0) return null;
  } catch {
    return null;
  }

  return { status: job.status };
}

/** Rename a version. Allowed after it is submitted; the export does not use the name. */
export async function setResumeLabel(
  input: unknown,
): Promise<ActionResult<{ label: string | null }>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = setResumeLabelSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  const label = normalizeVersionLabel(parsed.data.label);
  const updated = await db.tailoredResume.updateMany({
    where: {
      id: parsed.data.resumeId,
      jobId: parsed.data.jobId,
      userId: user.id,
      status: "READY",
    },
    data: { label },
  });
  if (updated.count === 0) return fail("NOT_FOUND");

  revalidateResume(parsed.data.jobId, parsed.data.resumeId);
  return ok({ label });
}

export type CreateResumeRevisionResult = {
  id: string;
  version: number;
};

/**
 * Copy a submitted resume into the next version.
 * No model call and no quota. The new version is editable.
 */
export async function createResumeRevision(
  input: unknown,
): Promise<ActionResult<CreateResumeRevisionResult>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = markResumeSubmittedSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  try {
    const created = await db.$transaction(async (tx) => {
      const source = await tx.tailoredResume.findFirst({
        where: {
          id: parsed.data.resumeId,
          jobId: parsed.data.jobId,
          userId: user.id,
          status: "READY",
        },
        select: {
          submittedAt: true,
          targetProfileId: true,
          options: true,
          librarySnapshot: true,
          aiOutput: true,
          content: true,
          matchReport: true,
          matchScore: true,
          guardReverts: true,
          templateId: true,
        },
      });
      if (!source) return "missing" as const;
      if (!versionIsFrozen(source.submittedAt)) return "open" as const;

      const latest = await tx.tailoredResume.findFirst({
        where: { userId: user.id, jobId: parsed.data.jobId },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      return tx.tailoredResume.create({
        data: {
          userId: user.id,
          jobId: parsed.data.jobId,
          targetProfileId: source.targetProfileId,
          version: nextVersionNumber(latest?.version ?? null),
          status: "READY",
          options: copyJson(source.options) ?? {},
          librarySnapshot: copyJson(source.librarySnapshot),
          aiOutput: copyJson(source.aiOutput),
          content: copyJson(source.content),
          matchReport: copyJson(source.matchReport),
          matchScore: source.matchScore,
          guardReverts: source.guardReverts,
          templateId: source.templateId,
        },
        select: { id: true, version: true },
      });
    });

    if (created === "missing") return fail("NOT_FOUND");
    if (created === "open") return fail("CONFLICT");

    revalidateResume(parsed.data.jobId, created.id);
    return ok({ id: created.id, version: created.version });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return fail("CONFLICT");
    }
    throw error;
  }
}

export type SaveResumeContentResult = {
  content: ResumeContent;
  savedAt: string;
};

/** Autosave the workspace. Facts stay on the snapshot. */
export async function saveResumeContent(
  input: unknown,
): Promise<ActionResult<SaveResumeContentResult>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");

  const parsed = saveResumeContentSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", zodFieldErrors(parsed.error));

  const existing = await db.tailoredResume.findFirst({
    where: {
      id: parsed.data.resumeId,
      jobId: parsed.data.jobId,
      userId: user.id,
      status: "READY",
    },
    select: {
      id: true,
      content: true,
      librarySnapshot: true,
      aiOutput: true,
      submittedAt: true,
    },
  });
  if (!existing) return fail("NOT_FOUND");
  if (versionIsFrozen(existing.submittedAt)) return fail("CONFLICT");

  const stored = ResumeContent.safeParse(existing.content);
  const snapshot = LibrarySnapshot.safeParse(existing.librarySnapshot);
  if (!stored.success || !snapshot.success) return fail("NOT_FOUND");

  const aiParsed = ValidatedTailorOutput.safeParse(existing.aiOutput);
  const edited = applyResumeEdit({
    stored: stored.data,
    incoming: parsed.data.content,
    snapshot: snapshot.data,
    aiOutput: aiParsed.success ? aiParsed.data : null,
  });
  if (!edited.ok) {
    console.info(
      JSON.stringify({
        event: "resume.save.rejected",
        userId: user.id,
        resumeId: existing.id,
        issue: edited.issue,
      }),
    );
    return fail("VALIDATION");
  }

  const updated = await db.tailoredResume.updateMany({
    where: {
      id: existing.id,
      jobId: parsed.data.jobId,
      userId: user.id,
      status: "READY",
      submittedAt: null,
    },
    data: { content: toJson(edited.content) },
  });
  if (updated.count === 0) return fail("NOT_FOUND");

  const saved = await db.tailoredResume.findFirst({
    where: { id: existing.id, userId: user.id },
    select: { updatedAt: true },
  });
  revalidateResume(parsed.data.jobId, existing.id);
  return ok({
    content: edited.content,
    savedAt: saved?.updatedAt.toISOString() ?? new Date().toISOString(),
  });
}

async function saveWriterResume(input: {
  userId: string;
  resumeId: string;
  jobId: string;
  posting: string;
  analysis: Parameters<typeof scoreMatch>[0];
  snapshot: ReturnType<typeof serializeLibrary>["snapshot"];
  length: ResumeLengthChoice;
  savedWording: string;
  sameRole: string;
  lineage: string;
  chosenLines: readonly ChosenLine[];
}): Promise<ActionResult<TailorResumeResult>> {
  const policy = input.length === "auto" ? "auto" : input.length;
  const request = writerRequest({
    snapshot: input.snapshot,
    posting: input.posting,
    policy,
    savedWording: input.savedWording,
    sameRole: input.sameRole,
    lineage: input.lineage,
  });
  const result = await runStructured({
    kind: "TAILOR",
    userId: input.userId,
    system: request.system,
    content: [{ type: "text", text: request.user }],
    schema: writerOutputSchema,
    refId: input.resumeId,
  });
  if (!result.ok) {
    await markFailed(input.userId, input.resumeId, result.code, "writer");
    revalidateJob(input.jobId);
    return fail(modelFailure(result.code));
  }
  const draft = readWriterDraft(result.data);
  if (!draft) {
    await markFailed(input.userId, input.resumeId, "AI_FAILED", "writer");
    revalidateJob(input.jobId);
    return fail("AI_FAILED");
  }
  const prepared = prepareWriterResume(draft, input.snapshot, pageCeiling(input.length), input.posting);
  let content = prepared.content;
  try {
    const [{ measureContent }, { pdfPlainText }] = await Promise.all([
      import("../../../benchmarks/editorial/measure"),
      import("../../../tests/e2e/helpers/pdf-text"),
    ]);
    const measured = await measureContent(
      content,
      input.snapshot,
      policy,
      writerIncludedLines(prepared.draft),
      pdfPlainText,
    );
    content = applyWriterMeasurement(content, {
      agrees: measured.textAgrees,
      missing: measured.missingLines ?? [],
      overflow: measured.overflow,
    });
  } catch {
    content = applyWriterMeasurement(content, { agrees: null, overflow: false });
  }
  const previous = await db.tailoredResume.findFirst({
    where: {
      userId: input.userId,
      jobId: input.jobId,
      status: "READY",
      NOT: { id: input.resumeId },
    },
    orderBy: { version: "desc" },
    select: { content: true, aiOutput: true },
  });
  const previousContent = previous ? ResumeContent.safeParse(previous.content) : null;
  const previousAi = previous ? ValidatedTailorOutput.safeParse(previous.aiOutput) : null;
  const previousReady = previousContent?.success ? previousContent.data : null;
  const edited = preserveUserExclusions(
    preserveUserEdits(
      content,
      previousReady,
      previousAi?.success ? previousAi.data : null,
    ),
    previousReady,
  );
  const chosen = applyWordingChoice(edited, input.snapshot, input.chosenLines);
  const report = scoreMatch(input.analysis, []);
  const review = edited.review ?? [];
  const renderChecks = review.filter(
    (item) => item.reason === "render_mismatch" || item.reason === "render_unchecked",
  ).length;
  const openChecks = review.filter(
    (item) =>
      (WRITER_UNRESOLVED as readonly string[]).includes(item.reason) &&
      item.reason !== "render_mismatch" &&
      item.reason !== "render_unchecked",
  ).length;
  console.info(
    JSON.stringify({
      event: "tailor.writer",
      pipeline: "writer",
      userId: input.userId,
      resumeId: input.resumeId,
      openChecks,
      renderChecks,
    }),
  );
  const saved = await db.$transaction(async (tx) => {
    const updated = await tx.tailoredResume.updateMany({
      where: { id: input.resumeId, userId: input.userId, status: "PENDING" },
      data: {
        status: "READY",
        aiOutput: toJson(writerAiOutput(prepared.draft)),
        content: toJson(chosen),
        matchReport: toJson(report),
        matchScore: report.score,
        guardReverts: 0,
        error: null,
      },
    });
    if (updated.count === 0) return false;
    await tx.jobEvent.create({
      data: {
        userId: input.userId,
        jobId: input.jobId,
        type: "RESUME_TAILORED",
      },
    });
    return true;
  });
  if (!saved) return fail("NOT_FOUND");
  revalidateJob(input.jobId);
  return ok({ resumeId: input.resumeId });
}

function libraryHasMaterial(library: Library): boolean {
  return library.entries.length > 0 || library.skills.length > 0;
}

async function claimVersion(input: {
  userId: string;
  jobId: string;
  now: Date;
  options: TailorOptions;
  snapshot: ReturnType<typeof serializeLibrary>["snapshot"];
}): Promise<{ id: string } | "conflict"> {
  try {
    const claimed = await db.$transaction(async (tx) => {
      const pending = await tx.tailoredResume.findFirst({
        where: {
          userId: input.userId,
          jobId: input.jobId,
          status: "PENDING",
          updatedAt: { gt: new Date(input.now.getTime() - TAILOR_STALE_MS) },
        },
        select: { id: true },
      });
      if (pending) return null;

      const latest = await tx.tailoredResume.findFirst({
        where: { userId: input.userId, jobId: input.jobId },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      return tx.tailoredResume.create({
        data: {
          userId: input.userId,
          jobId: input.jobId,
          version: (latest?.version ?? 0) + 1,
          status: "PENDING",
          options: toJson(input.options),
          librarySnapshot: toJson(input.snapshot),
          templateId: "classic",
        },
        select: { id: true },
      });
    });
    return claimed ?? "conflict";
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return "conflict";
    }
    throw error;
  }
}

async function markFailed(
  userId: string,
  resumeId: string,
  error: string,
  pipeline: "writer" | "legacy",
): Promise<void> {
  console.info(
    JSON.stringify({
      event: "tailor.failed",
      pipeline,
      userId,
      resumeId,
      code: error,
    }),
  );
  await db.tailoredResume.updateMany({
    where: { id: resumeId, userId, status: "PENDING" },
    data: { status: "FAILED", error },
  });
}

function logGuard(
  userId: string,
  resumeId: string,
  reverts: number,
  issues: { code: string; ref: string }[],
): void {
  if (issues.length === 0) return;
  console.info(
    JSON.stringify({
      event: "tailor.guard",
      userId,
      resumeId,
      reverts,
      issues: issues.map((issue) => ({ code: issue.code, ref: issue.ref })),
    }),
  );
}

function revalidateJob(jobId: string): void {
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/jobs");
}

function revalidateResume(jobId: string, resumeId: string): void {
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath(`/jobs/${jobId}/resumes/${resumeId}`);
}

function toJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function copyJson(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === null || value === undefined) return undefined;
  return toJson(value);
}
