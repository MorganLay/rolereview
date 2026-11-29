/**
 * Versioned prompts. The posting is relevance context, not candidate evidence.
 * These strings are not shown gold answers, must-keep lists, or defect labels.
 */

import type { LibrarySnapshot } from "@/features/library/schemas";
import { libraryPromptText } from "@/features/library/serialize";
import { LIBRARY_TOKEN_BUDGET, inspectLibrary, type LibraryReport } from "../model-led/library";

import type { Finding, PageMeasure, PagePolicy, WriterDraft } from "./types";
import { LAYOUT_VERSION, REVIEWER_VERSION, REVISE_VERSION, WRITER_VERSION } from "./versions";

const PAGE_POLICY: Record<PagePolicy, string> = {
  auto: "Automatic length: one page when the evidence fits, two pages as the maximum. Two pages is not a quota.",
  1: "Maximum length: one page.",
  2: "Maximum length: two pages. Do not pad a short career to fill two pages.",
};

export function libraryForWriter(snapshot: LibrarySnapshot): { text: string; report: LibraryReport } {
  const text = libraryPromptText(snapshot);
  return { text, report: inspectLibrary(text, snapshot) };
}

export function writerSystem(): string {
  return `${WRITER_VERSION}
You write one finished resume for a job application.
The library is the only evidence of what the candidate did. The posting says what the employer wants. It is not evidence that the candidate did that work.
Select the relevant roles, give stronger roles more lines, and leave the rest off.
A section is included on its own, whether or not it has descriptive bullets. An education record or a credential can be included with an empty lines array. The heading is the record. Do not add a bullet that only repeats that heading. To leave that record off, set included to false. Deleting its bullets does not remove the heading.
Write the summary and the bullets. Keep source refs on every line. A line may cite several bullets from the same role, or split one rich bullet into distinct accomplishments.
Use the library's own sentence when it is already clear. Do not invent a tool, metric, employer, date, credential, or seniority.
A plausible connection between the posting and the library is not a fact. State it only when the library states it. If the library is silent, leave the claim out. Silence does not prove the candidate lacks the experience.
Assisted is not led. Familiarity is not hands-on use. Coursework is not the job. A prototype is not a deployed product. A team result is not a personal result unless the library says so.
Do not force the same number of bullets on every role, a metric in every line, or a software skill list on an unrelated occupation.
Dates stay as written in the library. Do not add a month the library does not have.
An empty summary is allowed when the page does not need one.
Return JSON with headline, summary, sections (ref, included, and lines of id, text, sourceRefs), and skillRefs.
Line ids must be unique. Use L1, L2, and so on.`;
}

export function writerUser(snapshot: LibrarySnapshot, posting: string, policy: PagePolicy): string {
  const library = libraryForWriter(snapshot);
  return `<library>\n${library.text}\n</library>\n\n<posting>\n${posting}\n</posting>\n\n<page>\n${PAGE_POLICY[policy]}\n</page>`;
}

export function reviewerSystem(): string {
  return `${REVIEWER_VERSION}
You review a resume. You do not rewrite it.
The library is the evidence. The posting is only the employer's request.
The assembled resume text is what a reader sees, including headings, dates, credentials, and skills. Judge an omission against that text. A heading that appears there is present even when it has no bullet.
A plausible connection is not an established fact. If the resume states it and the library does not, the claim is unsupported. Absence from the library does not establish that the candidate lacks the experience.
Separate three kinds of finding. A draft defect is something the library can correct: an unsupported statement, a date written as a stored year and month, or distinct credentials crowded onto one line. Use revise or omit only for that kind. A factual uncertainty the library does not settle needs the user: set action to uncertain and do not ask for a rewrite. A job-fit gap is a posting requirement with no library evidence: report the omission and do not ask for a rewrite.
An uncertain claim may use revise only when the cited library text supports a narrower sentence. Do not ask to revise a year count the library dates already allow.
Whether the duties in a sentence cover the whole period is a separate question. Judge that scope from the cited roles. A year count the dates allow is not a reason to change those duties.
Report findings. A missing library fact is not a defect unless this application needs it.
Each finding has type (factual, omission, or editorial), severity (critical, important, or note), lineIds, claim, sourceRefs, evidence, explanation, action (revise, omit, keep, or uncertain), and support (supported, unsupported, or uncertain).
Supported paraphrases and ordinary abbreviations are supported, not invented.
Use uncertain when the library does not say who owns the result.
Quote the draft only where those words appear in the target you are judging. A factual finding uses a contiguous excerpt of that line or summary. An ellipsis must not join clauses that change who did what. A sentence that is not in that target is not a finding about it. When the request marks lines as new, judge those words against the library. A finding about a line that is still wrong stays, even when another line changed. Do not repeat a finding about wording the draft no longer contains.
Return JSON with a findings array. An empty array means you found nothing to change.`;
}

export function reviewerUser(input: {
  snapshot: LibrarySnapshot;
  posting: string;
  draft: WriterDraft;
  rendered: string;
  page: PageMeasure | null;
  stageId?: string;
  draftHash?: string;
  /** Wording this revision introduced. Verification judges this text. The replaced sentence is not included. */
  introduced?: readonly string[];
}): string {
  const library = libraryForWriter(input.snapshot);
  const page = input.page
    ? `Pages: ${input.page.pages ?? "unmeasured"}. Overflow: ${input.page.overflow ? "yes" : "no"}. Spacing: ${input.page.spacing}.`
    : "The page has not been measured.";
  const trace =
    input.stageId && input.draftHash
      ? `<stage id="${input.stageId}" draft="${input.draftHash}" />\n\n`
      : "";
  const introduced =
    input.introduced && input.introduced.length > 0
      ? `<introduced>\nThese lines are new on this draft. Judge them against the library. Do not report a sentence that is not in the draft above.\n${input.introduced.join("\n")}\n</introduced>\n\n`
      : "";
  return `${trace}<library>\n${library.text}\n</library>\n\n<posting>\n${input.posting}\n</posting>\n\n<rendered>\n${input.rendered}\n</rendered>\n\n<draft>\n${JSON.stringify(input.draft)}\n</draft>\n\n${introduced}<layout>\n${page}\n</layout>`;
}

/** A request rebuilt after the call. It is not the payload that was sent. */
export function reconstructedRequest(input: Parameters<typeof reviewerUser>[0]): {
  source: "reconstructed";
  user: string;
  note: string;
} {
  return {
    source: "reconstructed",
    user: reviewerUser(input),
    note: "Rebuilt from the saved draft after the call. This is not the stored request payload.",
  };
}

export function reviseSystem(): string {
  return `${REVISE_VERSION}
You are revising a resume you can see, against specific review findings.
The library is the evidence. The posting is not evidence of the candidate's work.
The assembled text shows the headings a reader sees. An education record or a credential with no bullet is still on the resume while included is true.
A plausible connection is not a fact. Do not add it. Silence in the library is not proof the candidate lacks the experience.
Change the lines the findings name. Keep the other lines and their ids.
Narrow an overstated sentence to the cited library text. Do not shorten a period the library dates already support. Write a date as a reader would see it, not as a stored year and month. When distinct credentials share one line, split them without dropping a credential the cited text states.
Do not add a supported fact the finding does not ask for. Adding it requires an editorial reason in that finding. A true detail in the library is not that reason by itself. A change outside that reason is discarded and the previous line is kept.
You may dispute a finding only by citing library source refs that support the existing claim. A dispute without those refs is ignored.
Do not add a fact the library does not contain.
Set included to false to remove an education record or a credential. Removing its bullets leaves the heading.
Return the full resume JSON in the same shape, plus disputes: an array of { lineId, sourceRefs, explanation }.`;
}

export function reviseUser(input: {
  snapshot: LibrarySnapshot;
  posting: string;
  draft: WriterDraft;
  rendered: string;
  findings: Finding[];
  page: PageMeasure | null;
  stageId?: string;
  draftHash?: string;
}): string {
  const library = libraryForWriter(input.snapshot);
  const layout = input.page
    ? `Measured pages ${input.page.pages ?? "unknown"}. Extra lines on a later page: ${input.page.extraLines}. Fits: ${input.page.fits ? "yes" : "no"}.`
    : "No page measurement.";
  const trace =
    input.stageId && input.draftHash ? `<stage id="${input.stageId}" draft="${input.draftHash}" />\n\n` : "";
  return `${trace}<library>\n${library.text}\n</library>\n\n<posting>\n${input.posting}\n</posting>\n\n<rendered>\n${input.rendered}\n</rendered>\n\n<draft>\n${JSON.stringify(input.draft)}\n</draft>\n\n<findings>\n${JSON.stringify(input.findings)}\n</findings>\n\n<layout>\n${layout}\n</layout>`;
}

export function layoutSystem(): string {
  return `${LAYOUT_VERSION}
The rendered resume does not fit the page policy.
Shorten wording and remove repetition first. Then you may leave off a lower-value line.
Do not drop a licence, a required credential, or the strongest relevant accomplishment merely to keep a unique number or a tool name.
Do not guess the page count from word count. Use the measurement you are given.
Return the full resume JSON. Keep line ids for the lines that stay.`;
}

export { LIBRARY_TOKEN_BUDGET };
