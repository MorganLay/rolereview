import type { CALL_BUDGET } from "./versions";

export type PagePolicy = "auto" | 1 | 2;

export type DraftLine = {
  id: string;
  text: string;
  sourceRefs: string[];
};

export type DraftSection = {
  ref: string;
  /**
   * Whether the heading is on the resume. Omitted means included.
   * Empty lines leave a heading-only education record or credential.
   */
  included?: boolean;
  lines: DraftLine[];
};

/** The writer's finished resume. Line ids stay stable across later stages. */
export type WriterDraft = {
  headline: string;
  summary: string;
  sections: DraftSection[];
  skillRefs: string[];
};

export type Mutation = {
  stage: string;
  reason: string;
  lineId: string;
  before: string;
  after: string;
};

export type StructureBlock = {
  kind: "unknown-source" | "attribution-conflict" | "unsupported-number";
  lineId: string;
  detail: string;
};

export type FindingType = "factual" | "omission" | "editorial";
export type FindingSeverity = "critical" | "important" | "note";
export type FindingAction = "revise" | "omit" | "keep" | "uncertain";
export type FindingSupport = "supported" | "unsupported" | "uncertain";

export type Finding = {
  type: FindingType;
  severity: FindingSeverity;
  lineIds: string[];
  claim: string;
  sourceRefs: string[];
  evidence: string;
  explanation: string;
  action: FindingAction;
  support: FindingSupport;
  /** Set by the pipeline from the request that produced the finding. */
  stageId?: string;
  /** SHA-256 of the draft JSON that request reviewed. */
  draftHash?: string;
};

export type StageName = "writer" | "reviewer" | "revise" | "layout" | "verify";

export type StageCall = {
  stage: StageName;
  version: string;
  system: string;
  user: string;
  kind: "draft" | "review";
  stageId: string;
  draftHash: string;
};

export type StageResponse = {
  ok: boolean;
  data: unknown;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs?: number;
  billing?: "known" | "unknown" | "not-sent";
  /** Exact model response text. Present on a live benchmark call. */
  raw?: string;
};

export type SentExchange = {
  source: "sent";
  stage: StageName;
  stageId: string;
  draftHash: string;
  request: { system: string; user: string };
  response: {
    ok: boolean;
    raw: string;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    durationMs: number;
    billing: "known" | "unknown" | "not-sent";
  };
};

export type PageMeasure = {
  pages: number | null;
  extraLines: number;
  fits: boolean;
  spacing: "regular" | "compact" | "links" | "minimum" | "unmeasured";
  overflow: boolean;
  pdfText: string | null;
  textAgrees: boolean | null;
  /** Included lines absent from the painted page. Empty when the page was not read. */
  missingLines?: string[];
};

export type PipelineVerdict = "no blocking findings detected" | "unresolved" | "failed" | "input-too-large";

export type RecordedCall = {
  stage: StageName;
  version: string;
  ok: boolean;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  stageId: string;
  draftHash: string;
};

/**
 * Factual status, editorial defects, and render integrity stay separate.
 * Invalid verification is neither an unsupported draft nor a pass.
 */
export type EditorialReport = {
  factual: "clear" | "unsupported" | "uncertain";
  editorial: "clear" | "open";
  render: "agrees" | "mismatch" | "overflow" | "unchecked";
  verification: "not-run" | "valid" | "invalid";
};

export type EditorialResult = {
  version: string;
  verdict: PipelineVerdict;
  reason: string;
  rawWriter: WriterDraft | null;
  checked: WriterDraft | null;
  finalDraft: WriterDraft | null;
  mutations: Mutation[];
  findings: Finding[];
  /** Citation and attribution blocks. A verified result has none. */
  blocks: StructureBlock[];
  reviewOk: boolean;
  /** Findings returned by the reviewer, before routing or a later verification. */
  reviewerFindings: Finding[];
  /** Verification quotes that do not match the draft they were asked to judge. */
  invalidFindings: Finding[];
  report: EditorialReport;
  page: PageMeasure | null;
  calls: RecordedCall[];
  callBudget: typeof CALL_BUDGET;
  /** Arm B is this draft. It is the writer before review, not a second sample. */
  writerArm: WriterDraft | null;
};
