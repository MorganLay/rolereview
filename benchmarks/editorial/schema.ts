import { z } from "zod";

import type { Finding, WriterDraft } from "./types";

export const DraftSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  sections: z.array(
    z.object({
      ref: z.string(),
      lines: z.array(
        z.object({
          id: z.string(),
          text: z.string(),
          sourceRefs: z.array(z.string()),
        }),
      ),
    }),
  ),
  skillRefs: z.array(z.string()),
});

export const ReviewSchema = z.object({
  findings: z.array(
    z.object({
      type: z.enum(["factual", "omission", "editorial"]),
      severity: z.enum(["critical", "important", "note"]),
      lineIds: z.array(z.string()),
      claim: z.string(),
      sourceRefs: z.array(z.string()),
      evidence: z.string(),
      explanation: z.string(),
      action: z.enum(["revise", "omit", "keep", "uncertain"]),
      support: z.enum(["supported", "unsupported", "uncertain"]),
    }),
  ),
});

export function readDraft(data: unknown): WriterDraft | null {
  const checked = DraftSchema.safeParse(data);
  if (!checked.success) return null;
  const rawSections = Array.isArray((data as { sections?: unknown }).sections)
    ? (data as { sections: unknown[] }).sections
    : [];
  return {
    headline: checked.data.headline,
    summary: checked.data.summary,
    sections: checked.data.sections.map((section, index) => ({
      ref: section.ref.trim(),
      included: includedFlag(rawSections[index]),
      lines: section.lines.map((line) => ({
        id: line.id.trim(),
        text: line.text.replace(/\s+/g, " ").trim(),
        sourceRefs: line.sourceRefs.map((ref) => ref.trim()).filter((ref) => ref.length > 0),
      })),
    })),
    skillRefs: checked.data.skillRefs.map((ref) => ref.trim()).filter((ref) => ref.length > 0),
  };
}

/** A section in the draft is included unless it says otherwise. */
function includedFlag(section: unknown): boolean {
  if (!section || typeof section !== "object" || !("included" in section)) return true;
  return (section as { included?: unknown }).included !== false;
}

/**
 * A missing findings field is a failed review. It is not an empty list.
 */
export function readReview(data: unknown): { ok: true; findings: Finding[] } | { ok: false; code: "missing" | "invalid" } {
  if (!data || typeof data !== "object" || !("findings" in data)) return { ok: false, code: "missing" };
  const checked = ReviewSchema.safeParse(data);
  if (!checked.success) return { ok: false, code: "invalid" };
  return { ok: true, findings: checked.data.findings };
}

export function readDisputes(
  data: unknown,
): { lineId: string; sourceRefs: string[]; explanation: string }[] {
  if (!data || typeof data !== "object" || !("disputes" in data)) return [];
  const value = (data as { disputes?: unknown }).disputes;
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as { lineId?: unknown; sourceRefs?: unknown; explanation?: unknown };
    if (typeof row.lineId !== "string" || !Array.isArray(row.sourceRefs)) return [];
    const sourceRefs = row.sourceRefs.filter((ref): ref is string => typeof ref === "string" && ref.trim().length > 0);
    if (sourceRefs.length === 0) return [];
    return [
      {
        lineId: row.lineId.trim(),
        sourceRefs,
        explanation: typeof row.explanation === "string" ? row.explanation : "",
      },
    ];
  });
}

/**
 * Findings worth another model call. A note does not spend a revision by itself.
 */
export function actionableFindings(findings: readonly Finding[]): Finding[] {
  return findings.filter(
    (finding) =>
      finding.support === "unsupported" &&
      (finding.action === "revise" || finding.action === "omit") &&
      finding.severity !== "note",
  );
}

/**
 * Findings that keep the result unresolved even when they do not spend another call.
 * An unsupported claim of any priority stays. So does an unresolved factual uncertainty.
 */
export function statusFindings(findings: readonly Finding[]): Finding[] {
  return findings.filter(
    (finding) => finding.support === "unsupported" || (finding.type === "factual" && finding.support === "uncertain"),
  );
}
