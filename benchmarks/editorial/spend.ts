/**
 * Cost figures for the comparison. Rates match src/lib/ai/pricing.ts.
 * A call ceiling is the cost of one response that uses the full output cap.
 * The runner reserves that ceiling before the call. A flat $0.40 reserve does not.
 */

export const SONNET_INPUT_USD_PER_MILLION = 2;
export const SONNET_OUTPUT_USD_PER_MILLION = 10;
export const HAIKU_INPUT_USD_PER_MILLION = 0.1;
export const HAIKU_OUTPUT_USD_PER_MILLION = 0.5;
export const SONNET_MAX_OUTPUT_TOKENS = 16_000;
export const HAIKU_MAX_OUTPUT_TOKENS = 4_000;

export const PLANNING_OUTPUT = {
  writer: 2500,
  reviewer: 1200,
  revise: 2500,
  layout: 800,
  verify: 1200,
  direct: 4000,
  tailor: 5000,
  repair: 3000,
  editorial: 3000,
  analyze: 1500,
} as const;

export type CostModel = "sonnet" | "haiku";

export type CallEstimate = {
  label: string;
  model: CostModel;
  inputTokens: number;
  planningOutputTokens: number;
  maxOutputTokens: number;
};

export function callUsd(inputTokens: number, outputTokens: number, model: CostModel): number {
  const input = model === "haiku" ? HAIKU_INPUT_USD_PER_MILLION : SONNET_INPUT_USD_PER_MILLION;
  const output = model === "haiku" ? HAIKU_OUTPUT_USD_PER_MILLION : SONNET_OUTPUT_USD_PER_MILLION;
  return (inputTokens * input + outputTokens * output) / 1_000_000;
}

export function callCeiling(inputTokens: number, model: CostModel): number {
  const maxOutput = model === "haiku" ? HAIKU_MAX_OUTPUT_TOKENS : SONNET_MAX_OUTPUT_TOKENS;
  return callUsd(inputTokens, maxOutput, model);
}

export function planningUsd(estimate: CallEstimate): number {
  return callUsd(estimate.inputTokens, estimate.planningOutputTokens, estimate.model);
}

export function ceilingUsd(estimate: CallEstimate): number {
  return callUsd(estimate.inputTokens, estimate.maxOutputTokens, estimate.model);
}

/**
 * True when starting a call at `ceiling` cannot push a run that has already
 * spent `spent` past `cap`. Equality is allowed, so a run that hits every
 * ceiling still completes when the cap is the sum of those ceilings.
 */
export function allowCall(spent: number, ceiling: number, cap: number): boolean {
  return spent + ceiling <= cap + 1e-9;
}

export function chargedUsd(billing: "known" | "unknown" | "not-sent", costUsd: number, ceiling: number): number {
  if (billing === "not-sent") return 0;
  if (billing === "unknown") return ceiling;
  return costUsd;
}

export function sumUsd(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0);
}

export type AttemptTally = {
  attempts: number;
  retries: number;
  failedBillable: number;
  unknownBilling: number;
  spentUsd: number;
};

/** A retry is a later attempt with the same stage label. A call that was not sent has no cost. */
export function tallyAttempts(
  calls: readonly { label: string; ok: boolean; costUsd: number; billing?: "known" | "unknown" | "not-sent" }[],
): AttemptTally {
  const seen = new Set<string>();
  let retries = 0;
  let failedBillable = 0;
  let unknownBilling = 0;
  let spentUsd = 0;
  for (const call of calls) {
    if (seen.has(call.label)) retries += 1;
    seen.add(call.label);
    spentUsd += call.costUsd;
    if (call.billing === "unknown") unknownBilling += 1;
    if (!call.ok && call.costUsd > 0) failedBillable += 1;
  }
  return { attempts: calls.length, retries, failedBillable, unknownBilling, spentUsd };
}

export function editorialCallEstimates(tokens: {
  writer: number;
  reviewer: number;
  revise: number;
  layout: number;
  verify: number;
}): CallEstimate[] {
  const labels = ["writer", "reviewer", "revise", "layout", "verify", "verify"] as const;
  return labels.map((label) => ({
    label,
    model: "sonnet",
    inputTokens: tokens[label],
    planningOutputTokens: PLANNING_OUTPUT[label === "verify" ? "verify" : label],
    maxOutputTokens: SONNET_MAX_OUTPUT_TOKENS,
  }));
}

export function productionCallEstimates(inputTokens: number, postingTokens: number): CallEstimate[] {
  return [
    {
      label: "analyze",
      model: "haiku",
      inputTokens: postingTokens,
      planningOutputTokens: PLANNING_OUTPUT.analyze,
      maxOutputTokens: HAIKU_MAX_OUTPUT_TOKENS,
    },
    {
      label: "tailor",
      model: "sonnet",
      inputTokens,
      planningOutputTokens: PLANNING_OUTPUT.tailor,
      maxOutputTokens: SONNET_MAX_OUTPUT_TOKENS,
    },
    {
      label: "repair",
      model: "sonnet",
      inputTokens: Math.ceil(inputTokens / 2),
      planningOutputTokens: PLANNING_OUTPUT.repair,
      maxOutputTokens: SONNET_MAX_OUTPUT_TOKENS,
    },
    {
      label: "editorial",
      model: "sonnet",
      inputTokens: Math.ceil(inputTokens / 2),
      planningOutputTokens: PLANNING_OUTPUT.editorial,
      maxOutputTokens: SONNET_MAX_OUTPUT_TOKENS,
    },
    {
      label: "revise",
      model: "sonnet",
      inputTokens: Math.ceil(inputTokens / 2),
      planningOutputTokens: PLANNING_OUTPUT.repair,
      maxOutputTokens: SONNET_MAX_OUTPUT_TOKENS,
    },
  ];
}

export function directCallEstimate(inputTokens: number): CallEstimate {
  return {
    label: "direct",
    model: "sonnet",
    inputTokens,
    planningOutputTokens: PLANNING_OUTPUT.direct,
    maxOutputTokens: SONNET_MAX_OUTPUT_TOKENS,
  };
}

export function continuationCallEstimates(tokens: {
  reviewer: number;
  revise: number;
  layout: number;
  verify: number;
}): CallEstimate[] {
  const labels = ["reviewer", "revise", "layout", "verify", "verify"] as const;
  return labels.map((label) => ({
    label,
    model: "sonnet",
    inputTokens: tokens[label],
    planningOutputTokens: PLANNING_OUTPUT[label],
    maxOutputTokens: SONNET_MAX_OUTPUT_TOKENS,
  }));
}

export function expectedCalls(estimates: readonly CallEstimate[]): CallEstimate[] {
  const keep = new Set(["analyze", "tailor", "writer", "reviewer", "direct"]);
  return estimates.filter((estimate) => keep.has(estimate.label));
}
