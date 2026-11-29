/**
 * Page measurement that does not remove lines.
 * Spacing may tighten. Production settlePageLength is not called.
 */

import type { LibrarySnapshot } from "@/features/library/schemas";
import type { ResumeContent } from "@/features/tailor/schemas";
import { resumePdfModel, resumeRenderedLines } from "@/lib/pdf/model";
import { linesAfterFirstPage } from "@/lib/pdf/overflow";
import { pdfPageCount } from "@/lib/pdf/pages";
import { ONE_PAGE_FIT_STEPS, renderFitLayout, type FitLayout } from "@/lib/pdf/render";

import { canonicalHeading, isDirectHeading } from "../lib/plain-resume";
import type { PageMeasure, PagePolicy } from "./types";

const REGULAR: FitLayout = {
  step: "regular",
  spacing: "regular",
  type: "regular",
  groupLinks: false,
};

export function renderedTextAgrees(lines: readonly string[], pdfText: string | null): boolean | null {
  const missing = missingRenderedLines(lines, pdfText);
  if (missing === null) return null;
  return missing.length === 0;
}

/** Lines that are not in the painted page. Null when the page was not read. */
export function missingRenderedLines(lines: readonly string[], pdfText: string | null): string[] | null {
  if (pdfText === null) return null;
  const page = forComparison(pdfText);
  return lines.filter((line) => !lineAppears(line, page));
}

/**
 * A heading the template renames, such as PROFESSIONAL SUMMARY to Summary.
 * The substitute is accepted only for a heading line. A missing sentence stays missing.
 */
function lineAppears(line: string, page: string): boolean {
  const expected = forComparison(line);
  if (expected.length === 0) return true;
  if (page.includes(expected)) return true;
  if (!isDirectHeading(line)) return false;
  const rendered = canonicalHeading(line);
  if (!rendered) return false;
  const substitute = forComparison(rendered);
  if (substitute === expected) return false;
  return page.includes(substitute);
}

export async function measureContent(
  content: ResumeContent,
  snapshot: LibrarySnapshot,
  policy: PagePolicy,
  lines: readonly string[],
  pdfText: (pdf: Uint8Array) => string | null,
): Promise<PageMeasure> {
  const ceilingLayouts = layoutsFor(policy);
  let chosen: { pages: number; extraLines: number; spacing: PageMeasure["spacing"] } | null = null;
  let pdf: Uint8Array | null = null;
  for (const layout of ceilingLayouts) {
    try {
      const bytes = await renderFitLayout(resumePdfModel(content, snapshot), "classic", layout);
      const pages = pdfPageCount(bytes);
      chosen = {
        pages,
        extraLines: pages <= 1 ? 0 : linesAfterFirstPage(bytes),
        spacing: layout.step,
      };
      pdf = bytes;
      if (policy === 2 && pages <= 2) break;
      if (pages <= 1) break;
    } catch {
      return unmeasured(lines);
    }
  }
  if (!chosen || !pdf) return unmeasured(lines);
  const text = pdfText(pdf);
  const overflow = policy === 1 ? chosen.pages > 1 : chosen.pages > 2;
  const expected = [...lines, ...resumeRenderedLines(resumePdfModel(content, snapshot))].filter(
    (line) => line.trim().length > 0,
  );
  const missing = missingRenderedLines(expected, text);
  return {
    pages: chosen.pages,
    extraLines: chosen.extraLines,
    fits: chosen.pages > 0 && !overflow,
    spacing: chosen.spacing,
    overflow,
    pdfText: text,
    textAgrees: missing === null ? null : missing.length === 0,
    missingLines: missing ?? [],
  };
}

/** The PDF bytes for a blind packet. Spacing may tighten. Lines are not removed. */
export async function renderPolicyPdf(
  content: ResumeContent,
  snapshot: LibrarySnapshot,
  policy: PagePolicy,
): Promise<{ pdf: Uint8Array; pages: number } | null> {
  const layouts = layoutsFor(policy);
  let chosen: { pdf: Uint8Array; pages: number } | null = null;
  for (const layout of layouts) {
    try {
      const bytes = await renderFitLayout(resumePdfModel(content, snapshot), "classic", layout);
      const pages = pdfPageCount(bytes);
      chosen = { pdf: bytes, pages };
      if (policy === 2 && pages <= 2) return chosen;
      if (pages <= 1) return chosen;
    } catch {
      return chosen;
    }
  }
  return chosen;
}

function layoutsFor(policy: PagePolicy): FitLayout[] {
  if (policy === 2) return [REGULAR];
  if (policy === 1) return [REGULAR, ...ONE_PAGE_FIT_STEPS];
  return [REGULAR, ...ONE_PAGE_FIT_STEPS.slice(0, 2)];
}

function unmeasured(lines: readonly string[]): PageMeasure {
  return {
    pages: null,
    extraLines: 0,
    fits: false,
    spacing: "unmeasured",
    overflow: false,
    pdfText: null,
    textAgrees: lines.length === 0 ? true : null,
    missingLines: [],
  };
}

/**
 * Comparison form. Leading list markers and whitespace differences are
 * presentation. A minus attached to a number stays, so -8% does not match 8%.
 */
function forComparison(value: string): string {
  const collapsed = value
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return collapsed.replace(/^(?:[•·∙▪◦]\s+)+/, "").replace(/^(?:[-–—]\s+(?=\D))+/, "");
}
