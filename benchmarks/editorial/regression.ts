/**
 * Production tailor against the integrated writer-only path.
 * One shared job analysis. No reviewer. No saved draft. No user row.
 * This file does not call a model.
 */

import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";

import { recoverRequirements } from "@/features/jobs/requirement-text";
import type { JobAnalysis } from "@/features/jobs/schemas";
import type { LibrarySnapshot } from "@/features/library/schemas";
import { lineageText } from "@/features/tailor/canonical";
import { resumePlainText } from "@/features/tailor/plainText";
import { pageCeiling, type ResumeContent } from "@/features/tailor/schemas";
import { sameRoleText } from "@/features/tailor/stints";
import {
  prepareWriterResume,
  readWriterDraft,
  withRenderStatus,
  writerIncludedLines,
  writerRequest,
} from "@/features/tailor/writer-draft";
import {
  SYSTEM as ANALYZE_SYSTEM,
  buildContent as buildAnalyzeContent,
} from "@/lib/ai/prompts/analyze";

import { DIAGNOSTIC_CASES, HELD_OUT_CASES } from "./cases";
import { analysisFromModel, runProductionArm, type ProductionCall } from "./production";
import type { StageResponse } from "./types";

export const SYNTHETIC_CASES = ["S001-J016", "S002-J017"] as const;

const EARLIER = new Set<string>(HELD_OUT_CASES);

function candidateNumber(id: string): number {
  return Number(id.slice(1, 4));
}

/** One existing pairing per sourced candidate. Order is candidate number, not a previous winner. */
export const REGRESSION_CASES = [...DIAGNOSTIC_CASES, ...HELD_OUT_CASES].sort(
  (left, right) => candidateNumber(left) - candidateNumber(right) || left.localeCompare(right),
);

export type RegressionSource = "diagnostic" | "earlier-editorial";

export function regressionSource(id: string): RegressionSource {
  return EARLIER.has(id) ? "earlier-editorial" : "diagnostic";
}

export const REGRESSION_DIFFERENCES = [
  "No user row, quota, AiCall, or job event is written.",
  "Both arms receive one normalized snapshot. The resume is not imported again for either arm.",
  "The snapshot date is the fixture date used for tenure. There is no previous resume, so neither arm receives edits, exclusions, or saved wording.",
  "Job analysis is produced once and passed to the production tailor. The writer prompt uses the posting, the library, and the same-role and lineage notes, which is how the signed-in writer path is built. Analysis is not added to that prompt.",
  "Production uses the fixture job title and company, as a saved job does, and then its repair, editorial, composition, and page-fitting stages.",
  "The writer path is prepareWriterResume, credential handling, source mapping, and the render check. It does not drop lines to fit the page. Production page fitting can.",
  "The writer-only flag is not read. Each arm is called directly. SDK retries are turned off on the benchmark client only.",
] as const;

export type RegressionCall = Omit<ProductionCall, "schemaName"> & {
  arm: "shared" | "production" | "writer";
  schemaName: ProductionCall["schemaName"] | "writer";
};

export type MeasuredRender = {
  textAgrees: boolean | null;
  missingLines: string[];
};

export type RegressionCaseResult = {
  analysisOk: boolean;
  productionStatus: "complete" | "incomplete" | "failed" | "not-run";
  productionReason: string;
  writerStatus: "complete" | "incomplete" | "failed" | "not-run";
  writerReason: string;
  productionText: string;
  writerText: string;
  productionContent: ResumeContent | null;
  writerContent: ResumeContent | null;
  writerRender: MeasuredRender | null;
  calls: {
    arm: RegressionCall["arm"];
    label: string;
    ok: boolean;
    costUsd: number;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    billing: "known" | "unknown" | "not-sent";
  }[];
};

export function analyzeRequest(posting: string): { system: string; user: string } {
  return {
    system: ANALYZE_SYSTEM,
    user: buildAnalyzeContent(posting)
      .flatMap((block) => ("text" in block && typeof block.text === "string" ? [block.text] : []))
      .join("\n"),
  };
}

export function writerArmRequest(
  snapshot: LibrarySnapshot,
  posting: string,
): { system: string; user: string } {
  return writerRequest({
    snapshot,
    posting,
    policy: "auto",
    savedWording: "none",
    sameRole: sameRoleText(snapshot.entries, snapshot.takenAt),
    lineage: lineageText(snapshot.entries, snapshot.takenAt),
  });
}

export async function runRegressionCase(input: {
  snapshot: LibrarySnapshot;
  posting: string;
  title: string;
  company: string;
  call: (request: RegressionCall) => Promise<StageResponse>;
  measure?: (
    content: ResumeContent,
    snapshot: LibrarySnapshot,
    lines: readonly string[],
  ) => Promise<MeasuredRender>;
  fit?: (
    content: ResumeContent,
    snapshot: LibrarySnapshot,
    length: "auto" | 1 | 2,
  ) => Promise<ResumeContent>;
}): Promise<RegressionCaseResult> {
  const calls: RegressionCaseResult["calls"] = [];
  const remember = (request: RegressionCall, response: StageResponse) => {
    calls.push({
      arm: request.arm,
      label: request.label,
      ok: response.ok,
      costUsd: response.costUsd,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
      durationMs: response.durationMs ?? 0,
      billing: response.billing ?? "known",
    });
  };

  const analysisRequest = analyzeRequest(input.posting);
  const analyzed = await input.call({
    arm: "shared",
    label: "analyze",
    task: "ANALYZE",
    system: analysisRequest.system,
    user: analysisRequest.user,
    schemaName: "analyze",
  });
  remember(
    { arm: "shared", label: "analyze", task: "ANALYZE", system: "", user: "", schemaName: "analyze" },
    analyzed,
  );
  const parsed = analyzed.ok ? analysisFromModel(analyzed.data, input.posting) : null;
  const analysis: JobAnalysis | null = parsed
    ? { ...parsed, requirements: recoverRequirements(parsed.requirements, input.posting) }
    : null;
  if (!analysis) {
    return {
      analysisOk: false,
      productionStatus: "not-run",
      productionReason: "Shared analysis did not return a job reading.",
      writerStatus: "not-run",
      writerReason: "Shared analysis did not return a job reading.",
      productionText: "",
      writerText: "",
      productionContent: null,
      writerContent: null,
      writerRender: null,
      calls,
    };
  }

  const production = await runProductionArm({
    snapshot: input.snapshot,
    posting: input.posting,
    title: input.title,
    company: input.company,
    length: "auto",
    analysis,
    titleSource: "job",
    ...(input.fit ? { fit: input.fit } : {}),
    call: async (request) => {
      const response = await input.call({ ...request, arm: "production" });
      remember({ ...request, arm: "production" }, response);
      return response;
    },
  });

  const writer = await runWriterArm(input, calls);
  return {
    analysisOk: true,
    productionStatus: production.status,
    productionReason: production.reason,
    writerStatus: writer.status,
    writerReason: writer.reason,
    productionText: production.text,
    writerText: writer.text,
    productionContent: production.content,
    writerContent: writer.content,
    writerRender: writer.render,
    calls,
  };
}

async function runWriterArm(
  input: {
    snapshot: LibrarySnapshot;
    posting: string;
    call: (request: RegressionCall) => Promise<StageResponse>;
    measure?: (
      content: ResumeContent,
      snapshot: LibrarySnapshot,
      lines: readonly string[],
    ) => Promise<MeasuredRender>;
  },
  calls: RegressionCaseResult["calls"],
): Promise<{
  status: RegressionCaseResult["writerStatus"];
  reason: string;
  text: string;
  content: ResumeContent | null;
  render: MeasuredRender | null;
}> {
  const request = writerArmRequest(input.snapshot, input.posting);
  const response = await input.call({
    arm: "writer",
    label: "writer",
    task: "TAILOR",
    system: request.system,
    user: request.user,
    schemaName: "writer",
  });
  calls.push({
    arm: "writer",
    label: "writer",
    ok: response.ok,
    costUsd: response.costUsd,
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens,
    durationMs: response.durationMs ?? 0,
    billing: response.billing ?? "known",
  });
  if (!response.ok && response.costUsd === 0 && response.inputTokens === 0 && response.outputTokens === 0) {
    return { status: "incomplete", reason: "The writer call did not run.", text: "", content: null, render: null };
  }
  const draft = response.ok ? readWriterDraft(response.data) : null;
  if (!draft) {
    return { status: "failed", reason: "The writer call did not return a draft.", text: "", content: null, render: null };
  }
  const prepared = prepareWriterResume(draft, input.snapshot, pageCeiling("auto"));
  let content = prepared.content;
  let render: MeasuredRender | null = null;
  if (input.measure) {
    try {
      render = await input.measure(content, input.snapshot, writerIncludedLines(prepared.draft));
      content = withRenderStatus(content, render.textAgrees, render.missingLines);
    } catch {
      content = withRenderStatus(content, null);
      render = { textAgrees: null, missingLines: [] };
    }
  }
  return {
    status: "complete",
    reason: "Writer draft checked. No previous resume was applied.",
    text: resumePlainText(content, input.snapshot),
    content,
    render,
  };
}

export type DocumentOrder = ["production", "writer"] | ["writer", "production"];

/** Half the cases put production first. The assignment comes from the run id, not from a score. */
export function balancedOrders(runId: string, caseIds: readonly string[]): Map<string, DocumentOrder> {
  const ranked = [...caseIds].sort((left, right) => {
    const leftKey = createHash("sha256").update(`${runId}:${left}`).digest("hex");
    const rightKey = createHash("sha256").update(`${runId}:${right}`).digest("hex");
    return leftKey < rightKey ? -1 : leftKey > rightKey ? 1 : 0;
  });
  const orders = new Map<string, DocumentOrder>();
  ranked.forEach((id, index) => {
    orders.set(id, index < ranked.length / 2 ? ["production", "writer"] : ["writer", "production"]);
  });
  return orders;
}

export function regressionPacket(input: {
  caseId: string;
  posting: string;
  evidence: string;
  order: DocumentOrder;
  production: string;
  writer: string;
}): { reader: string; key: { caseId: string; documents: Record<string, "production" | "writer"> } } {
  const texts = { production: input.production, writer: input.writer };
  const documents = input.order.map((arm, index) => ({
    label: `Document ${index + 1}`,
    arm,
    text: texts[arm],
  }));
  const keyDocuments: Record<string, "production" | "writer"> = {};
  for (const document of documents) keyDocuments[document.label] = document.arm;
  const body = documents.map((document) => `## ${document.label}\n\n${document.text}`).join("\n\n");
  return {
    reader: `# ${input.caseId}\n\n## Candidate evidence\n\n${input.evidence}\n\n## Posting\n\n${input.posting}\n\n${body}\n`,
    key: { caseId: input.caseId, documents: keyDocuments },
  };
}

export function regressionDirectoryName(now = new Date()): string {
  return `writer-regression-${now.toISOString().replace(/[:.]/g, "-")}`;
}

export function assertNewResultDirectory(directory: string): void {
  const base = path.basename(directory);
  if (!base.startsWith("writer-regression-")) {
    throw new Error("Refusing to write outside a new writer-regression folder.");
  }
  if (existsSync(directory)) {
    throw new Error("Refusing to overwrite an existing result folder.");
  }
}
