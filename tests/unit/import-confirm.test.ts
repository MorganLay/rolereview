import { describe, expect, it } from "vitest";

import { strings } from "@/copy/strings";
import {
  bulletsBlockingQuickSave,
  firstImportCounts,
  importStepAfterRead,
} from "@/features/import/confirm";
import { postProcessImport, type ExtractedResume } from "@/features/import/extract";
import { ENTRY_LIMITS, PROFILE_LIMITS } from "@/features/library/schemas";
import type { ImportOutput } from "@/lib/ai/prompts/import";

const kinds = strings.library.entries.kinds;

describe("firstImportCounts", () => {
  it("counts included sections in library order, then skills", () => {
    expect(
      firstImportCounts({
        entries: [
          { included: true, kind: "VOLUNTEER" },
          { included: true, kind: "EXPERIENCE" },
          { included: false, kind: "EXPERIENCE" },
          { included: true, kind: "EDUCATION" },
          { included: true, kind: "PROJECT" },
          { included: false, kind: "PROJECT" },
          { included: true, kind: "EXPERIENCE" },
        ],
        skills: [
          { included: true, name: "Figma" },
          { included: false, name: "Hidden" },
          { included: true, name: "   " },
          { included: true, name: "Research" },
        ],
      }),
    ).toEqual([
      { id: "EXPERIENCE", count: 2, label: kinds.EXPERIENCE.title },
      { id: "PROJECT", count: 1, label: kinds.PROJECT.title },
      { id: "EDUCATION", count: 1, label: kinds.EDUCATION.title },
      { id: "VOLUNTEER", count: 1, label: kinds.VOLUNTEER.title },
      { id: "skills", count: 2, label: strings.library.skills.title },
    ]);
  });

  it("omits an empty section", () => {
    expect(
      firstImportCounts({
        entries: [{ included: true, kind: "CERTIFICATION" }],
        skills: [],
      }),
    ).toEqual([
      { id: "CERTIFICATION", count: 1, label: kinds.CERTIFICATION.title },
    ]);
  });
});

describe("bulletsBlockingQuickSave", () => {
  it("asks about a blank bullet and a bullet over 400 characters", () => {
    const long = "a".repeat(401);
    const blocking = bulletsBlockingQuickSave({
      entries: [
        {
          included: true,
          title: " Designer ",
          bullets: [
            { included: true, text: "a".repeat(400) },
            { included: true, text: `  ${long}  ` },
            { included: false, text: "a".repeat(500) },
            { included: true, text: "   " },
          ],
        },
        {
          included: false,
          title: "Skipped",
          bullets: [{ included: true, text: "" }],
        },
      ],
    });

    expect(blocking).toEqual([
      { entryIndex: 0, bulletIndex: 1, title: "Designer", text: `  ${long}  ` },
      { entryIndex: 0, bulletIndex: 3, title: "Designer", text: "   " },
    ]);
  });
});

const warnings = strings.library.import.warnings;

function modelDraft(partial: {
  profile?: Partial<ImportOutput["profile"]>;
  entries?: ImportOutput["entries"];
} = {}): ImportOutput {
  return {
    profile: {
      fullName: null,
      headline: null,
      email: null,
      phone: null,
      location: null,
      links: [],
      summary: null,
      ...partial.profile,
    },
    entries: partial.entries ?? [],
    skills: [],
    warnings: [],
  };
}

function modelEntry(
  partial: Partial<ImportOutput["entries"][number]> = {},
): ImportOutput["entries"][number] {
  return {
    kind: "EXPERIENCE",
    title: "Analyst",
    organization: null,
    location: null,
    startDate: null,
    endDate: null,
    isCurrent: false,
    url: null,
    bullets: ["Kept the books."],
    ...partial,
  };
}

function readDraft(result: ExtractedResume) {
  return {
    entries: result.entries.map((entry) => ({
      included: true,
      title: entry.title,
      bullets: entry.bullets.map((bullet) => ({
        included: true,
        text: bullet.text,
      })),
    })),
    warnings: result.warnings.filter((warning) => warning !== warnings.nothing),
  };
}

describe("importStepAfterRead", () => {
  it("keeps one long bullet on the confirmation", () => {
    const draft = readDraft(
      postProcessImport(
        modelDraft({
          entries: [modelEntry({ bullets: ["a".repeat(401)] })],
        }),
      ),
    );

    expect(bulletsBlockingQuickSave(draft)).toHaveLength(1);
    expect(importStepAfterRead(false, draft)).toBe("confirm");
  });

  it("keeps one blank bullet on the confirmation", () => {
    expect(
      importStepAfterRead(false, {
        entries: [
          {
            included: true,
            title: "Analyst",
            bullets: [{ included: true, text: "   " }],
          },
        ],
        warnings: [],
      }),
    ).toBe("confirm");
  });

  it("opens the review for two bullet problems", () => {
    expect(
      importStepAfterRead(false, {
        entries: [
          {
            included: true,
            title: "Analyst",
            bullets: [
              { included: true, text: "a".repeat(401) },
              { included: true, text: "" },
              { included: false, text: "a".repeat(500) },
            ],
          },
        ],
        warnings: [warnings.name],
      }),
    ).toBe("review");
  });

  it("opens the review for a bad date, a missing title, and a long bullet", () => {
    const result = postProcessImport(
      modelDraft({
        entries: [
          modelEntry({ title: "   ", bullets: ["Lost."] }),
          modelEntry({
            title: "Acme",
            startDate: "Nov 2020",
            bullets: ["a".repeat(401)],
          }),
        ],
      }),
    );

    expect(result.warnings).toEqual(
      expect.arrayContaining([
        warnings.untitled,
        warnings.datesUnclear("Acme"),
      ]),
    );
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.bullets[0]?.long).toBe(true);
    expect(importStepAfterRead(false, readDraft(result))).toBe("review");
  });

  it("opens the review for an unclear date on its own", () => {
    const result = postProcessImport(
      modelDraft({
        entries: [modelEntry({ title: "Acme", startDate: "Nov 2020" })],
      }),
    );

    expect(result.warnings).toContain(warnings.datesUnclear("Acme"));
    expect(importStepAfterRead(false, readDraft(result))).toBe("review");
  });

  it("opens the review when a section had no title", () => {
    const result = postProcessImport(
      modelDraft({
        entries: [
          modelEntry(),
          modelEntry({ title: "   ", bullets: ["Lost."] }),
        ],
      }),
    );

    expect(result.warnings).toContain(warnings.untitled);
    expect(importStepAfterRead(false, readDraft(result))).toBe("review");
  });

  it("opens the review when a title was shortened to fit", () => {
    const result = postProcessImport(
      modelDraft({
        entries: [modelEntry({ title: "T".repeat(ENTRY_LIMITS.title + 1) })],
      }),
    );

    expect(result.warnings).toContain(warnings.title);
    expect(importStepAfterRead(false, readDraft(result))).toBe("review");
  });

  it("stays on the confirmation when the only warning is a shortened name", () => {
    const result = postProcessImport(
      modelDraft({
        profile: { fullName: "N".repeat(PROFILE_LIMITS.fullName + 1) },
        entries: [modelEntry({ bullets: ["a".repeat(401)] })],
      }),
    );

    expect(result.warnings).toContain(warnings.name);
    expect(result.warnings.some((warning) => warning === warnings.title)).toBe(false);
    expect(importStepAfterRead(false, readDraft(result))).toBe("confirm");
  });

  it("opens the review when the library already has content", () => {
    const draft = readDraft(
      postProcessImport(modelDraft({ entries: [modelEntry()] })),
    );

    expect(importStepAfterRead(true, draft)).toBe("review");
  });
});
