/** Prompt and pipeline versions. Production tailoring does not read this file. */

export const PIPELINE_VERSION = "editorial-writer-review-v4";
export const WRITER_VERSION = "editorial-writer-v2";
export const REVIEWER_VERSION = "editorial-reviewer-v4";
export const REVISE_VERSION = "editorial-revise-v4";
export const LAYOUT_VERSION = "editorial-layout-v2";

/** Same model settings the production tailor uses. This file does not change them. */
export const EDITORIAL_MODEL = {
  model: "claude-sonnet-5-5",
  effort: "medium",
  maxTokens: 16000,
} as const;

/**
 * One writer, one reviewer, one revision, one layout pass, and two
 * verification calls. There is no further loop.
 */
export const CALL_BUDGET = {
  writer: 1,
  reviewer: 1,
  revision: 1,
  layout: 1,
  verify: 2,
  total: 6,
} as const;
