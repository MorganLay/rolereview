import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { LibrarySnapshot } from "@/features/library/schemas";
import { formatResumeDateRange } from "@/features/library/dates";
import { strings } from "@/copy/strings";
import { prepareWriterResume, writerRequest } from "@/features/tailor/writer-draft";
import { writerSystem } from "../../benchmarks/editorial/prompts";
import { equalEvidenceInput, loadCase } from "../../benchmarks/lib/load";
import { adaptFixtureResume } from "../../benchmarks/lib/snapshot";
import { measureContent, renderPolicyPdf } from "../../benchmarks/editorial/measure";
import { pdfPlainText } from "../e2e/helpers/pdf-text";
import type { WriterDraft } from "../../benchmarks/editorial/types";

const drafts = JSON.parse(
  readFileSync(path.join(process.cwd(), "benchmarks/editorial/regression/held-out-writers.json"), "utf8"),
) as Record<string, WriterDraft>;

describe("writer-only checks", () => {
  it("keeps the frozen writer instructions and adds omitted context only in the request", () => {
    const snapshot = library();
    const plain = writerRequest({
      snapshot,
      posting: "Analyst",
      policy: "auto",
      savedWording: "none",
      sameRole: "none",
      lineage: "none",
    });
    expect(plain.system).toBe(writerSystem());
    expect(plain.user).not.toMatch(/saved-wording|same-role|lineage/);
    const withContext = writerRequest({
      snapshot,
      posting: "Analyst",
      policy: "auto",
      savedWording: "E1.B1 approved line",
      sameRole: "E1 is the heading for E2",
      lineage: "E3, E4 are iterations of one product. Choose one heading for this job.",
    });
    expect(withContext.system).toBe(plain.system);
    expect(withContext.user).toMatch(/<saved-wording>/);
    expect(withContext.user).toMatch(/<same-role>/);
    expect(withContext.user).toMatch(/<lineage>/);
  });

  it("keeps a distinct credential the heading does not already state", () => {
    const snapshot = library({
      entries: [
        education("E1", "AA in Guidance, Broward College 2018", [
          bullet("E1.B1", "HS Diploma, Northeast HS 2015"),
        ]),
      ],
    });
    const prepared = prepareWriterResume(draft([{ ref: "E1", lines: [] }]), snapshot, 1);
    const entry = prepared.content.entries.find((item) => item.ref === "E1");
    expect(entry?.bullets.find((item) => item.sourceRefs.includes("E1.B1"))?.included).toBe(true);
    expect(prepared.content.review?.some((item) => item.reason === "credential_retained")).toBe(true);
  });

  it("does not print a second date when the heading already states the range", () => {
    const snapshot = library({
      entries: [
        role("E1", "Finance Manager (Jul 2014–Present)", "2014", null, true, [
          bullet("E1.B1", "Own the annual budget."),
        ]),
      ],
    });
    const prepared = prepareWriterResume(
      draft([
        {
          ref: "E1",
          lines: [{ id: "L1", text: "Own the annual budget.", sourceRefs: ["E1.B1"] }],
        },
      ]),
      snapshot,
      1,
    );
    const entry = prepared.content.entries.find((item) => item.ref === "E1");
    expect(entry?.displayStart).toBeNull();
    expect(entry?.displayEnd).toBeNull();
    expect(entry?.displayCurrent).toBe(false);
    expect(prepared.content.review?.some((item) => item.reason === "date_already_in_title")).toBe(true);
  });

  it("closes a dangling parenthesis without adding a date", () => {
    const snapshot = library({
      entries: [education("E1", "High School Diploma, Example School (2010", [])],
    });
    const prepared = prepareWriterResume(draft([{ ref: "E1", lines: [] }]), snapshot, 1);
    expect(prepared.content.entries[0]?.displayTitle).toBe("High School Diploma, Example School (2010)");
    expect(prepared.content.review?.some((item) => item.reason === "heading_closed")).toBe(true);
  });

  it("leaves a heading echo off and reports a skill assigned to a role", () => {
    const snapshot = library({
      skills: [{ ref: "S1", id: "skill-1", name: "recruitment", category: null }],
      entries: [
        role(
          "E1",
          "BBA in Management, University of Turabo (2014)",
          null,
          null,
          false,
          [],
        ),
        {
          ...role(
            "E2",
            "HR Manager (2014); Store Manager (2010–2014); expertise in HR and finance",
            null,
            null,
            false,
            [],
          ),
          kind: "EXPERIENCE",
        },
      ],
    });
    const prepared = prepareWriterResume(
      draft([
        {
          ref: "E1",
          lines: [
            {
              id: "L4",
              text: "BBA in Management, University of Turabo (2014).",
              sourceRefs: ["E1"],
            },
          ],
        },
        {
          ref: "E2",
          lines: [
            {
              id: "L1",
              text: "Served as HR Manager (2014), with expertise in recruitment and payroll.",
              sourceRefs: ["E2"],
            },
          ],
        },
      ]),
      snapshot,
      1,
    );
    const degree = prepared.content.entries.find((item) => item.ref === "E1");
    expect(degree?.bullets.find((item) => item.id === "L4")?.included).toBe(false);
    expect(prepared.content.review?.some((item) => item.reason === "repeated_heading")).toBe(true);
    expect(prepared.content.review?.some((item) => item.reason === "skill_not_in_role")).toBe(true);
    expect(prepared.content.review?.some((item) => item.reason === "unknown_source")).toBe(true);
    const duty = prepared.content.entries
      .find((item) => item.ref === "E2")
      ?.bullets.find((item) => item.id === "L1");
    expect(duty?.included).toBe(true);
  });

  it("keeps two lines that cite the same source", () => {
    const snapshot = library({
      entries: [role("E1", "Analyst", "2020", "2022", false, [bullet("E1.B1", "Built the monthly report and the forecast.")])],
    });
    const prepared = prepareWriterResume(
      draft([
        {
          ref: "E1",
          lines: [
            { id: "L1", text: "Built the monthly report.", sourceRefs: ["E1.B1"] },
            { id: "L2", text: "Built the forecast.", sourceRefs: ["E1.B1"] },
          ],
        },
      ]),
      snapshot,
      1,
    );
    const included = prepared.content.entries[0]?.bullets.filter((item) => item.included) ?? [];
    expect(included).toHaveLength(2);
  });
});

describe("held-out writer drafts", () => {
  it("applies the same checks to every frozen draft", () => {
    for (const [id, writer] of Object.entries(drafts)) {
      const testCase = loadCase(id);
      expect(testCase, id).toBeTruthy();
      if (!testCase) continue;
      const snapshot = adaptFixtureResume(equalEvidenceInput(testCase).resume).snapshot;
      const prepared = prepareWriterResume(writer, snapshot, 2);
      for (const source of snapshot.entries) {
        const saved = prepared.content.entries.find((item) => item.ref === source.ref);
        if (!saved?.included) continue;
        if ((source.title.match(/\(/g)?.length ?? 0) === (source.title.match(/\)/g)?.length ?? 0) + 1) {
          expect(saved.displayTitle?.endsWith(")")).toBe(true);
        }
        const range = formatResumeDateRange(
          source.startDate,
          source.endDate,
          source.isCurrent,
          strings.library.entries.present,
        );
        if (range && titleHasRange(source.title, source.startDate, source.endDate, source.isCurrent)) {
          expect(saved.displayStart).toBeNull();
        }
      }
      expect(prepared.content.entries.every((entry) => entry.entryId)).toBe(true);
    }
  });

  it("keeps P004's rendered lines and reports the other four causes", async () => {
    const diploma = preparedCase("P015-J039");
    const education = diploma.content.entries.find((item) => item.kind === "EDUCATION" && item.included);
    expect(education?.bullets.some((item) => item.included && /diploma/i.test(item.text))).toBe(true);

    const school = preparedCase("P009-J026");
    expect(school.content.review?.some((item) => item.reason === "heading_closed")).toBe(true);

    const dated = preparedCase("P007-J021");
    expect(dated.content.review?.some((item) => item.reason === "date_already_in_title")).toBe(true);

    const skills = preparedCase("P018-J033");
    expect(skills.content.review?.some((item) => item.reason === "skill_not_in_role")).toBe(true);
    expect(skills.content.review?.some((item) => item.reason === "repeated_heading")).toBe(true);

    const renderCase = preparedCase("P004-J011");
    const measured = await measureContent(
      renderCase.content,
      renderCase.snapshot,
      "auto",
      renderCase.draft.sections.flatMap((section) => section.lines.map((line) => line.text)),
      pdfPlainText,
    );
    const pdf = await renderPolicyPdf(renderCase.content, renderCase.snapshot, "auto");
    expect(pdf?.pages).toBe(1);
    expect(measured.textAgrees).toBe(true);
  });
});

function preparedCase(id: string) {
  const testCase = loadCase(id);
  if (!testCase) throw new Error(id);
  const snapshot = adaptFixtureResume(equalEvidenceInput(testCase).resume).snapshot;
  const writer = drafts[id];
  if (!writer) throw new Error(id);
  return { ...prepareWriterResume(writer, snapshot, 2), snapshot };
}

function titleHasRange(
  title: string,
  start: string | null,
  end: string | null,
  isCurrent: boolean,
): boolean {
  const folded = title.toLowerCase();
  const year = start?.slice(0, 4);
  if (!year || !folded.includes(year)) return false;
  if (isCurrent) return /present|current/.test(folded);
  const endYear = end?.slice(0, 4);
  return endYear ? folded.includes(endYear) : false;
}

function draft(sections: WriterDraft["sections"]): WriterDraft {
  return { headline: "Headline", summary: "Summary", sections, skillRefs: [] };
}

function library(partial: Partial<LibrarySnapshot> = {}): LibrarySnapshot {
  return {
    takenAt: "2026-11-12T00:00:00.000Z",
    profile: {
      fullName: "Example Person",
      headline: null,
      email: "",
      phone: null,
      location: null,
      links: [],
      summary: null,
    },
    entries: [],
    skills: [],
    ...partial,
  };
}

function role(
  ref: string,
  title: string,
  startDate: string | null,
  endDate: string | null,
  isCurrent: boolean,
  bullets: LibrarySnapshot["entries"][number]["bullets"],
): LibrarySnapshot["entries"][number] {
  return {
    ref,
    id: `id-${ref}`,
    kind: "EXPERIENCE",
    title,
    organization: null,
    location: null,
    startDate,
    endDate,
    isCurrent,
    url: null,
    bullets,
  };
}

function education(
  ref: string,
  title: string,
  bullets: LibrarySnapshot["entries"][number]["bullets"],
): LibrarySnapshot["entries"][number] {
  return { ...role(ref, title, null, null, false, bullets), kind: "EDUCATION" };
}

function bullet(ref: string, text: string): LibrarySnapshot["entries"][number]["bullets"][number] {
  return { ref, id: `id-${ref}`, text };
}
