/**
 * Planning figures only. Building this plan does not call a model.
 * Expected cost uses typical output sizes. The planning worst case adds the
 * follow-up calls at those sizes. The hard cap is the sum of per-call ceilings
 * at the model's maximum output. The runner reserves each next ceiling, so
 * that cap can finish. A flat $0.40 reserve cannot.
 */

import { createHash } from "node:crypto";

import { equalEvidenceInput, loadCase } from "../lib/load";
import { adaptFixtureResume } from "../lib/snapshot";
import { missingSpans } from "../write-verify/import-fidelity";
import type { LibrarySnapshot } from "@/features/library/schemas";
import { resumePlainText } from "@/features/tailor/plainText";

import { DIAGNOSTIC_CASES, HELD_OUT_CASES, PREVIEW_CASES, SAVED_V2_PREVIEW } from "./cases";
import { draftToContent } from "./content";
import { directBaselineInstructions, directBaselineUser } from "./direct";
import { layoutSystem, reviewerSystem, reviewerUser, reviseSystem, reviseUser, writerSystem, writerUser } from "./prompts";
import { checkStructure } from "./structure";
import {
  allowCall,
  ceilingUsd,
  continuationCallEstimates,
  directCallEstimate,
  editorialCallEstimates,
  expectedCalls,
  planningUsd,
  productionCallEstimates,
  sumUsd,
  type CallEstimate,
} from "./spend";
import { EDITORIAL_MODEL, PIPELINE_VERSION } from "./versions";
import type { WriterDraft } from "./types";

export type CostBand = {
  caseIds: readonly string[];
  expectedUsd: number;
  planningWorstUsd: number;
  hardCapUsd: number;
  calls: number;
  flatReserveCompletes: boolean;
  ceilingReserveCompletes: boolean;
};

export type EditorialPlan = {
  version: string;
  model: typeof EDITORIAL_MODEL;
  pagePolicy: "auto";
  diagnosticCases: readonly string[];
  heldOutCases: readonly string[];
  previewCases: readonly string[];
  perCase: {
    id: string;
    inputTokens: number;
    reviewerTokens: number;
    importGaps: number;
    armCOnePassUsd: number;
    armCWorstUsd: number;
  }[];
  arms: { A: string; B: string; C: string; D: string };
  diagnosticWorstUsd: number;
  armCWorstUsd: number;
  armCOnePassUsd: number;
  heldOutWorstUsd: number;
  callsPerCaseWorst: number;
  preview: CostBand;
  diagnostic: CostBand;
  heldOut: CostBand;
  decision: string;
  note: string;
};

export function buildEditorialPlan(): EditorialPlan {
  const perCase = DIAGNOSTIC_CASES.map((id) => caseRow(id));
  const armCOnePassUsd = perCase.reduce((sum, row) => sum + row.armCOnePassUsd, 0);
  const armCWorstUsd = perCase.reduce((sum, row) => sum + row.armCWorstUsd, 0);
  const preview = band([...PREVIEW_CASES]);
  const diagnostic = band([...DIAGNOSTIC_CASES]);
  const heldOut = band([...HELD_OUT_CASES]);
  return {
    version: PIPELINE_VERSION,
    model: EDITORIAL_MODEL,
    pagePolicy: "auto",
    diagnosticCases: DIAGNOSTIC_CASES,
    heldOutCases: HELD_OUT_CASES,
    previewCases: PREVIEW_CASES,
    perCase,
    arms: {
      A: "Production analyze, tailor, repair, editorial, and revise, then compose and page fit. No user row and no quota.",
      B: "The writer draft saved by arm C before review. No second writer call.",
      C: "Writer, reviewer, and bounded revision in this pipeline.",
      D: "The direct baseline instructions, with the normalized library in place of the original resume.",
    },
    diagnosticWorstUsd: diagnostic.planningWorstUsd,
    armCWorstUsd,
    armCOnePassUsd,
    heldOutWorstUsd: heldOut.planningWorstUsd,
    callsPerCaseWorst: 6 + 5 + 1,
    preview,
    diagnostic,
    heldOut,
    decision:
      "Accept the experiment only when a blind read shows no critical factual regression, no systematic loss of essential qualifications, and more editorial wins than losses against production. A mixed result is inconclusive. This plan is not that result.",
    note: "No model request is sent by the plan. Import gaps are counted and left unfixed for every arm. All four arms see the normalized library. Historical paid runs are not a fresh comparison. The posting is not candidate evidence.",
  };
}

export function planText(plan: EditorialPlan): string {
  const preview = plan.preview;
  return [
    `${plan.version} on ${plan.model.model}. Page policy: ${plan.pagePolicy}.`,
    plan.note,
    `Preview cases ${preview.caseIds.join(", ")}.`,
    `Expected about $${preview.expectedUsd.toFixed(2)} if the first drafts fit. Planning worst case about $${preview.planningWorstUsd.toFixed(2)}. Hard cap $${preview.hardCapUsd.toFixed(2)}.`,
    `The hard cap is the sum of per-call ceilings at maximum output. The runner reserves the next call's ceiling, and that cap can finish: ${preview.ceilingReserveCompletes ? "yes" : "no"}.`,
    `A flat $0.40 reserve against the same cap would finish: ${preview.flatReserveCompletes ? "yes" : "no"}.`,
    `Failed responses with a token cost count as billable. A second verification call counts as a retry. This comparison disables SDK retries. A failure with no usage is charged at the reserved ceiling and marked unknown.`,
    `Diagnostic ten planning worst case about $${plan.diagnostic.planningWorstUsd.toFixed(2)}. The held-out ten are a separate command. Their hard cap is $${plan.heldOut.hardCapUsd.toFixed(4)}.`,
    plan.decision,
  ].join("\n");
}

export function promptHash(): string {
  return createHash("sha256").update(writerSystem()).update(directBaselineInstructions()).digest("hex");
}

export function continuationEstimate(): CostBand & { source: string } {
  const estimates = [...PREVIEW_CASES].flatMap((id) => {
    const row = loaded(id);
    return continuationCallEstimates({
      reviewer: row.reviewerTokens,
      revise: row.reviseTokens,
      layout: row.layoutTokens,
      verify: row.reviewerTokens,
    });
  });
  const ceilings = estimates.map((estimate) => ceilingUsd(estimate));
  const hardCapUsd = sumUsd(ceilings);
  let verifies = 0;
  const expected = estimates.filter((estimate) => {
    if (estimate.label === "layout") return false;
    if (estimate.label !== "verify") return true;
    verifies += 1;
    return verifies % 2 === 1;
  });
  return {
    source: SAVED_V2_PREVIEW,
    caseIds: [...PREVIEW_CASES],
    expectedUsd: sumUsd(expected.map((estimate) => planningUsd(estimate))),
    planningWorstUsd: sumUsd(estimates.map((estimate) => planningUsd(estimate))),
    hardCapUsd,
    calls: estimates.length,
    flatReserveCompletes: reserveCompletes(ceilings, hardCapUsd, 0.4),
    ceilingReserveCompletes: reserveCompletes(ceilings, hardCapUsd, null),
  };
}

function band(ids: readonly string[]): CostBand {
  const estimates = ids.flatMap((id) => estimatesFor(id));
  const ceilings = estimates.map((estimate) => ceilingUsd(estimate));
  const hardCapUsd = sumUsd(ceilings);
  return {
    caseIds: ids,
    expectedUsd: sumUsd(expectedCalls(estimates).map((estimate) => planningUsd(estimate))),
    planningWorstUsd: sumUsd(estimates.map((estimate) => planningUsd(estimate))),
    hardCapUsd,
    calls: estimates.length,
    flatReserveCompletes: reserveCompletes(ceilings, hardCapUsd, 0.4),
    ceilingReserveCompletes: reserveCompletes(ceilings, hardCapUsd, null),
  };
}

function estimatesFor(id: string): CallEstimate[] {
  const row = loaded(id);
  const editorial = editorialCallEstimates({
    writer: row.writerTokens,
    reviewer: row.reviewerTokens,
    revise: row.reviseTokens,
    layout: row.layoutTokens,
    verify: row.reviewerTokens,
  });
  const production = productionCallEstimates(row.writerTokens, row.postingTokens);
  return [...production, ...editorial, directCallEstimate(row.directTokens)];
}

function caseRow(id: string): EditorialPlan["perCase"][number] {
  const row = loaded(id);
  const editorial = editorialCallEstimates({
    writer: row.writerTokens,
    reviewer: row.reviewerTokens,
    revise: row.reviseTokens,
    layout: row.layoutTokens,
    verify: row.reviewerTokens,
  });
  const onePass = expectedCalls(editorial);
  return {
    id,
    inputTokens: row.writerTokens,
    reviewerTokens: row.reviewerTokens,
    importGaps: row.importGaps,
    armCOnePassUsd: sumUsd(onePass.map((estimate) => planningUsd(estimate))),
    armCWorstUsd: sumUsd(editorial.map((estimate) => planningUsd(estimate))),
  };
}

function loaded(id: string): {
  writerTokens: number;
  reviewerTokens: number;
  reviseTokens: number;
  layoutTokens: number;
  postingTokens: number;
  directTokens: number;
  importGaps: number;
} {
  const testCase = loadCase(id);
  if (!testCase) throw new Error(`Unknown case ${id}.`);
  const evidence = equalEvidenceInput(testCase);
  const adapted = adaptFixtureResume(evidence.resume);
  const writer = writerUser(adapted.snapshot, evidence.job, "auto");
  const direct = directBaselineUser(adapted.snapshot, evidence.job);
  const selected = fullSelection(adapted.snapshot);
  const rendered = resumePlainText(draftToContent(checkStructure(selected, adapted.snapshot).draft, adapted.snapshot, 2), adapted.snapshot);
  const reviewer = reviewerUser({
    snapshot: adapted.snapshot,
    posting: evidence.job,
    draft: selected,
    rendered,
    page: null,
  });
  const revise = reviseUser({
    snapshot: adapted.snapshot,
    posting: evidence.job,
    draft: selected,
    rendered,
    findings: [],
    page: null,
  });
  return {
    writerTokens: Math.ceil((writerSystem().length + writer.length) / 4),
    reviewerTokens: Math.ceil((reviewerSystem().length + reviewer.length) / 4),
    reviseTokens: Math.ceil((reviseSystem().length + revise.length) / 4),
    layoutTokens: Math.ceil((layoutSystem().length + revise.length) / 4),
    postingTokens: Math.ceil(evidence.job.length / 4),
    directTokens: Math.ceil((directBaselineInstructions().length + direct.length) / 4),
    importGaps: missingSpans(evidence.resume, adapted.snapshot).length,
  };
}

/** Every library record, so the reviewer ceiling includes a full assembled resume. */
function fullSelection(snapshot: LibrarySnapshot): WriterDraft {
  return {
    headline: snapshot.profile.headline ?? "",
    summary: snapshot.profile.summary ?? "",
    skillRefs: snapshot.skills.map((skill) => skill.ref),
    sections: snapshot.entries.map((entry) => ({
      ref: entry.ref,
      included: true,
      lines: entry.bullets.map((bullet, index) => ({
        id: `${entry.ref}-${index + 1}`,
        text: bullet.text,
        sourceRefs: [bullet.ref],
      })),
    })),
  };
}

function reserveCompletes(ceilings: readonly number[], cap: number, flat: number | null): boolean {
  let spent = 0;
  for (const ceiling of ceilings) {
    const reserve = flat ?? ceiling;
    if (!allowCall(spent, reserve, cap)) return false;
    spent += ceiling;
  }
  return true;
}
