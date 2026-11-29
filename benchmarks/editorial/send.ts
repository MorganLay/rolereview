/**
 * Paid comparison. Imported only after the spend gate passes.
 * Writes result files. Does not insert an AiCall row and does not use a user id.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { normalizeAnalyzeOutput } from "@/features/jobs/analyze";
import { callTailor } from "../lib/model-call";
import { equalEvidenceInput, fileExists, loadCase, readJson } from "../lib/load";
import { adaptFixtureResume } from "../lib/snapshot";
import { missingSpans } from "../write-verify/import-fidelity";
import { pdfPlainText } from "../../tests/e2e/helpers/pdf-text";

import { compareCase, type ComparisonCall } from "./compare";
import { DIAGNOSTIC_CASES, HELD_OUT_CASES, PREVIEW_CASES } from "./cases";
import { contentFor, includedLineText } from "./pipeline";
import { measureContent } from "./measure";
import { scoringSheet } from "./packets";
import { AnalyzeSchema, EditorialSchema, RepairSchema, ReviseSchema, TailorSchema } from "./production";
import { DraftSchema, ReviewSchema } from "./schema";
import { allowCall, callCeiling, chargedUsd, tallyAttempts } from "./spend";
import type { StageResponse } from "./types";
import { EDITORIAL_MODEL, PIPELINE_VERSION } from "./versions";
import { promptHash } from "./plan";

const DirectSchema = z.object({ resume: z.string() });

export type ComparisonMode = "preview" | "diagnostic" | "held-out";

export async function runComparison(input: { maxUsd: number; mode: ComparisonMode }): Promise<void> {
  const caseIds = casesFor(input.mode);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const directory = path.join(process.cwd(), "benchmarks", "results", `editorial-${input.mode}-${stamp}`);
  mkdirSync(directory, { recursive: true });
  const runId = path.basename(directory);
  let spent = 0;
  const stoppedBefore: string[] = [];
  const attempts: {
    label: string;
    ok: boolean;
    costUsd: number;
    billing: "known" | "unknown" | "not-sent";
    durationMs: number;
  }[] = [];
  for (const id of caseIds) {
    const opening = callCeiling(1000, "sonnet");
    if (!allowCall(spent, opening, input.maxUsd)) {
      stoppedBefore.push(id);
      continue;
    }
    try {
      const written = await runOne(id, runId, input.maxUsd, () => spent, (usd) => {
        spent += usd;
      }, attempts);
      writeFileSync(path.join(directory, `${id}.json`), JSON.stringify(written.record, null, 2));
      writeFileSync(path.join(directory, `${id}.packet.md`), written.readerText);
      writeFileSync(path.join(directory, `${id}.key.json`), JSON.stringify(written.key, null, 2));
      writeFileSync(
        path.join(directory, `${id}.pages.json`),
        JSON.stringify(written.pages, null, 2),
      );
      for (const document of written.documents) {
        if (!document.pdf) continue;
        const name = `${id}-${document.label.replace(/\s+/g, "-")}.pdf`;
        writeFileSync(path.join(directory, name), document.pdf);
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "The case failed.";
      writeFileSync(
        path.join(directory, `${id}.json`),
        JSON.stringify({ id, editorialVerdict: "failed", editorialReason: reason }, null, 2),
      );
      console.error(`${id} failed. The remaining cases continue.`);
    }
  }
  const tally = tallyAttempts(attempts);
  writeFileSync(path.join(directory, "SCORING.md"), scoringSheet());
  writeFileSync(
    path.join(directory, "manifest.json"),
    JSON.stringify(
      {
        version: PIPELINE_VERSION,
        model: EDITORIAL_MODEL,
        pagePolicy: "auto",
        mode: input.mode,
        promptSha256: promptHash(),
        commit: commit(),
        accounting: "No AiCall row and no user id. Spend is in these files only.",
        evidence: "Every arm received the normalized library, the same posting, and automatic page length.",
        originalResumeSentToModel: false,
        writerArmReused: true,
        spentUsd: spent,
        maxUsd: input.maxUsd,
        sdkRetries: 0,
        unknownBilling: tally.unknownBilling,
        attempts: tally.attempts,
        retries: tally.retries,
        failedBillable: tally.failedBillable,
        stoppedBefore,
        heldOutSealed: input.mode !== "held-out",
        heldOutWarning:
          input.mode === "held-out"
            ? "These outcomes unseal the held-out set. Do not tune prompts or code from them and keep calling the set held-out."
            : "Held-out cases were not run.",
      },
      null,
      2,
    ),
  );
  console.log(
    `Wrote ${path.relative(process.cwd(), directory)}. Spent about $${spent.toFixed(4)}. Attempts ${tally.attempts}, retries ${tally.retries}, failed billable ${tally.failedBillable}, unknown billing ${tally.unknownBilling}. No user quota was charged.`,
  );
}

function casesFor(mode: ComparisonMode): readonly string[] {
  if (mode === "preview") return PREVIEW_CASES;
  if (mode === "diagnostic") return DIAGNOSTIC_CASES;
  return HELD_OUT_CASES;
}

async function runOne(
  id: string,
  runId: string,
  maxUsd: number,
  spent: () => number,
  add: (usd: number) => void,
  attempts: {
    label: string;
    ok: boolean;
    costUsd: number;
    billing: "known" | "unknown" | "not-sent";
    durationMs: number;
  }[],
): Promise<{
  record: unknown;
  readerText: string;
  key: unknown;
  documents: { label: string; pdf: Uint8Array | null }[];
  pages: { label: string; pages: number | null }[];
}> {
  const testCase = loadCase(id);
  if (!testCase) throw new Error(`Unknown case ${id}.`);
  const evidence = equalEvidenceInput(testCase);
  const adapted = adaptFixtureResume(evidence.resume);
  const meta = jobMeta(testCase.jobId);
  const compared = await compareCase({
    caseId: id,
    runId,
    snapshot: adapted.snapshot,
    posting: evidence.job,
    title: meta.title,
    company: meta.company,
    policy: "auto",
    call: (request) => liveCall(request, maxUsd, spent, add, attempts),
    measure: async (draft) =>
      measureContent(
        contentFor(draft, adapted.snapshot, "auto"),
        adapted.snapshot,
        "auto",
        includedLineText(draft),
        pdfPlainText,
      ),
  });
  return {
    readerText: compared.readerText,
    key: compared.key,
    documents: compared.documents,
    pages: compared.documents.map((document) => ({ label: document.label, pages: document.pages })),
    record: {
      id,
      inputSha256: createHash("sha256").update(libraryFacts(adapted.snapshot)).update(evidence.job).digest("hex"),
      importGaps: missingSpans(evidence.resume, adapted.snapshot).length,
      originalResumeSentToModel: false,
      writerReused: compared.writerReused,
      productionStatus: compared.productionStatus,
      productionReason: compared.productionReason,
      directOk: compared.directOk,
      editorialVerdict: compared.editorial.verdict,
      editorialReason: compared.editorial.reason,
      calls: compared.calls,
      durationMs: compared.calls.reduce((sum, call) => sum + call.durationMs, 0),
      mutations: compared.editorial.mutations,
      findings: compared.editorial.findings,
      blocks: compared.editorial.blocks,
      writerArm: compared.editorial.writerArm,
      finalDraft: compared.editorial.finalDraft,
    },
  };
}

async function liveCall(
  request: ComparisonCall,
  maxUsd: number,
  spent: () => number,
  add: (usd: number) => void,
  attempts: {
    label: string;
    ok: boolean;
    costUsd: number;
    billing: "known" | "unknown" | "not-sent";
    durationMs: number;
  }[],
): Promise<StageResponse> {
  const model = request.task === "ANALYZE" ? "haiku" : "sonnet";
  const inputTokens = Math.ceil((request.system.length + request.user.length) / 4);
  const ceiling = callCeiling(inputTokens, model);
  if (!allowCall(spent(), ceiling, maxUsd)) {
    attempts.push({
      label: `${request.arm}:${request.label}`,
      ok: false,
      costUsd: 0,
      billing: "not-sent",
      durationMs: 0,
    });
    return { ok: false, data: null, inputTokens: 0, outputTokens: 0, costUsd: 0, durationMs: 0, billing: "not-sent" };
  }
  const saved = await callTailor({
    persist: false,
    maxRetries: 0,
    task: request.task,
    system: request.system,
    userMessage: request.user,
    schema: schemaFor(request.kind),
    normalize: request.kind === "analyze" ? normalizeAnalyzeOutput : undefined,
    refId: `editorial-${request.arm}-${request.label}`,
  });
  const costUsd = chargedUsd(saved.billing, saved.costUsd, ceiling);
  add(costUsd);
  attempts.push({
    label: `${request.arm}:${request.label}`,
    ok: saved.ok,
    costUsd,
    billing: saved.billing,
    durationMs: saved.durationMs,
  });
  let data = saved.data;
  if (saved.raw.trim().length > 0) {
    try {
      data = JSON.parse(saved.raw) as unknown;
    } catch {
      data = saved.data;
    }
  }
  return {
    ok: saved.ok,
    data,
    inputTokens: saved.inputTokens,
    outputTokens: saved.outputTokens,
    costUsd,
    durationMs: saved.durationMs,
    billing: saved.billing,
  };
}

function schemaFor(kind: ComparisonCall["kind"]): z.ZodType {
  if (kind === "analyze") return AnalyzeSchema;
  if (kind === "review") return ReviewSchema;
  if (kind === "direct") return DirectSchema;
  if (kind === "repair") return RepairSchema;
  if (kind === "editorial") return EditorialSchema;
  if (kind === "revise") return ReviseSchema;
  if (kind === "tailor") return TailorSchema;
  return DraftSchema;
}

function libraryFacts(snapshot: ReturnType<typeof adaptFixtureResume>["snapshot"]): string {
  return JSON.stringify(snapshot.entries);
}

function jobMeta(jobId: string): { title: string; company: string } {
  const relative = `fixtures/jobs/${jobId}.source.json`;
  if (!fileExists(relative)) return { title: "", company: "" };
  const parsed = readJson<{ title?: string; company?: string }>(relative);
  return { title: parsed.title ?? "", company: parsed.company ?? "" };
}

function commit(): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}
