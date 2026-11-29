/**
 * Production tailoring stages for the comparison.
 * The prompts, guard, composer, and page fitter are the app's.
 * This file does not open the database and does not record a user.
 */

import { randomUUID } from "node:crypto";

import { postProcessAnalyze } from "@/features/jobs/analyze";
import { JobAnalysis, type JobAnalysis as JobAnalysisData } from "@/features/jobs/schemas";
import type { LibrarySnapshot } from "@/features/library/schemas";
import { libraryPromptText } from "@/features/library/serialize";
import { assembleResumeContent } from "@/features/tailor/assemble";
import { composeResume } from "@/features/tailor/compose";
import { settlePageLength } from "@/features/tailor/page-fit";
import { resumePlainText } from "@/features/tailor/plainText";
import {
  applyAcceptedRepairs,
  countRevertedBullets,
  mergeRepair,
  repairTargets,
} from "@/features/tailor/repair";
import {
  acceptEditorial,
  acceptRevision,
  editorialLibrary,
  mergeRevision,
  notesForAccepted,
  notesForEditorial,
  revisionRoute,
} from "@/features/tailor/revise";
import type { ResumeContent, ResumeLengthChoice } from "@/features/tailor/schemas";
import { lineageText } from "@/features/tailor/canonical";
import { sameRoleText } from "@/features/tailor/stints";
import { validateTailorOutput } from "@/features/tailor/validate";
import { preferSavedWording } from "@/features/tailor/variants";
import {
  buildContent as buildAnalyzeContent,
  OutputSchema as AnalyzeSchema,
  SYSTEM as ANALYZE_SYSTEM,
  type AnalyzeOutput,
} from "@/lib/ai/prompts/analyze";
import {
  buildRepairContent,
  RepairSchema,
  REPAIR_SYSTEM,
} from "@/lib/ai/prompts/tailor-repair";
import {
  buildEditorialContent,
  buildReviseContent,
  EDITORIAL_SYSTEM,
  EditorialSchema,
  ReviseSchema,
  REVISE_SYSTEM,
} from "@/lib/ai/prompts/tailor-revise";
import {
  buildContent as buildTailorContent,
  normalizeTailorOutput,
  OutputSchema as TailorSchema,
  SYSTEM as TAILOR_SYSTEM,
} from "@/lib/ai/prompts/tailor";

import type { StageResponse } from "./types";

export type ProductionCall = {
  label: string;
  task: "ANALYZE" | "TAILOR";
  system: string;
  user: string;
  schemaName: "analyze" | "tailor" | "repair" | "editorial" | "revise";
};

export type ProductionResult = {
  status: "complete" | "incomplete" | "failed";
  reason: string;
  text: string;
  content: ResumeContent | null;
  calls: { label: string; ok: boolean; costUsd: number; inputTokens: number; outputTokens: number }[];
};

export async function runProductionArm(input: {
  snapshot: LibrarySnapshot;
  posting: string;
  title: string;
  company: string;
  length: ResumeLengthChoice;
  call: (request: ProductionCall) => Promise<StageResponse>;
  fit?: (content: ResumeContent, snapshot: LibrarySnapshot, length: ResumeLengthChoice) => Promise<ResumeContent>;
  /**
   * A reading already produced for this case. When set, this arm does not
   * analyze the posting again.
   */
  analysis?: JobAnalysisData;
  /**
   * "job" uses the stored title and company, as the signed-in tailor does.
   * The default keeps the earlier comparison, which preferred the analysis.
   */
  titleSource?: "analysis" | "job";
}): Promise<ProductionResult> {
  const calls: ProductionResult["calls"] = [];
  const libraryText = libraryPromptText(input.snapshot);
  let analysis = input.analysis ?? null;
  if (!analysis) {
    const analyzed = await input.call({
      label: "analyze",
      task: "ANALYZE",
      system: ANALYZE_SYSTEM,
      user: contentText(buildAnalyzeContent(input.posting)),
      schemaName: "analyze",
    });
    calls.push(recorded("analyze", analyzed));
    if (notSent(analyzed)) return incomplete(calls, "Analysis did not run.");
    analysis = analysisFromModel(analyzed.data, input.posting);
    if (!analyzed.ok || !analysis) return failed(calls, "Analysis did not return a job reading.");
  }
  if (!analysis) return failed(calls, "Analysis did not return a job reading.");
  const title = input.titleSource === "job" ? input.title : analysis.title || input.title;
  const company = input.titleSource === "job" ? input.company : analysis.company || input.company;

  const tailored = await input.call({
    label: "tailor",
    task: "TAILOR",
    system: TAILOR_SYSTEM,
    user: contentText(
      buildTailorContent({
        libraryText,
        title,
        company,
        seniority: analysis.seniority,
        requirements: analysis.requirements,
        keywords: analysis.keywords,
        posting: input.posting,
        length: input.length,
        emphasis: null,
        variantsText: "none",
        sameRole: sameRoleText(input.snapshot.entries, input.snapshot.takenAt),
        lineage: lineageText(input.snapshot.entries, input.snapshot.takenAt),
      }),
    ),
    schemaName: "tailor",
  });
  calls.push(recorded("tailor", tailored));
  if (notSent(tailored)) return incomplete(calls, "The tailor call did not run.");
  const tailorData = tailored.ok ? readTailor(tailored.data) : null;
  if (!tailorData) return failed(calls, "The tailor call did not return a resume.");

  const prepared = preferSavedWording(tailorData, [], input.snapshot);
  let guard = validateTailorOutput(prepared.output, input.snapshot, analysis);
  let notes = prepared.why;
  const repairs = repairTargets(prepared.output, guard, input.snapshot);
  if (repairs.length > 0) {
    const repair = await input.call({
      label: "repair",
      task: "TAILOR",
      system: REPAIR_SYSTEM,
      user: contentText(
        buildRepairContent({
          title,
          company,
          requirements: analysis.requirements,
          targets: repairs,
        }),
      ),
      schemaName: "repair",
    });
    calls.push(recorded("repair", repair));
    if (notSent(repair)) return incomplete(calls, "The repair call did not run.");
    const parsed = repair.ok ? RepairSchema.safeParse(repair.data) : null;
    if (parsed?.success) {
      const merged = mergeRepair(prepared.output, parsed.data.bullets, repairs);
      const second = validateTailorOutput(merged, input.snapshot, analysis);
      const chosen = applyAcceptedRepairs(guard.output, second.output, repairs);
      if (chosen.accepted.length > 0) {
        guard = {
          output: chosen.output,
          reverts: Math.max(0, guard.reverts - countRevertedBullets(guard.output)) + countRevertedBullets(chosen.output),
          issues: guard.issues,
        };
      }
    }
  }

  const route = revisionRoute({ output: guard.output, snapshot: input.snapshot, analysis });
  let editorialApplied = false;
  if (route.kind === "editorial" && guard.output.plan) {
    const revised = await input.call({
      label: "editorial",
      task: "TAILOR",
      system: EDITORIAL_SYSTEM,
      user: contentText(
        buildEditorialContent({
          title,
          company,
          length: input.length,
          strategy: guard.output.plan,
          doubts: route.doubts,
          draft: guard.output.entries.map((entry) => ({
            ref: entry.ref,
            bullets: entry.bullets.map((bullet) => ({ sourceRefs: bullet.sourceRefs, text: bullet.text })),
          })),
          library: editorialLibrary({ output: guard.output, snapshot: input.snapshot, targets: route.targets }),
          sameRole: sameRoleText(input.snapshot.entries, input.snapshot.takenAt),
        }),
      ),
      schemaName: "editorial",
    });
    calls.push(recorded("editorial", revised));
    if (notSent(revised)) return incomplete(calls, "The editorial call did not run.");
    const parsed = revised.ok ? EditorialSchema.safeParse(revised.data) : null;
    if (parsed?.success && parsed.data.changed) {
      const second = validateTailorOutput(
        {
          ...guard.output,
          summary: parsed.data.summary,
          entries: parsed.data.entries.map((entry) => ({
            ref: entry.ref,
            bullets: entry.bullets.map((bullet) => ({ sourceRefs: bullet.sourceRefs, text: bullet.text })),
          })),
          requirementMatches: guard.output.requirementMatches.map((match) => ({
            requirementId: match.requirementId,
            verdict: match.verdict === "unassessed" ? "missing" : match.verdict,
            evidenceRefs: [...match.evidenceRefs],
            note: match.note,
          })),
        },
        input.snapshot,
        analysis,
      );
      const chosen = acceptEditorial(guard.output, second.output);
      if (chosen.accepted && second.reverts <= guard.reverts) {
        editorialApplied = true;
        guard = { output: chosen.output, reverts: second.reverts, issues: second.issues };
        notes = notesForEditorial(notes, parsed.data.entries);
      }
    }
  }
  if (!editorialApplied && route.kind !== "none" && route.targets.length > 0) {
    const revised = await input.call({
      label: "revise",
      task: "TAILOR",
      system: REVISE_SYSTEM,
      user: contentText(
        buildReviseContent({
          title,
          company,
          targets: route.targets,
        }),
      ),
      schemaName: "revise",
    });
    calls.push(recorded("revise", revised));
    if (notSent(revised)) return incomplete(calls, "The revision call did not run.");
    if (revised.ok) {
      const parsed = ReviseSchema.safeParse(revised.data);
      if (parsed.success) {
        const merged = mergeRevision(guard.output, parsed.data.entries, route.targets);
        const second = validateTailorOutput(merged.output, input.snapshot, analysis);
        const chosen = acceptRevision(
          guard.output,
          second.output,
          route.targets.map((target) => target.entryRef),
        );
        if (chosen.accepted.length > 0) {
          guard = {
            output: chosen.output,
            reverts: Math.max(0, guard.reverts - countRevertedBullets(guard.output)) + countRevertedBullets(chosen.output),
            issues: guard.issues,
          };
          notes = notesForAccepted(notes, merged.notes, chosen.accepted, chosen.output);
        }
      }
    }
  }

  const composition = composeResume({
    output: guard.output,
    snapshot: input.snapshot,
    analysis,
    length: input.length,
  });
  const assembled = assembleResumeContent(composition.output, input.snapshot, randomUUID, notes, composition);
  const fitted = input.fit
    ? await input.fit(assembled, input.snapshot, input.length)
    : await settlePageLength(assembled, input.snapshot, input.length);
  return {
    status: "complete",
    reason: "Production stages finished. No user row was written.",
    text: resumePlainText(fitted, input.snapshot),
    content: fitted,
    calls,
  };
}

function contentText(blocks: readonly object[]): string {
  return blocks
    .flatMap((block) => ("text" in block && typeof block.text === "string" ? [block.text] : []))
    .join("\n");
}

function recorded(label: string, response: StageResponse): ProductionResult["calls"][number] {
  return {
    label,
    ok: response.ok,
    costUsd: response.costUsd,
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens,
  };
}

function notSent(response: StageResponse): boolean {
  return !response.ok && response.costUsd === 0 && response.inputTokens === 0 && response.outputTokens === 0;
}

export function analysisFromModel(data: unknown, posting: string): JobAnalysisData | null {
  if (!data || typeof data !== "object") return null;
  try {
    return postProcessAnalyze(data as AnalyzeOutput, posting);
  } catch {
    const parsed = JobAnalysis.safeParse(data);
    return parsed.success ? parsed.data : null;
  }
}

function readTailor(data: unknown) {
  const normalized = normalizeTailorOutput(data);
  const parsed = TailorSchema.safeParse(normalized);
  return parsed.success ? parsed.data : null;
}

function incomplete(calls: ProductionResult["calls"], reason: string): ProductionResult {
  return { status: "incomplete", reason, text: "", content: null, calls };
}

function failed(calls: ProductionResult["calls"], reason: string): ProductionResult {
  return { status: "failed", reason, text: "", content: null, calls };
}

export { AnalyzeSchema, TailorSchema, RepairSchema, EditorialSchema, ReviseSchema };
