/**
 * Ceiling for the regression comparison.
 * Token counts include the schema. Follow-up prompts that depend on a model
 * draft reserve that draft's full output cap as extra input. This file's
 * counter does not generate a resume.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { jsonSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/json-schema";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { libraryPromptText } from "@/features/library/serialize";
import type { LibrarySnapshot } from "@/features/library/schemas";
import { lineageText } from "@/features/tailor/canonical";
import { editorialLibrary, type LibraryExcerpt } from "@/features/tailor/revise";
import { sameRoleText } from "@/features/tailor/stints";
import { writerOutputSchema } from "@/features/tailor/writer-draft";
import { getAnthropic } from "@/lib/ai/client";
import { AI_TASKS } from "@/lib/ai/models";
import { SYSTEM as ANALYZE_SYSTEM } from "@/lib/ai/prompts/analyze";
import { REPAIR_SYSTEM, buildRepairContent } from "@/lib/ai/prompts/tailor-repair";
import { SYSTEM as TAILOR_SYSTEM, buildContent as buildTailorContent } from "@/lib/ai/prompts/tailor";
import {
  EDITORIAL_SYSTEM,
  REVISE_SYSTEM,
  buildEditorialContent,
  buildReviseContent,
} from "@/lib/ai/prompts/tailor-revise";

import { equalEvidenceInput, fileExists, loadCase, readJson } from "../lib/load";
import { adaptFixtureResume } from "../lib/snapshot";
import {
  REGRESSION_CASES,
  REGRESSION_DIFFERENCES,
  SYNTHETIC_CASES,
  analyzeRequest,
  regressionSource,
  writerArmRequest,
} from "./regression";
import { writerSystem } from "./prompts";
import {
  AnalyzeSchema,
  EditorialSchema,
  RepairSchema,
  ReviseSchema,
  TailorSchema,
} from "./production";
import {
  HAIKU_MAX_OUTPUT_TOKENS,
  PLANNING_OUTPUT,
  SONNET_MAX_OUTPUT_TOKENS,
  callCeiling,
  callUsd,
  sumUsd,
} from "./spend";

/** The whole analysis response can be copied into the next prompt. */
export const ANALYSIS_INPUT_PAD = HAIKU_MAX_OUTPUT_TOKENS;
/** Labels wrapped around that analysis, beyond the raw response. */
export const ANALYSIS_LABEL_PAD = 1_000;
/** A follow-up can quote a tailor response that used its full output cap. */
export const DRAFT_INPUT_PAD = SONNET_MAX_OUTPUT_TOKENS;
/** Labels wrapped around that draft, beyond the raw response. */
export const DRAFT_LABEL_PAD = 1_000;

const FINGERPRINT_FILES = [
  "src/features/tailor/writer-draft.ts",
  "src/features/tailor/actions.ts",
  "src/features/tailor/content.ts",
  "src/lib/ai/prompts/analyze.ts",
  "src/lib/ai/prompts/tailor.ts",
  "src/lib/ai/prompts/tailor-repair.ts",
  "src/lib/ai/prompts/tailor-revise.ts",
  "src/lib/ai/models.ts",
  "src/lib/ai/client.ts",
  "benchmarks/editorial/prompts.ts",
  "benchmarks/editorial/production.ts",
  "benchmarks/editorial/regression.ts",
  "benchmarks/editorial/structure.ts",
  "benchmarks/editorial/content.ts",
] as const;

export type CountedStage = {
  label: "analyze" | "tailor" | "repair" | "editorial" | "revise" | "writer";
  model: "haiku" | "sonnet";
  countedTokens: number;
  padTokens: number;
  inputTokens: number;
  planningOutputTokens: number;
  maxOutputTokens: number;
  planningUsd: number;
  ceilingUsd: number;
};

export type CountedCase = {
  id: string;
  source: ReturnType<typeof regressionSource>;
  snapshotDate: string;
  evidenceSha256: string;
  postingSha256: string;
  stages: CountedStage[];
  alwaysOnUsd: number;
  ceilingUsd: number;
};

export function codeFingerprint(): { commit: string; filesSha256: string } {
  const lines = FINGERPRINT_FILES.map((file) => {
    const bytes = readFileSync(path.join(process.cwd(), file));
    return `${file}:${createHash("sha256").update(bytes).digest("hex")}`;
  });
  let commit = "unknown";
  try {
    commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    commit = "unknown";
  }
  return {
    commit,
    filesSha256: createHash("sha256").update(lines.join("\n")).digest("hex"),
  };
}

export function promptFingerprint(): string {
  return createHash("sha256")
    .update([ANALYZE_SYSTEM, TAILOR_SYSTEM, REPAIR_SYSTEM, EDITORIAL_SYSTEM, REVISE_SYSTEM, writerSystem()].join("\n"))
    .digest("hex");
}

export function stageCeiling(countedTokens: number, padTokens: number, model: "haiku" | "sonnet"): number {
  return callCeiling(countedTokens + padTokens, model);
}

type PreparedCase = {
  id: string;
  snapshot: LibrarySnapshot;
  posting: string;
  title: string;
  company: string;
  evidenceSha256: string;
  postingSha256: string;
};

export function prepareRegressionCase(id: string): PreparedCase {
  const testCase = loadCase(id);
  if (!testCase) throw new Error(`Unknown case ${id}.`);
  const evidence = equalEvidenceInput(testCase);
  const adapted = adaptFixtureResume(evidence.resume);
  const meta = jobMeta(testCase.jobId);
  return {
    id,
    snapshot: adapted.snapshot,
    posting: evidence.job,
    title: meta.title,
    company: meta.company,
    evidenceSha256: createHash("sha256").update(JSON.stringify(adapted.snapshot)).digest("hex"),
    postingSha256: createHash("sha256").update(evidence.job).digest("hex"),
  };
}

export function upperBoundRequests(prepared: PreparedCase): {
  label: CountedStage["label"];
  model: "haiku" | "sonnet";
  padTokens: number;
  planningOutputTokens: number;
  system: string;
  user: string;
  schema: z.ZodType;
}[] {
  const { snapshot, posting, title, company } = prepared;
  const sameRole = sameRoleText(snapshot.entries, snapshot.takenAt);
  const lineage = lineageText(snapshot.entries, snapshot.takenAt);
  const libraryText = libraryPromptText(snapshot);
  const tailor = buildTailorContent({
    libraryText,
    title,
    company,
    seniority: "mid",
    requirements: [],
    keywords: [],
    posting,
    length: "auto",
    emphasis: null,
    variantsText: "none",
    sameRole,
    lineage,
  });
  const repair = buildRepairContent({
    title,
    company,
    requirements: [],
    targets: paddedRepairs(snapshot),
  });
  const editorial = buildEditorialContent({
    title,
    company,
    length: "auto",
    strategy: { narrative: "", priorities: [], gaps: [] },
    doubts: [],
    draft: [],
    library: maxLibrary(snapshot),
    sameRole,
  });
  const revise = buildReviseContent({
    title,
    company,
    targets: maxRevisions(snapshot),
  });
  const writer = writerArmRequest(snapshot, posting);
  const analyze = analyzeRequest(posting);
  return [
    {
      label: "analyze",
      model: "haiku",
      padTokens: 0,
      planningOutputTokens: PLANNING_OUTPUT.analyze,
      system: analyze.system,
      user: analyze.user,
      schema: AnalyzeSchema,
    },
    {
      label: "tailor",
      model: "sonnet",
      padTokens: ANALYSIS_INPUT_PAD + ANALYSIS_LABEL_PAD,
      planningOutputTokens: PLANNING_OUTPUT.tailor,
      system: TAILOR_SYSTEM,
      user: textOf(tailor),
      schema: TailorSchema,
    },
    {
      label: "repair",
      model: "sonnet",
      padTokens: ANALYSIS_INPUT_PAD + ANALYSIS_LABEL_PAD,
      planningOutputTokens: PLANNING_OUTPUT.repair,
      system: REPAIR_SYSTEM,
      user: textOf(repair),
      schema: RepairSchema,
    },
    {
      label: "editorial",
      model: "sonnet",
      padTokens: DRAFT_INPUT_PAD + DRAFT_LABEL_PAD,
      planningOutputTokens: PLANNING_OUTPUT.editorial,
      system: EDITORIAL_SYSTEM,
      user: textOf(editorial),
      schema: EditorialSchema,
    },
    {
      label: "revise",
      model: "sonnet",
      padTokens: DRAFT_INPUT_PAD + DRAFT_LABEL_PAD,
      planningOutputTokens: PLANNING_OUTPUT.repair,
      system: REVISE_SYSTEM,
      user: textOf(revise),
      schema: ReviseSchema,
    },
    {
      label: "writer",
      model: "sonnet",
      padTokens: 0,
      planningOutputTokens: PLANNING_OUTPUT.writer,
      system: writer.system,
      user: writer.user,
      schema: writerOutputSchema,
    },
  ];
}

export async function countRegressionPlan(): Promise<{
  cases: CountedCase[];
  alwaysOnUsd: number;
  hardCapUsd: number;
  maxCalls: number;
  snapshotDate: string;
}> {
  const cases: CountedCase[] = [];
  for (const id of REGRESSION_CASES) {
    const prepared = prepareRegressionCase(id);
    const stages: CountedStage[] = [];
    for (const request of upperBoundRequests(prepared)) {
      const countedTokens = await countInput(request);
      const inputTokens = countedTokens + request.padTokens;
      const maxOutputTokens = request.model === "haiku" ? HAIKU_MAX_OUTPUT_TOKENS : SONNET_MAX_OUTPUT_TOKENS;
      stages.push({
        label: request.label,
        model: request.model,
        countedTokens,
        padTokens: request.padTokens,
        inputTokens,
        planningOutputTokens: request.planningOutputTokens,
        maxOutputTokens,
        planningUsd: callUsd(inputTokens, request.planningOutputTokens, request.model),
        ceilingUsd: callCeiling(inputTokens, request.model),
      });
    }
    const always = stages.filter((stage) => stage.label === "analyze" || stage.label === "tailor" || stage.label === "writer");
    cases.push({
      id,
      source: regressionSource(id),
      snapshotDate: prepared.snapshot.takenAt,
      evidenceSha256: prepared.evidenceSha256,
      postingSha256: prepared.postingSha256,
      stages,
      alwaysOnUsd: sumUsd(always.map((stage) => stage.planningUsd)),
      ceilingUsd: sumUsd(stages.map((stage) => stage.ceilingUsd)),
    });
    console.log(`Counted ${id}. Ceiling $${stages.reduce((sum, stage) => sum + stage.ceilingUsd, 0).toFixed(4)}.`);
  }
  const dates = new Set(cases.map((item) => item.snapshotDate));
  if (dates.size !== 1) throw new Error("The suite does not share one snapshot date.");
  return {
    cases,
    alwaysOnUsd: sumUsd(cases.map((item) => item.alwaysOnUsd)),
    hardCapUsd: sumUsd(cases.map((item) => item.ceilingUsd)),
    maxCalls: cases.reduce((sum, item) => sum + item.stages.length, 0),
    snapshotDate: cases[0]?.snapshotDate ?? "",
  };
}

export async function countInput(input: {
  model: "haiku" | "sonnet";
  system: string;
  user: string;
  schema: z.ZodType;
}): Promise<number> {
  const task = input.model === "haiku" ? AI_TASKS.ANALYZE : AI_TASKS.TAILOR;
  const client = getAnthropic().withOptions({ maxRetries: 0 });
  const counted = await client.messages.countTokens({
    model: task.model,
    system: input.system,
    messages: [{ role: "user", content: input.user }],
    output_config: { format: outputFormat(input.schema), effort: task.effort },
  });
  return counted.input_tokens;
}

export function freezeBody(input: {
  plan: Awaited<ReturnType<typeof countRegressionPlan>>;
  fingerprint: ReturnType<typeof codeFingerprint>;
}): Record<string, unknown> {
  return {
    comparison: "writer-regression",
    claim: "Regression comparison of cases that already informed development. Not a held-out result.",
    caseIds: input.plan.cases.map((item) => item.id),
    selection:
      "One existing pairing for each sourced candidate P001–P020. Ten are the diagnostic pairings. Ten are the pairings from the earlier editorial comparison. They were not chosen by which approach won. S001-J016 and S002-J017 stay offline and out of the win, tie, and loss totals.",
    syntheticCases: [...SYNTHETIC_CASES],
    commit: input.fingerprint.commit,
    filesSha256: input.fingerprint.filesSha256,
    promptSha256: promptFingerprint(),
    models: {
      analyze: AI_TASKS.ANALYZE,
      tailor: AI_TASKS.TAILOR,
    },
    sdkRetries: 0,
    pagePolicy: "auto",
    snapshotDate: input.plan.snapshotDate,
    sharedAnalysis: "One Haiku analysis per case, then both arms. Its cost is recorded separately from tailoring. It is not reused from an older result folder.",
    previousResume: false,
    savedWording: "none",
    differences: [...REGRESSION_DIFFERENCES],
    scoring: "benchmarks/editorial/REGRESSION-SCORING.md",
    failureHandling:
      "One attempt per stage. A request that is not sent costs 0. Unknown usage is charged at that request's reserved ceiling. Failures stay in the twenty. No second attempt and no prompt change during the run.",
    inputCount:
      "messages.countTokens with the system prompt, user text, JSON schema, and effort. Tailor and repair add 4,000 input tokens for the analysis output cap and 1,000 for the labels around it. Editorial and revise add 16,000 input tokens for the tailor output cap and 1,000 for the labels around the draft.",
    alwaysOnUsd: input.plan.alwaysOnUsd,
    hardCapUsd: input.plan.hardCapUsd,
    maxCalls: input.plan.maxCalls,
    cases: input.plan.cases,
  };
}

function paddedRepairs(snapshot: LibrarySnapshot) {
  const bullets = snapshot.entries.flatMap((entry) =>
    entry.bullets.map((bullet) => ({ sourceRef: bullet.ref, sourceText: bullet.text })),
  );
  const targets = [];
  for (let index = 0; index < 6; index += 1) {
    const bullet = bullets[index % Math.max(bullets.length, 1)];
    const sourceText = (bullet?.sourceText ?? "source").slice(0, 400).padEnd(400, ".");
    targets.push({
      entryRef: "E1",
      sourceRef: bullet?.sourceRef ?? `pad-${index}`,
      sourceText,
      rejected: sourceText,
      code: "G13" as const,
    });
  }
  return targets;
}

function maxLibrary(snapshot: LibrarySnapshot): LibraryExcerpt[] {
  const output = {
    summary: "",
    entries: snapshot.entries.map((entry) => ({ ref: entry.ref, bullets: [] })),
    plan: {
      narrative: "",
      priorities: [],
      gaps: [],
      evidence: snapshot.entries.map((entry) => ({
        ref: entry.ref,
        use: "lead" as const,
        bullets: 6,
        because: "",
      })),
    },
    requirementMatches: [],
  };
  return editorialLibrary({
    output: output as unknown as Parameters<typeof editorialLibrary>[0]["output"],
    snapshot,
  });
}

function maxRevisions(snapshot: LibrarySnapshot) {
  return snapshot.entries.slice(0, 3).map((entry) => ({
    entryRef: entry.ref,
    reason: "omitted_evidence" as const,
    requirementIds: [],
    unused: entry.bullets.slice(0, 6).map((bullet) => ({ ref: bullet.ref, text: bullet.text })),
    current: [],
  }));
}

function textOf(blocks: readonly object[]): string {
  return blocks
    .flatMap((block) => ("text" in block && typeof block.text === "string" ? [block.text] : []))
    .join("\n");
}

function outputFormat(schema: z.ZodType) {
  try {
    return zodOutputFormat(schema);
  } catch {
    const jsonSchema = z.toJSONSchema(schema);
    if (jsonSchema.type !== "object") throw new Error("AI output schema must be a JSON object.");
    return jsonSchemaOutputFormat(jsonSchema as Parameters<typeof jsonSchemaOutputFormat>[0]);
  }
}

function jobMeta(jobId: string): { title: string; company: string } {
  const relative = `fixtures/jobs/${jobId}.source.json`;
  if (!fileExists(relative)) return { title: "", company: "" };
  const parsed = readJson<{ title?: string; company?: string }>(relative);
  return { title: parsed.title ?? "", company: parsed.company ?? "" };
}
