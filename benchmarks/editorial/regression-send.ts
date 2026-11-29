/**
 * Paid regression comparison. Imported only after the spend gate passes.
 * Writes a new result folder. Does not insert an AiCall row or use a user id.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

import { normalizeAnalyzeOutput } from "@/features/jobs/analyze";
import { libraryPromptText } from "@/features/library/serialize";
import { resumeRenderedLines, resumePdfModel } from "@/lib/pdf/model";
import { renderResumeDocx } from "@/lib/docx/resume";
import { docxDocumentText } from "@/lib/docx/text";
import { pdfPlainText } from "../../tests/e2e/helpers/pdf-text";
import { callTailor } from "../lib/model-call";

import { missingRenderedLines, measureContent, renderPolicyPdf } from "./measure";
import { countInput, codeFingerprint, prepareRegressionCase } from "./regression-plan";
import {
  REGRESSION_CASES,
  assertNewResultDirectory,
  balancedOrders,
  regressionDirectoryName,
  regressionPacket,
  runRegressionCase,
  type DocumentOrder,
  type RegressionCall,
} from "./regression";
import { writerOutputSchema } from "@/features/tailor/writer-draft";
import { AnalyzeSchema, EditorialSchema, RepairSchema, ReviseSchema, TailorSchema } from "./production";
import { allowCall, callCeiling, chargedUsd } from "./spend";
import type { StageResponse } from "./types";

const FreezeSchema = z.object({
  filesSha256: z.string(),
  commit: z.string(),
  hardCapUsd: z.number(),
  cases: z.array(
    z.object({
      id: z.string(),
      stages: z.array(z.object({ label: z.string(), ceilingUsd: z.number(), inputTokens: z.number() })),
    }),
  ),
});

export async function runWriterRegression(input: { maxUsd: number }): Promise<void> {
  const freezePath = path.join(process.cwd(), "benchmarks", "editorial", "regression-freeze.json");
  const freeze = FreezeSchema.parse(JSON.parse(readFileSync(freezePath, "utf8")));
  const fingerprint = codeFingerprint();
  if (fingerprint.filesSha256 !== freeze.filesSha256 || fingerprint.commit !== freeze.commit) {
    throw new Error("The code changed after the freeze. No request was sent.");
  }
  if (input.maxUsd + 1e-9 < freeze.hardCapUsd) {
    throw new Error("The cap is below the frozen ceiling. No request was sent.");
  }
  const directory = path.join(process.cwd(), "benchmarks", "results", regressionDirectoryName());
  assertNewResultDirectory(directory);
  mkdirSync(path.join(directory, "packets"), { recursive: true });
  mkdirSync(path.join(directory, "keys"), { recursive: true });
  mkdirSync(path.join(directory, "cases"), { recursive: true });
  writeFileSync(path.join(directory, "manifest.json"), JSON.stringify({ ...freeze, resultDirectory: path.basename(directory) }, null, 2));
  writeFileSync(
    path.join(directory, "README.md"),
    [
      "# Writer regression",
      "",
      "Score the files in `packets/` before opening `keys/`.",
      "Packets have no arm names. Case files and keys do.",
      "This folder is a regression comparison, not a held-out result.",
      "",
    ].join("\n"),
  );

  const orders = balancedOrders(path.basename(directory), REGRESSION_CASES);
  let spent = 0;
  let analysisSpent = 0;
  let halted = false;
  const attempts: {
    id: string;
    arm: string;
    label: string;
    ok: boolean;
    costUsd: number;
    billing: "known" | "unknown" | "not-sent";
    durationMs: number;
    providerAttempts: number;
  }[] = [];

  for (const id of REGRESSION_CASES) {
    if (halted) {
      writeFileSync(
        path.join(directory, "cases", `${id}.json`),
        JSON.stringify({ id, status: "not-run", reason: "The run halted before this case." }, null, 2),
      );
      continue;
    }
    const prepared = prepareRegressionCase(id);
    const exchanges: unknown[] = [];
    const result = await runRegressionCase({
      snapshot: prepared.snapshot,
      posting: prepared.posting,
      title: prepared.title,
      company: prepared.company,
      measure: async (content, snapshot, lines) => {
        const measured = await measureContent(content, snapshot, "auto", lines, pdfPlainText);
        return { textAgrees: measured.textAgrees, missingLines: measured.missingLines ?? [] };
      },
      call: (request) =>
        liveCall({
          id,
          request,
          freeze: freeze.cases,
          maxUsd: input.maxUsd,
          spent: () => spent,
          add: (usd, arm) => {
            spent += usd;
            if (arm === "shared") analysisSpent += usd;
          },
          attempts,
          exchanges,
          halt: () => {
            halted = true;
          },
        }),
    });
    const order = orders.get(id) ?? ["production", "writer"];
    const evidence = libraryPromptText(prepared.snapshot);
    const packet = regressionPacket({
      caseId: id,
      posting: prepared.posting,
      evidence,
      order,
      production: result.productionText,
      writer: result.writerText,
    });
    writeFileSync(path.join(directory, "packets", `${id}.md`), packet.reader);
    writeFileSync(path.join(directory, "keys", `${id}.json`), JSON.stringify(packet.key, null, 2));
    writeFileSync(
      path.join(directory, "cases", `${id}.json`),
      JSON.stringify(
        {
          id,
          analysisOk: result.analysisOk,
          productionStatus: result.productionStatus,
          productionReason: result.productionReason,
          writerStatus: result.writerStatus,
          writerReason: result.writerReason,
          calls: result.calls,
          production: result.productionContent,
          writer: result.writerContent,
          writerRender: result.writerRender,
        },
        null,
        2,
      ),
    );
    writeFileSync(path.join(directory, "cases", `${id}.calls.json`), JSON.stringify(exchanges, null, 2));
    await writeExports(directory, id, prepared.snapshot, order, result);
    console.log(
      `${id} production ${result.productionStatus}, writer ${result.writerStatus}. Spent $${spent.toFixed(4)}.`,
    );
  }

  writeFileSync(
    path.join(directory, "spend.json"),
    JSON.stringify(
      {
        spentUsd: spent,
        analysisUsd: analysisSpent,
        tailoringUsd: spent - analysisSpent,
        maxUsd: input.maxUsd,
        halted,
        attempts,
        unknownBilling: attempts.filter((attempt) => attempt.billing === "unknown").length,
        notSent: attempts.filter((attempt) => attempt.billing === "not-sent").length,
        failedBillable: attempts.filter((attempt) => !attempt.ok && attempt.costUsd > 0).length,
      },
      null,
      2,
    ),
  );
  console.log(
    `Wrote ${path.relative(process.cwd(), directory)}. Spent $${spent.toFixed(4)}. Analysis $${analysisSpent.toFixed(4)}. No user quota was charged.`,
  );
}

async function liveCall(input: {
  id: string;
  request: RegressionCall;
  freeze: FreezeStages;
  maxUsd: number;
  spent: () => number;
  add: (usd: number, arm: RegressionCall["arm"]) => void;
  attempts: {
    id: string;
    arm: string;
    label: string;
    ok: boolean;
    costUsd: number;
    billing: "known" | "unknown" | "not-sent";
    durationMs: number;
    providerAttempts: number;
  }[];
  exchanges: unknown[];
  halt: () => void;
}): Promise<StageResponse> {
  const stage = findStage(input.freeze, input.id, input.request.label);
  const model = input.request.task === "ANALYZE" ? "haiku" : "sonnet";
  let counted: number | null = null;
  try {
    counted = await countInput({
      model,
      system: input.request.system,
      user: input.request.user,
      schema: schemaFor(input.request.schemaName),
    });
  } catch {
    counted = null;
  }
  const reservedInput = counted ?? stage.inputTokens;
  const ceiling = callCeiling(reservedInput, model);
  const blocked = counted !== null && ceiling > stage.ceilingUsd + 1e-6;
  const allowed = !blocked && allowCall(input.spent(), ceiling, input.maxUsd);
  if (!allowed) {
    if (blocked) input.halt();
    input.attempts.push({
      id: input.id,
      arm: input.request.arm,
      label: input.request.label,
      ok: false,
      costUsd: 0,
      billing: "not-sent",
      durationMs: 0,
      providerAttempts: 0,
    });
    return { ok: false, data: null, inputTokens: 0, outputTokens: 0, costUsd: 0, durationMs: 0, billing: "not-sent" };
  }
  const saved = await callTailor({
    persist: false,
    maxRetries: 0,
    task: input.request.task,
    system: input.request.system,
    userMessage: input.request.user,
    schema: schemaFor(input.request.schemaName),
    normalize: input.request.schemaName === "analyze" ? normalizeAnalyzeOutput : undefined,
    refId: `writer-regression-${input.id}-${input.request.label}`,
  });
  const costUsd = chargedUsd(saved.billing, saved.costUsd, ceiling);
  input.add(costUsd, input.request.arm);
  input.attempts.push({
    id: input.id,
    arm: input.request.arm,
    label: input.request.label,
    ok: saved.ok,
    costUsd,
    billing: saved.billing,
    durationMs: saved.durationMs,
    providerAttempts: 1,
  });
  input.exchanges.push({
    arm: input.request.arm,
    label: input.request.label,
    model: saved.model,
    effort: saved.effort,
    maxTokens: saved.maxTokens,
    providerAttempts: 1,
    sdkRetries: 0,
    billing: saved.billing,
    inputTokens: saved.inputTokens,
    outputTokens: saved.outputTokens,
    costUsd,
    durationMs: saved.durationMs,
    reservedInputTokens: reservedInput,
    ceilingUsd: ceiling,
    system: saved.system,
    user: saved.userMessage,
    raw: saved.raw,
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

type FreezeStages = { id: string; stages: { label: string; ceilingUsd: number; inputTokens: number }[] }[];

function findStage(cases: FreezeStages, id: string, label: string): { ceilingUsd: number; inputTokens: number } {
  const item = cases.find((entry) => entry.id === id);
  const stage = item?.stages.find((entry) => entry.label === label);
  if (!stage) throw new Error(`The freeze has no ceiling for ${id} ${label}. No request was sent.`);
  return stage;
}

function schemaFor(name: RegressionCall["schemaName"]): z.ZodType {
  if (name === "analyze") return AnalyzeSchema;
  if (name === "repair") return RepairSchema;
  if (name === "editorial") return EditorialSchema;
  if (name === "revise") return ReviseSchema;
  if (name === "tailor") return TailorSchema;
  return writerOutputSchema;
}

async function writeExports(
  directory: string,
  id: string,
  snapshot: ReturnType<typeof prepareRegressionCase>["snapshot"],
  order: DocumentOrder,
  result: {
    productionContent: unknown;
    writerContent: unknown;
  },
): Promise<void> {
  const contents = {
    production: result.productionContent,
    writer: result.writerContent,
  } as const;
  const checks = [];
  for (const [index, arm] of order.entries()) {
    const content = contents[arm];
    const label = `Document ${index + 1}`;
    if (!content || typeof content !== "object") {
      checks.push({ label, pdf: false, docx: false });
      continue;
    }
    const resume = content as Parameters<typeof resumePdfModel>[0];
    const rendered = await renderPolicyPdf(resume, snapshot, "auto");
    const docx = await renderResumeDocx(resumePdfModel(resume, snapshot));
    const pdfText = rendered ? pdfPlainText(rendered.pdf) : null;
    const docxText = docxDocumentText(docx);
    const lines = resumeRenderedLines(resumePdfModel(resume, snapshot));
    if (rendered) writeFileSync(path.join(directory, "packets", `${id}-${label.replace(/\s+/g, "-")}.pdf`), rendered.pdf);
    writeFileSync(path.join(directory, "packets", `${id}-${label.replace(/\s+/g, "-")}.docx`), docx);
    writeFileSync(path.join(directory, "packets", `${id}-${label.replace(/\s+/g, "-")}.pdf.txt`), pdfText ?? "");
    checks.push({
      label,
      pages: rendered?.pages ?? null,
      pdfMissing: missingRenderedLines(lines, pdfText),
      docxMissing: missingRenderedLines(lines, docxText),
    });
  }
  writeFileSync(path.join(directory, "cases", `${id}.render.json`), JSON.stringify(checks, null, 2));
}
