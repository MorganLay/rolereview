import { describe, expect, it } from "vitest";

import type { LibrarySnapshot } from "@/features/library/schemas";
import { tailoringOverview } from "@/features/tailor/overview";
import type { ResumeContent } from "@/features/tailor/schemas";
import {
  applyWordingChoice,
  AUTOMATIC_WORDING_WHY,
  AUTOMATIC_WORDING_WITH_APPROVED_WHY,
  blankWordingChoice,
  MANUAL_WORDING_WHY,
  wordingWhy,
  type ChosenLine,
} from "@/features/tailor/wording-choice";

const snapshot: LibrarySnapshot = {
  takenAt: "2026-12-03T00:00:00.000Z",
  profile: {
    fullName: "Morgan Example",
    headline: "Developer",
    email: "morgan@example.com",
    phone: null,
    location: null,
    links: [],
    summary: "Library summary.",
  },
  entries: [
    {
      ref: "E1",
      id: "entry-1",
      kind: "EXPERIENCE",
      title: "Developer",
      organization: "Northwind",
      location: null,
      startDate: "2020-01",
      endDate: null,
      isCurrent: true,
      url: null,
      bullets: [
        { ref: "E1.B1", id: "bullet-1", text: "Shipped the booking site." },
        { ref: "E1.B2", id: "bullet-2", text: "Left this bullet off." },
      ],
    },
  ],
  skills: [],
};

function content(overrides: Partial<ResumeContent> = {}): ResumeContent {
  return {
    schemaVersion: 1,
    summary: { text: "Draft summary.", included: true },
    headline: "Draft headline",
    entries: [
      {
        ref: "E1",
        kind: "EXPERIENCE",
        included: true,
        entryId: "entry-1",
        bullets: [
          {
            id: "line-1",
            text: "Shipped the booking site.",
            included: true,
            sourceRefs: ["E1.B1"],
            sourceIds: ["bullet-1"],
            reverted: false,
            edited: false,
            originalText: "Shipped the booking site.",
            suggestion: null,
            suggestionNote: null,
            changeWhat: null,
            requirementIds: [],
          },
          {
            id: "line-combined",
            text: "Shipped the booking site and left this bullet off.",
            included: true,
            sourceRefs: ["E1.B1", "E1.B2"],
            sourceIds: ["bullet-1", "bullet-2"],
            reverted: false,
            edited: false,
            originalText: null,
            suggestion: null,
            suggestionNote: null,
            changeWhat: null,
            requirementIds: [],
          },
        ],
      },
    ],
    skills: [],
    ...overrides,
  };
}

describe("wording choice", () => {
  it("leaves the draft alone when nothing was chosen", () => {
    const draft = content();
    expect(applyWordingChoice(draft, snapshot, [])).toBe(draft);
  });

  it("replaces a headline, a summary, and a sole-source bullet", () => {
    const next = applyWordingChoice(content(), snapshot, [
      line("HEADLINE", "Approved headline"),
      line("SUMMARY", "Approved summary."),
      line("BULLET", "Approved booking line.", "bullet-1"),
    ]);
    expect(next.headline).toBe("Approved headline");
    expect(next.summary).toEqual({ text: "Approved summary.", included: true });
    expect(next.entries[0]?.bullets[0]?.text).toBe("Approved booking line.");
    expect(next.entries[0]?.bullets[1]?.text).toContain("left this bullet off");
  });

  it("adds a chosen bullet the draft left off and turns that entry on", () => {
    const draft = content();
    draft.entries[0]!.included = false;
    draft.entries[0]!.userExcluded = true;
    draft.entries[0]!.bullets = draft.entries[0]!.bullets.filter((bullet) => bullet.id === "line-combined");
    const next = applyWordingChoice(draft, snapshot, [
      line("BULLET", "Approved second line.", "bullet-2"),
    ]);
    const entry = next.entries[0];
    expect(entry?.included).toBe(true);
    expect(entry?.userExcluded).toBeUndefined();
    expect(entry?.bullets.map((bullet) => bullet.text)).toContain("Approved second line.");
    expect(entry?.bullets.find((bullet) => bullet.sourceIds?.length === 2)?.text).toContain(
      "left this bullet off",
    );
  });

  it("does not replace a line that cites two library bullets", () => {
    const next = applyWordingChoice(content(), snapshot, [
      line("BULLET", "Approved second line.", "bullet-2"),
    ]);
    const combined = next.entries[0]?.bullets.find((bullet) => bullet.id === "line-combined");
    expect(combined?.text).toBe("Shipped the booking site and left this bullet off.");
  });

  it("adds the library entry when the draft omitted it", () => {
    const draft = content({ entries: [] });
    const next = applyWordingChoice(draft, snapshot, [
      line("BULLET", "Approved booking line.", "bullet-1"),
    ]);
    expect(next.entries).toHaveLength(1);
    expect(next.entries[0]).toMatchObject({
      ref: "E1",
      entryId: "entry-1",
      included: true,
      displayTitle: "Developer",
    });
    expect(next.entries[0]?.bullets[0]?.text).toBe("Approved booking line.");
  });

  it("uses a different automatic sentence when an approved line exists", () => {
    expect(wordingWhy(null, false)).toBe(AUTOMATIC_WORDING_WHY);
    expect(wordingWhy(null, true)).toBe(AUTOMATIC_WORDING_WITH_APPROVED_WHY);
    expect(
      wordingWhy({ headlineId: "h1", summaryId: null, bullets: [] }, true),
    ).toBe(MANUAL_WORDING_WHY);
  });

  it("treats a choice with nothing selected as automatic", () => {
    expect(blankWordingChoice({ headlineId: null, summaryId: null, bullets: [] })).toBeNull();
  });

  it("puts the recorded sentence first in the overview", () => {
    const overview = tailoringOverview({
      jobTitle: "Developer",
      content: content(),
      snapshot,
      requirements: [],
      wordingWhy: AUTOMATIC_WORDING_WHY,
    });
    expect(overview.strategy.startsWith(AUTOMATIC_WORDING_WHY)).toBe(true);
  });
});

function line(kind: ChosenLine["kind"], text: string, bulletId: string | null = null): ChosenLine {
  return { id: `${kind}-id`, kind, bulletId, text };
}
