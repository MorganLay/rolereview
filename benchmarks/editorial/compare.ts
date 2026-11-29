/**
 * One case, four arms, one library, one posting, one page policy.
 * Arm B is the writer draft saved by arm C.
 */

import type { LibrarySnapshot } from "@/features/library/schemas";
import { resumePlainText } from "@/features/tailor/plainText";

import { baselineDocument } from "../lib/plain-resume";

import { directBaselineInstructions, directBaselineUser } from "./direct";
import { libraryForWriter } from "./prompts";
import { renderPolicyPdf } from "./measure";
import { contentFor, includedLineText, runEditorialPipeline } from "./pipeline";
import { buildComparisonPacket, packetForReader, type ComparisonKey, type ComparisonPacket } from "./packets";
import { runProductionArm } from "./production";
import type { EditorialResult, PageMeasure, PagePolicy, StageResponse, WriterDraft } from "./types";

export type ComparisonCall = {
  arm: "A" | "C" | "D";
  label: string;
  task: "ANALYZE" | "TAILOR";
  system: string;
  user: string;
  kind: "analyze" | "draft" | "review" | "tailor" | "repair" | "editorial" | "revise" | "direct";
};

export type ComparisonCase = {
  editorial: EditorialResult;
  productionStatus: string;
  productionReason: string;
  directText: string;
  directOk: boolean;
  packet: ComparisonPacket;
  key: ComparisonKey;
  readerText: string;
  calls: {
    arm: string;
    label: string;
    ok: boolean;
    costUsd: number;
    inputTokens: number;
    outputTokens: number;
    durationMs: number;
    billing: "known" | "unknown" | "not-sent";
  }[];
  writerReused: boolean;
  documents: { label: string; pages: number | null; pdf: Uint8Array | null }[];
};

export async function compareCase(input: {
  caseId: string;
  runId: string;
  snapshot: LibrarySnapshot;
  posting: string;
  title: string;
  company: string;
  policy: PagePolicy;
  call: (request: ComparisonCall) => Promise<StageResponse>;
  measure: (draft: WriterDraft) => Promise<PageMeasure>;
}): Promise<ComparisonCase> {
  const calls: ComparisonCase["calls"] = [];
  const editorial = await runEditorialPipeline({
    snapshot: input.snapshot,
    posting: input.posting,
    policy: input.policy,
    measure: input.measure,
    call: async (request) => {
      const response = await input.call({
        arm: "C",
        label: request.stage,
        task: "TAILOR",
        system: request.system,
        user: request.user,
        kind: request.kind,
      });
      calls.push(recorded(response, "C", request.stage));
      return response;
    },
  });
  const production = await runProductionArm({
    snapshot: input.snapshot,
    posting: input.posting,
    title: input.title,
    company: input.company,
    length: input.policy === 1 ? 1 : input.policy === 2 ? 2 : "auto",
    call: async (request) => {
      const response = await input.call({
        arm: "A",
        label: request.label,
        task: request.task,
        system: request.system,
        user: request.user,
        kind: request.schemaName,
      });
      calls.push(recorded(response, "A", request.label));
      return response;
    },
  });
  const directResponse = await input.call({
    arm: "D",
    label: "direct",
    task: "TAILOR",
    system: directBaselineInstructions(),
    user: directBaselineUser(input.snapshot, input.posting),
    kind: "direct",
  });
  calls.push(recorded(directResponse, "D", "direct"));
  const directText = directResume(directResponse.data);
  const built = buildComparisonPacket({
    caseId: input.caseId,
    runId: input.runId,
    posting: input.posting,
    evidence: libraryForWriter(input.snapshot).text,
    arms: [
      { arm: "A", text: production.text },
      { arm: "B", text: draftText(editorial.writerArm, input.snapshot, input.policy) },
      { arm: "C", text: draftText(editorial.finalDraft, input.snapshot, input.policy) },
      { arm: "D", text: directText },
    ],
  });
  const documents = await blindPdfs(
    built.key,
    {
      A: production.content ? { content: production.content, snapshot: input.snapshot } : null,
      B: editorial.writerArm ? safeContent(editorial.writerArm, input.snapshot, input.policy) : null,
      C: editorial.finalDraft ? safeContent(editorial.finalDraft, input.snapshot, input.policy) : null,
      D: directPdfInput(directText),
    },
    input.policy,
  );
  return {
    editorial,
    productionStatus: production.status,
    productionReason: production.reason,
    directText,
    directOk: directResponse.ok && directText.length > 0,
    packet: built.packet,
    key: built.key,
    readerText: packetForReader(built.packet),
    calls,
    writerReused: editorial.writerArm !== null,
    documents,
  };
}

function draftText(draft: WriterDraft | null, snapshot: LibrarySnapshot, policy: PagePolicy): string {
  if (!draft) return "";
  try {
    return resumePlainText(contentFor(draft, snapshot, policy), snapshot);
  } catch {
    return includedLineText(draft).join("\n");
  }
}

function recorded(
  response: StageResponse,
  arm: string,
  label: string,
): ComparisonCase["calls"][number] {
  return {
    arm,
    label,
    ok: response.ok,
    costUsd: response.costUsd,
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens,
    durationMs: response.durationMs ?? 0,
    billing: response.billing ?? "known",
  };
}

function safeContent(draft: WriterDraft, snapshot: LibrarySnapshot, policy: PagePolicy) {
  try {
    return { content: contentFor(draft, snapshot, policy), snapshot };
  } catch {
    return null;
  }
}

function directPdfInput(text: string): { content: ReturnType<typeof contentFor>; snapshot: LibrarySnapshot } | null {
  if (text.trim().length === 0) return null;
  try {
    const parsed = baselineDocument(text);
    return { content: parsed.content, snapshot: parsed.snapshot };
  } catch {
    return null;
  }
}

async function blindPdfs(
  key: ComparisonKey,
  byArm: Record<"A" | "B" | "C" | "D", { content: ReturnType<typeof contentFor>; snapshot: LibrarySnapshot } | null>,
  policy: PagePolicy,
): Promise<ComparisonCase["documents"]> {
  const documents: ComparisonCase["documents"] = [];
  for (const [label, arm] of Object.entries(key.labels)) {
    const source = byArm[arm];
    if (!source) {
      documents.push({ label, pages: null, pdf: null });
      continue;
    }
    const rendered = await renderPolicyPdf(source.content, source.snapshot, policy);
    documents.push({
      label,
      pages: rendered?.pages ?? null,
      pdf: rendered?.pdf ?? null,
    });
  }
  return documents;
}

function directResume(data: unknown): string {
  if (!data || typeof data !== "object") return "";
  const resume = (data as { resume?: unknown }).resume;
  return typeof resume === "string" ? resume : "";
}

export function directSchemaHint(): { resume: string } {
  return { resume: "" };
}
