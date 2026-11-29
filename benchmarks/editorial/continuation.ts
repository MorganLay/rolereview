/**
 * Review and, when the routing rules qualify, revise the saved v2 writer drafts.
 * Does not call the writer, the production arm, or the direct baseline.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { resumePlainText } from "@/features/tailor/plainText";

import { callTailor } from "../lib/model-call";
import { equalEvidenceInput, loadCase } from "../lib/load";
import { adaptFixtureResume } from "../lib/snapshot";
import { pdfPlainText } from "../../tests/e2e/helpers/pdf-text";

import { PREVIEW_CASES, SAVED_V2_PREVIEW } from "./cases";
import { classifyFinding } from "./findings";
import { renderPolicyPdf, measureContent } from "./measure";
import { contentFor, includedLineText, runEditorialPipeline } from "./pipeline";
import { DraftSchema, ReviewSchema } from "./schema";
import { allowCall, callCeiling, chargedUsd, tallyAttempts } from "./spend";
import type { SentExchange, StageCall, StageResponse, WriterDraft } from "./types";
import { EDITORIAL_MODEL, PIPELINE_VERSION } from "./versions";

export async function runSavedDraftContinuation(input: { maxUsd: number }): Promise<string> {
  const source = path.join(process.cwd(), SAVED_V2_PREVIEW);
  const drafts = PREVIEW_CASES.map((id) => {
    const file = path.join(source, `${id}.json`);
    const saved = JSON.parse(readFileSync(file, "utf8")) as { writerArm?: unknown };
    return { id, file, writerArm: saved.writerArm };
  });
  if (drafts.some((item) => item.writerArm === undefined)) {
    throw new Error("A saved v2 writer draft is missing. No request was sent.");
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const directory = path.join(process.cwd(), "benchmarks", "results", `editorial-saved-draft-continuation-${stamp}`);
  mkdirSync(directory, { recursive: true });
  let spent = 0;
  const attempts: {
    label: string;
    ok: boolean;
    costUsd: number;
    billing: "known" | "unknown" | "not-sent";
    durationMs: number;
  }[] = [];
  const stoppedBefore: string[] = [];

  for (const item of drafts) {
    const opening = callCeiling(1000, "sonnet");
    if (!allowCall(spent, opening, input.maxUsd)) {
      stoppedBefore.push(item.id);
      continue;
    }
    const testCase = loadCase(item.id);
    if (!testCase) throw new Error(`Missing case ${item.id}.`);
    const evidence = equalEvidenceInput(testCase);
    const snapshot = adaptFixtureResume(evidence.resume).snapshot;
    const started = Date.now();
    const exchanges: SentExchange[] = [];
    const result = await runEditorialPipeline({
      snapshot,
      posting: evidence.job,
      policy: "auto",
      savedDraft: item.writerArm as WriterDraft,
      formattingFindings: false,
      measure: (draft) =>
        measureContent(
          contentFor(draft, snapshot, "auto"),
          snapshot,
          "auto",
          includedLineText(draft),
          pdfPlainText,
        ),
      call: async (request) => {
        const response = await liveCall(item.id, request, input.maxUsd, () => spent, (usd) => {
          spent += usd;
        }, attempts);
        exchanges.push({
          source: "sent",
          stage: request.stage,
          stageId: request.stageId,
          draftHash: request.draftHash,
          request: { system: request.system, user: request.user },
          response: {
            ok: response.ok,
            raw: response.raw ?? "",
            inputTokens: response.inputTokens,
            outputTokens: response.outputTokens,
            costUsd: response.costUsd,
            durationMs: response.durationMs ?? 0,
            billing: response.billing ?? "unknown",
          },
        });
        return response;
      },
    });
    const before = plain(result.writerArm, snapshot);
    const after = plain(result.finalDraft, snapshot);
    const record = {
      id: item.id,
      source: SAVED_V2_PREVIEW,
      savedInput: result.writerArm,
      reviewerFindings: result.reviewerFindings.map((finding) => ({
        ...finding,
        routed: classifyFinding(finding, snapshot),
      })),
      revisionRan: result.calls.some((call) => call.stage === "revise"),
      stages: result.calls.map((call) => call.stage),
      verdict: result.verdict,
      reason: result.reason,
      mutations: result.mutations,
      findings: result.findings,
      invalidFindings: result.invalidFindings,
      report: result.report,
      blocks: result.blocks,
      finalDraft: result.finalDraft,
      beforeText: before,
      afterText: after,
      removedLines: removedLines(before, after),
      calls: result.calls,
      exchanges,
      durationMs: Date.now() - started,
    };
    writeFileSync(path.join(directory, `${item.id}.json`), JSON.stringify(record, null, 2));
    const finalDraft = result.finalDraft;
    if (finalDraft) {
      const rendered = await renderPolicyPdf(contentFor(finalDraft, snapshot, "auto"), snapshot, "auto");
      if (rendered) writeFileSync(path.join(directory, `${item.id}.pdf`), rendered.pdf);
    }
  }

  const tally = tallyAttempts(attempts);
  writeFileSync(
    path.join(directory, "manifest.json"),
    JSON.stringify(
      {
        version: PIPELINE_VERSION,
        model: EDITORIAL_MODEL,
        pagePolicy: "auto",
        mode: "saved-draft-continuation",
        source: SAVED_V2_PREVIEW,
        writerRegenerated: false,
        productionRan: false,
        directRan: false,
        formattingFindingsInjected: false,
        accounting: "No AiCall row and no user id. Spend is in these files only.",
        spentUsd: spent,
        maxUsd: input.maxUsd,
        sdkRetries: 0,
        unknownBilling: tally.unknownBilling,
        attempts: tally.attempts,
        retries: tally.retries,
        failedBillable: tally.failedBillable,
        stoppedBefore,
        heldOutSealed: true,
        heldOutWarning: "Held-out cases were not run.",
        commit: commit(),
        wallClockMs: attempts.reduce((sum, attempt) => sum + attempt.durationMs, 0),
      },
      null,
      2,
    ),
  );
  console.log(
    `Wrote ${path.relative(process.cwd(), directory)}. Spent about $${spent.toFixed(4)}. Attempts ${tally.attempts}, unknown billing ${tally.unknownBilling}. Writer, production, and direct were not called.`,
  );
  return directory;
}

async function liveCall(
  caseId: string,
  request: StageCall,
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
  const inputTokens = Math.ceil((request.system.length + request.user.length) / 4);
  const ceiling = callCeiling(inputTokens, "sonnet");
  if (!allowCall(spent(), ceiling, maxUsd)) {
    attempts.push({ label: `${caseId}:${request.stage}`, ok: false, costUsd: 0, billing: "not-sent", durationMs: 0 });
    return { ok: false, data: null, inputTokens: 0, outputTokens: 0, costUsd: 0, durationMs: 0, billing: "not-sent" };
  }
  const saved = await callTailor({
    persist: false,
    maxRetries: 0,
    task: "TAILOR",
    system: request.system,
    userMessage: request.user,
    schema: request.kind === "review" ? ReviewSchema : DraftSchema,
    refId: `continuation-${caseId}-${request.stage}`,
  });
  const costUsd = chargedUsd(saved.billing, saved.costUsd, ceiling);
  add(costUsd);
  attempts.push({
    label: `${caseId}:${request.stage}`,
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
    raw: saved.raw,
  };
}

function plain(draft: WriterDraft | null, snapshot: ReturnType<typeof adaptFixtureResume>["snapshot"]): string {
  if (!draft) return "";
  try {
    return resumePlainText(contentFor(draft, snapshot, "auto"), snapshot);
  } catch {
    return includedLineText(draft).join("\n");
  }
}

function removedLines(before: string, after: string): string[] {
  const kept = new Set(after.split("\n").map((line) => line.trim()).filter((line) => line.length > 0));
  return before.split("\n").map((line) => line.trim()).filter((line) => line.length > 0 && !kept.has(line));
}

function commit(): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "unknown";
  }
}
