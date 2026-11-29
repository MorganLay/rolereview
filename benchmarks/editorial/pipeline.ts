/**
 * Writer, then a fresh reviewer, then at most one revision and one layout pass.
 * A failed or invalid review is unresolved. It is not treated as a clean resume.
 * This module does not call a model and does not write to the database.
 */

import { createHash } from "node:crypto";

import type { LibrarySnapshot } from "@/features/library/schemas";
import { resumePlainText } from "@/features/tailor/plainText";
import { hasUnsupportedNumber } from "@/lib/ai/numbers";

import { draftToContent } from "./content";
import {
  blockingFindings,
  classifyFinding,
  focusRevision,
  formattingDefectRemains,
  formattingFindings,
  isFormattingDefect,
  quotesCurrentDraft,
  revisionRequests,
  staleFinding,
} from "./findings";
import { libraryForWriter, layoutSystem, reviewerSystem, reviewerUser, reviseSystem, reviseUser, writerSystem, writerUser } from "./prompts";
import { readDisputes, readDraft, readReview, statusFindings } from "./schema";
import { checkStructure, draftLines, retainHeadingRecords, type StructureBlock } from "./structure";
import type {
  EditorialReport,
  EditorialResult,
  Finding,
  Mutation,
  PageMeasure,
  PagePolicy,
  RecordedCall,
  StageCall,
  StageName,
  StageResponse,
  WriterDraft,
} from "./types";
import { CALL_BUDGET, LAYOUT_VERSION, PIPELINE_VERSION, REVIEWER_VERSION, REVISE_VERSION, WRITER_VERSION } from "./versions";

export type EditorialRequest = {
  snapshot: LibrarySnapshot;
  posting: string;
  policy: PagePolicy;
  call: (request: StageCall) => Promise<StageResponse>;
  measure: (draft: WriterDraft) => Promise<PageMeasure>;
  /** When set, the writer is not called. Review starts from this draft. */
  savedDraft?: WriterDraft;
  /**
   * Code may add formatting defects before routing. A saved-draft continuation
   * turns this off so only the reviewer's findings are routed.
   */
  formattingFindings?: boolean;
};

export async function runEditorialPipeline(input: EditorialRequest): Promise<EditorialResult> {
  const library = libraryForWriter(input.snapshot);
  const base = emptyResult();
  if (!library.report.fitsBudget) {
    return { ...base, verdict: "input-too-large", reason: library.report.note };
  }

  const calls: RecordedCall[] = [];
  let verification: EditorialReport["verification"] = "not-run";
  let rawWriter: WriterDraft | null = null;
  if (input.savedDraft) {
    rawWriter = readDraft(input.savedDraft);
  } else {
    const writerCall = await once(input, calls, {
      stage: "writer",
      version: WRITER_VERSION,
      system: writerSystem(),
      user: writerUser(input.snapshot, input.posting, input.policy),
      kind: "draft",
      stageId: stageIdFor(calls, "writer"),
      draftHash: "",
    });
    rawWriter = writerCall?.ok ? readDraft(writerCall.data) : null;
    if (!writerCall?.ok || !rawWriter) {
      return { ...base, calls, verdict: "failed", reason: "The writer call did not return a draft." };
    }
  }
  if (!rawWriter) {
    return { ...base, calls, verdict: "failed", reason: "The saved draft could not be read." };
  }

  const structured = checkStructure(rawWriter, input.snapshot);
  let mutations = [...structured.mutations];
  let draft = structured.draft;
  let page = await input.measure(draft);
  const writerArm = input.savedDraft ? cloneDraft(rawWriter) : cloneDraft(draft);

  const reviewHash = draftHash(draft);
  const reviewStage = stageIdFor(calls, "reviewer");
  const reviewCall = await once(input, calls, {
    stage: "reviewer",
    version: REVIEWER_VERSION,
    system: reviewerSystem(),
    user: reviewerUser({
      snapshot: input.snapshot,
      posting: input.posting,
      draft,
      rendered: renderedText(draft, input.snapshot, input.policy),
      page,
      stageId: reviewStage,
      draftHash: reviewHash,
    }),
    kind: "review",
    stageId: reviewStage,
    draftHash: reviewHash,
  });
  const review = reviewCall?.ok ? readReview(reviewCall.data) : { ok: false as const, code: "missing" as const };
  if (!review.ok) {
    return finish(base, {
      calls,
      rawWriter,
      draft,
      writerArm,
      mutations,
      findings: [],
      reviewOk: false,
      page,
      blocks: checkStructure(draft, input.snapshot).blocks,
      verdict: "unresolved",
      reason: "The reviewer did not return findings. That is not a pass.",
      snapshot: input.snapshot,
      verification,
    });
  }

  base.reviewerFindings = stamp(review.findings, reviewStage, reviewHash);
  let findings = findingsAgainstRender(review.findings, renderedText(draft, input.snapshot, input.policy));
  if (input.formattingFindings !== false) {
    findings = mergeFindings(findings, formattingFindings(draft, input.snapshot));
  }
  const citationFindings = blockFindings(checkStructure(draft, input.snapshot).blocks);
  const requests = revisionRequests(findings, input.snapshot);
  if (requests.length > 0 || citationFindings.length > 0) {
    const reviseHash = draftHash(draft);
    const reviseStage = stageIdFor(calls, "revise");
    const revised = await once(input, calls, {
      stage: "revise",
      version: REVISE_VERSION,
      system: reviseSystem(),
      user: reviseUser({
        snapshot: input.snapshot,
        posting: input.posting,
        draft,
        rendered: renderedText(draft, input.snapshot, input.policy),
        findings: [...requests, ...citationFindings],
        page,
        stageId: reviseStage,
        draftHash: reviseHash,
      }),
      kind: "draft",
      stageId: reviseStage,
      draftHash: reviseHash,
    });
    if (!revised) return budgetStop(base, calls, rawWriter, draft, writerArm, mutations, findings, page, input.snapshot);
    const next = revised.ok ? readDraft(revised.data) : null;
    if (!next) {
      return finish(base, {
        calls,
        rawWriter,
        draft,
        writerArm,
        mutations,
        findings,
        reviewOk: true,
        page,
        blocks: checkStructure(draft, input.snapshot).blocks,
        verdict: "unresolved",
        reason: "The revision did not return a draft.",
        snapshot: input.snapshot,
        verification,
      });
    }
    const held = acceptedDisputes(next, revised.data, findings, input.snapshot);
    const kept = findings.filter((finding) => !held.has(findingKey(finding)));
    const before = draft;
    const focused = focusRevision(before, retainHeadingRecords(before, next, input.snapshot), [
      ...requests,
      ...citationFindings,
    ]);
    const checked = checkStructure(focused.draft, input.snapshot);
    const reviseMutations = [...diffDraft("revise", before, checked.draft), ...checked.mutations];
    if (focused.flags.length > 0) {
      reviseMutations.push({
        stage: "revise",
        reason: "exceeds-scope",
        lineId: focused.flags.map((flag) => flag.lineId).join(","),
        before: focused.flags.map((flag) => flag.proposed).join("\n"),
        after: focused.flags.map((flag) => flag.kept).join("\n"),
      });
    }
    mutations = [...mutations, ...reviseMutations];
    draft = checked.draft;
    page = await input.measure(draft);
    if (contentChanged(reviseMutations)) {
      const verified = await verify(input, calls, before, draft, page, introducedLines(reviseMutations));
      if (!verified.ok) {
        verification = "invalid";
        return finish(base, {
          calls,
          rawWriter,
          draft,
          writerArm,
          mutations,
          findings: kept,
          reviewOk: true,
          page,
          blocks: checkStructure(draft, input.snapshot).blocks,
          verdict: "unresolved",
          reason: verified.reason,
          snapshot: input.snapshot,
          verification,
        });
      }
      if (verified.invalid.length > 0) {
        verification = "invalid";
        base.invalidFindings = verified.invalid;
      } else {
        verification = "valid";
      }
      findings = mergeOpenFindings(kept, verified.findings, before, draft, input.snapshot, input.policy);
    } else {
      findings = kept;
    }
  }

  if (page.overflow || !page.fits) {
    const layoutHash = draftHash(draft);
    const layoutStage = stageIdFor(calls, "layout");
    const laid = await once(input, calls, {
      stage: "layout",
      version: LAYOUT_VERSION,
      system: layoutSystem(),
      user: reviseUser({
        snapshot: input.snapshot,
        posting: input.posting,
        draft,
        rendered: renderedText(draft, input.snapshot, input.policy),
        findings: [],
        page,
        stageId: layoutStage,
        draftHash: layoutHash,
      }),
      kind: "draft",
      stageId: layoutStage,
      draftHash: layoutHash,
    });
    if (!laid) return budgetStop(base, calls, rawWriter, draft, writerArm, mutations, findings, page, input.snapshot);
    const next = laid.ok ? readDraft(laid.data) : null;
    if (!next) {
      return finish(base, {
        calls,
        rawWriter,
        draft,
        writerArm,
        mutations,
        findings,
        reviewOk: true,
        page,
        blocks: checkStructure(draft, input.snapshot).blocks,
        verdict: "unresolved",
        reason: "The layout revision did not return a draft.",
        snapshot: input.snapshot,
        verification,
      });
    }
    const before = draft;
    const focused = focusRevision(before, retainHeadingRecords(before, next, input.snapshot), findings);
    const checked = checkStructure(focused.draft, input.snapshot);
    const layoutMutations = [...diffDraft("layout", before, checked.draft), ...checked.mutations];
    if (focused.flags.length > 0) {
      layoutMutations.push({
        stage: "layout",
        reason: "exceeds-scope",
        lineId: focused.flags.map((flag) => flag.lineId).join(","),
        before: focused.flags.map((flag) => flag.proposed).join("\n"),
        after: focused.flags.map((flag) => flag.kept).join("\n"),
      });
    }
    mutations = [...mutations, ...layoutMutations];
    draft = checked.draft;
    page = await input.measure(draft);
    if (contentChanged(layoutMutations)) {
      const verified = await verify(input, calls, before, draft, page, introducedLines(layoutMutations));
      if (!verified.ok) {
        verification = "invalid";
        return finish(base, {
          calls,
          rawWriter,
          draft,
          writerArm,
          mutations,
          findings,
          reviewOk: true,
          page,
          blocks: checkStructure(draft, input.snapshot).blocks,
          verdict: "unresolved",
          reason: verified.reason,
          snapshot: input.snapshot,
          verification,
        });
      }
      if (verified.invalid.length > 0) {
        verification = "invalid";
        base.invalidFindings = [...base.invalidFindings, ...verified.invalid];
      } else if (verification === "not-run") {
        verification = "valid";
      }
      findings = mergeOpenFindings(findings, verified.findings, before, draft, input.snapshot, input.policy);
    }
  }

  const checked = checkStructure(draft, input.snapshot);
  const open = blockingFindings(findings, input.snapshot);
  if (
    verification === "invalid" ||
    checked.blocks.length > 0 ||
    open.length > 0 ||
    page.overflow ||
    !page.fits ||
    page.textAgrees !== true
  ) {
    return finish(base, {
      calls,
      rawWriter,
      draft,
      writerArm,
      mutations,
      findings,
      reviewOk: true,
      page,
      blocks: checked.blocks,
      verdict: "unresolved",
      reason: unresolvedReason(checked.blocks, open, page, input.snapshot, verification),
      snapshot: input.snapshot,
      verification,
    });
  }

  return finish(base, {
    calls,
    rawWriter,
    draft,
    writerArm,
    mutations,
    findings,
    reviewOk: true,
    page,
    blocks: [],
    verdict: "no blocking findings detected",
    reason: "No blocking findings were detected. This is not a certification that every claim is true.",
    snapshot: input.snapshot,
    verification,
  });
}

async function verify(
  input: EditorialRequest,
  calls: RecordedCall[],
  before: WriterDraft,
  draft: WriterDraft,
  page: PageMeasure,
  introduced: readonly string[],
): Promise<{ ok: true; findings: Finding[]; invalid: Finding[] } | { ok: false; reason: string }> {
  let budgetEnded = false;
  const hash = draftHash(draft);
  for (let attempt = 0; attempt < CALL_BUDGET.verify; attempt += 1) {
    const stageId = stageIdFor(calls, "verify");
    const response = await once(input, calls, {
      stage: "verify",
      version: REVIEWER_VERSION,
      system: reviewerSystem(),
      user: reviewerUser({
        snapshot: input.snapshot,
        posting: input.posting,
        draft,
        rendered: renderedText(draft, input.snapshot, input.policy),
        page,
        stageId,
        draftHash: hash,
        introduced,
      }),
      kind: "review",
      stageId,
      draftHash: hash,
    });
    if (!response) {
      budgetEnded = true;
      break;
    }
    if (!response.ok) continue;
    const review = readReview(response.data);
    if (!review.ok) continue;
    const stamped = stamp(review.findings, stageId, hash);
    const invalid = stamped.filter((finding) => staleFinding(finding, draft, input.snapshot, before));
    const valid = stamped.filter((finding) => !invalid.includes(finding));
    return { ok: true, findings: valid, invalid };
  }
  return {
    ok: false,
    reason: budgetEnded
      ? "The call budget ended before verification."
      : "Verification did not return findings.",
  };
}

async function once(
  input: EditorialRequest,
  calls: RecordedCall[],
  request: StageCall,
): Promise<StageResponse | null> {
  if (calls.length >= CALL_BUDGET.total) return null;
  const response = await input.call(request);
  calls.push({
    stage: request.stage,
    version: request.version,
    ok: response.ok,
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens,
    costUsd: response.costUsd,
    stageId: request.stageId,
    draftHash: request.draftHash,
  });
  return response;
}

function acceptedDisputes(
  draft: WriterDraft,
  data: unknown,
  findings: readonly Finding[],
  snapshot: LibrarySnapshot,
): Set<string> {
  const held = new Set<string>();
  for (const dispute of readDisputes(data)) {
    const line = draftLines(draft).find((item) => item.id === dispute.lineId);
    if (!line) continue;
    const sources = dispute.sourceRefs.flatMap((ref) => {
      if (!line.sourceRefs.includes(ref)) return [];
      for (const entry of snapshot.entries) {
        const bullet = entry.bullets.find((item) => item.ref === ref);
        if (bullet) return [bullet.text];
      }
      return [];
    });
    if (sources.length === 0 || hasUnsupportedNumber(line.text, sources)) continue;
    for (const finding of findings) {
      if (!finding.lineIds.includes(line.id)) continue;
      const claim = finding.claim.trim().toLowerCase();
      const supported = claim.length === 0 || sources.some((source) => source.toLowerCase().includes(claim));
      if (supported) held.add(findingKey(finding));
    }
  }
  return held;
}

function renderedText(draft: WriterDraft, snapshot: LibrarySnapshot, policy: PagePolicy): string {
  try {
    return resumePlainText(draftToContent(draft, snapshot, policy === 1 ? 1 : 2), snapshot);
  } catch {
    return includedLineText(draft).join("\n");
  }
}

function mergeFindings(current: readonly Finding[], extra: readonly Finding[]): Finding[] {
  const seen = new Set(current.map((finding) => finding.claim.replace(/\s+/g, " ").trim().toLowerCase()));
  return [...current, ...extra.filter((finding) => !seen.has(finding.claim.replace(/\s+/g, " ").trim().toLowerCase()))];
}

/** An omission whose claim is already in the assembled resume is not an omission. */
function findingsAgainstRender(findings: readonly Finding[], rendered: string): Finding[] {
  const page = rendered.replace(/\s+/g, " ").trim().toLowerCase();
  return findings.filter((finding) => {
    if (finding.type !== "omission") return true;
    const claim = finding.claim.replace(/\s+/g, " ").trim().toLowerCase();
    if (claim.length < 8) return true;
    return !page.includes(claim);
  });
}

/**
 * A low-priority status finding stays when a later review does not clear it
 * and the line it names did not change.
 */
function carryStatus(
  previous: readonly Finding[],
  next: readonly Finding[],
  before: WriterDraft,
  after: WriterDraft,
  rendered: string,
  snapshot: LibrarySnapshot,
): Finding[] {
  const seen = new Set(next.map((finding) => findingKey(finding)));
  const carried = statusFindings(previous).filter((finding) => {
    if (!quotesCurrentDraft(finding, after, snapshot, before)) return false;
    if (seen.has(findingKey(finding))) return false;
    if (next.some((item) => item.claim === finding.claim && item.support === "supported")) return false;
    if (finding.lineIds.length === 0) return before.headline === after.headline && before.summary === after.summary;
    return finding.lineIds.every((id) => lineUnchanged(before, after, id));
  });
  return findingsAgainstRender([...next, ...carried], rendered);
}

function mergeOpenFindings(
  previous: readonly Finding[],
  verified: readonly Finding[],
  before: WriterDraft,
  after: WriterDraft,
  snapshot: LibrarySnapshot,
  policy: PagePolicy,
): Finding[] {
  const rendered = renderedText(after, snapshot, policy);
  const merged = carryStatus(previous, verified, before, after, rendered, snapshot);
  const seen = new Set(merged.map((finding) => findingKey(finding)));
  const still = previous.filter((finding) => {
    if (seen.has(findingKey(finding))) return false;
    if (verified.some((item) => item.claim === finding.claim && item.support === "supported" && item.action === "keep")) {
      return false;
    }
    return formattingDefectRemains(finding, before, after, snapshot);
  });
  return findingsAgainstRender([...merged, ...still], rendered);
}

function lineUnchanged(before: WriterDraft, after: WriterDraft, id: string): boolean {
  const left = draftLines(before).find((line) => line.id === id);
  const right = draftLines(after).find((line) => line.id === id);
  if (!left || !right) return false;
  return left.text === right.text && left.sourceRefs.join("\n") === right.sourceRefs.join("\n");
}

function diffDraft(stage: string, before: WriterDraft, after: WriterDraft): Mutation[] {
  const previous = new Map(draftLines(before).map((line) => [line.id, line]));
  const next = new Map(draftLines(after).map((line) => [line.id, line]));
  const mutations: Mutation[] = [];
  if (before.headline !== after.headline) {
    mutations.push({ stage, reason: "headline", lineId: "headline", before: before.headline, after: after.headline });
  }
  if (before.summary !== after.summary) {
    mutations.push({ stage, reason: "summary", lineId: "summary", before: before.summary, after: after.summary });
  }
  if (before.skillRefs.join("\n") !== after.skillRefs.join("\n")) {
    mutations.push({
      stage,
      reason: "skills",
      lineId: "skills",
      before: before.skillRefs.join(", "),
      after: after.skillRefs.join(", "),
    });
  }
  const beforeSections = includedRefs(before);
  const afterSections = includedRefs(after);
  if (beforeSections !== afterSections) {
    mutations.push({ stage, reason: "sections", lineId: "sections", before: beforeSections, after: afterSections });
  }
  for (const [id, line] of previous) {
    const updated = next.get(id);
    if (updated === undefined) {
      mutations.push({ stage, reason: "line-removed", lineId: id, before: line.text, after: "" });
    } else if (updated.text !== line.text) {
      mutations.push({ stage, reason: "line-rewritten", lineId: id, before: line.text, after: updated.text });
    } else if (updated.sourceRefs.join("\n") !== line.sourceRefs.join("\n")) {
      mutations.push({
        stage,
        reason: "citation",
        lineId: id,
        before: line.sourceRefs.join(", "),
        after: updated.sourceRefs.join(", "),
      });
    }
  }
  for (const [id, line] of next) {
    if (!previous.has(id)) {
      mutations.push({ stage, reason: "line-added", lineId: id, before: "", after: line.text });
    }
  }
  return mutations;
}

function includedRefs(draft: WriterDraft): string {
  return draft.sections
    .filter((section) => section.included !== false)
    .map((section) => section.ref)
    .join("\n");
}

function unresolvedReason(
  blocks: readonly StructureBlock[],
  findings: readonly Finding[],
  page: PageMeasure,
  snapshot: LibrarySnapshot,
  verification: EditorialReport["verification"],
): string {
  if (verification === "invalid") return "Verification quoted text that is not in the current draft.";
  const kind = blocks[0]?.kind;
  if (kind === "unsupported-number") return "A number in the draft is not in its cited sources.";
  if (kind === "unknown-source") return "A citation does not match a library source.";
  if (kind === "attribution-conflict") return "A bullet cites experience from an unrelated role.";
  if (findings.some((finding) => finding.type === "factual" && finding.support === "uncertain")) {
    return "A factual finding is still uncertain.";
  }
  if (findings.some((finding) => finding.support === "unsupported" && classifyFinding(finding, snapshot) !== "job-fit")) {
    return "An unsupported finding is still open.";
  }
  if (findings.some((finding) => isFormattingDefect(finding, snapshot))) return "An editorial defect is still open.";
  if (findings.length > 0) return "A draft defect is still open.";
  if (page.textAgrees !== true) return "The rendered text was not checked, or it does not contain every included line.";
  if (page.overflow || !page.fits) return "The rendered resume is still over the page policy.";
  return "The result is unresolved.";
}

function contentChanged(mutations: readonly Mutation[]): boolean {
  return mutations.some((item) => item.reason !== "line-id" && item.reason !== "exceeds-scope" && item.before !== item.after);
}

function blockFindings(blocks: readonly StructureBlock[]): Finding[] {
  return blocks
    .filter((block) => block.kind !== "unsupported-number")
    .map((block) => ({
      type: "factual",
      severity: "critical",
      lineIds: block.lineId === "skills" || block.lineId === "headline" || block.lineId === "summary" ? [] : [block.lineId],
      claim: block.detail,
      sourceRefs: [],
      evidence: block.detail,
      explanation:
        block.kind === "unknown-source"
          ? "A source reference does not exist in the library."
          : "This bullet cites a record from a different role.",
      action: "revise",
      support: "unsupported",
    }));
}

function budgetStop(
  base: EditorialResult,
  calls: RecordedCall[],
  rawWriter: WriterDraft,
  draft: WriterDraft,
  writerArm: WriterDraft,
  mutations: Mutation[],
  findings: Finding[],
  page: PageMeasure,
  snapshot: LibrarySnapshot,
): EditorialResult {
  return finish(base, {
    calls,
    rawWriter,
    draft,
    writerArm,
    mutations,
    findings,
    reviewOk: true,
    page,
    blocks: checkStructure(draft, snapshot).blocks,
    verdict: "unresolved",
    reason: "The call budget ended before verification.",
    snapshot,
    verification: "not-run",
  });
}

function findingKey(finding: Finding): string {
  return `${finding.type}:${finding.lineIds.join(",")}:${finding.claim}`;
}

function cloneDraft(draft: WriterDraft): WriterDraft {
  return structuredClone(draft);
}

function emptyResult(): EditorialResult {
  return {
    version: PIPELINE_VERSION,
    verdict: "failed",
    reason: "",
    rawWriter: null,
    checked: null,
    finalDraft: null,
    mutations: [],
    findings: [],
    blocks: [],
    reviewOk: false,
    reviewerFindings: [],
    invalidFindings: [],
    report: { factual: "clear", editorial: "clear", render: "unchecked", verification: "not-run" },
    page: null,
    calls: [],
    callBudget: CALL_BUDGET,
    writerArm: null,
  };
}

function finish(
  base: EditorialResult,
  input: {
    calls: RecordedCall[];
    rawWriter: WriterDraft;
    draft: WriterDraft;
    writerArm: WriterDraft;
    mutations: Mutation[];
    findings: Finding[];
    blocks: StructureBlock[];
    reviewOk: boolean;
    page: PageMeasure;
    verdict: EditorialResult["verdict"];
    reason: string;
    snapshot: LibrarySnapshot;
    verification: EditorialReport["verification"];
  },
): EditorialResult {
  return {
    ...base,
    verdict: input.verdict,
    reason: input.reason,
    rawWriter: input.rawWriter,
    checked: input.writerArm,
    finalDraft: input.draft,
    mutations: input.mutations,
    findings: input.findings,
    blocks: input.blocks,
    reviewOk: input.reviewOk,
    page: input.page,
    calls: input.calls,
    writerArm: input.writerArm,
    report: assess(input.findings, input.page, input.snapshot, input.verification),
  };
}

function assess(
  findings: readonly Finding[],
  page: PageMeasure,
  snapshot: LibrarySnapshot,
  verification: EditorialReport["verification"],
): EditorialReport {
  const factualOpen = findings.filter(
    (finding) =>
      classifyFinding(finding, snapshot) !== "job-fit" &&
      (finding.support === "unsupported" || (finding.type === "factual" && finding.support === "uncertain")),
  );
  let factual: EditorialReport["factual"] = "clear";
  if (factualOpen.some((finding) => finding.support === "unsupported")) factual = "unsupported";
  else if (factualOpen.some((finding) => finding.support === "uncertain")) factual = "uncertain";
  let render: EditorialReport["render"] = "agrees";
  if (page.textAgrees === null) render = "unchecked";
  else if (page.textAgrees === false) render = "mismatch";
  else if (page.overflow || !page.fits) render = "overflow";
  return {
    factual,
    editorial: findings.some((finding) => isFormattingDefect(finding, snapshot)) ? "open" : "clear",
    render,
    verification,
  };
}

export function draftHash(draft: WriterDraft): string {
  return createHash("sha256").update(JSON.stringify(draft)).digest("hex");
}

function stageIdFor(calls: readonly RecordedCall[], stage: StageName): string {
  return `${stage}-${calls.filter((call) => call.stage === stage).length + 1}`;
}

function stamp(findings: readonly Finding[], stageId: string, hash: string): Finding[] {
  return findings.map((finding) => ({ ...finding, stageId, draftHash: hash }));
}

function introducedLines(mutations: readonly Mutation[]): string[] {
  return mutations
    .filter(
      (item) =>
        (item.reason === "summary" || item.reason === "headline" || item.reason === "line-rewritten" || item.reason === "line-added") &&
        item.after.trim().length > 0,
    )
    .map((item) => item.after);
}

export function includedLineText(draft: WriterDraft): string[] {
  const lines = draftLines(draft).map((line) => line.text);
  if (draft.headline.length > 0) lines.unshift(draft.headline);
  if (draft.summary.length > 0) lines.unshift(draft.summary);
  return lines;
}

/** The content the PDF would receive. Tests use this to see that dates were not rewritten. */
export function contentFor(draft: WriterDraft, snapshot: LibrarySnapshot, policy: PagePolicy) {
  const limit = policy === 1 ? 1 : 2;
  return draftToContent(draft, snapshot, limit);
}
