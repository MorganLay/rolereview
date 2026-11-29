/**
 * Diagnostic cases are for debugging. Held-out cases stay unused until a
 * later authorized run. Neither list is a must-keep answer key.
 */

import { EXPERIMENT_CASES } from "../write-verify/estimate";

export const DIAGNOSTIC_CASES = EXPERIMENT_CASES;

/**
 * First paid comparison. These three are already in the diagnostic ten.
 * Together they cover a long career, an ambiguous credential, and the
 * shared-source payroll and grant lines that production has dropped.
 */
export const PREVIEW_CASES = ["P001-J001", "P011-J052", "P014-J055"] as const;

/** The v2 preview whose writer drafts a continuation may review. Read only. */
export const SAVED_V2_PREVIEW = "benchmarks/results/editorial-preview-2026-11-26T21-02-39-419Z";

/**
 * Frozen held-out regression cases. Do not tune prompts on their output.
 * The scored run and the writer drafts are recorded. The set stays held-out.
 */
export const HELD_OUT_CASES = [
  "P002-J004",
  "P003-J007",
  "P004-J011",
  "P005-J014",
  "P007-J021",
  "P009-J026",
  "P015-J039",
  "P018-J033",
  "P019-J042",
  "P020-J044",
] as const;

export function heldOutOverlapsDiagnostic(): string[] {
  const diagnostic = new Set<string>(DIAGNOSTIC_CASES);
  return HELD_OUT_CASES.filter((id) => diagnostic.has(id));
}
