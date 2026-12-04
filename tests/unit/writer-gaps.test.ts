import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { LibrarySnapshot } from "@/features/library/schemas";
import { applyWriterMeasurement, prepareWriterResume } from "@/features/tailor/writer-draft";
import { tailoringOverview } from "@/features/tailor/overview";
import type { WriterDraft } from "../../benchmarks/editorial/types";
import { equalEvidenceInput, loadCase } from "../../benchmarks/lib/load";
import { adaptFixtureResume } from "../../benchmarks/lib/snapshot";

describe("writer tailoring gaps", () => {
  it("names the food-plant summary and leaves the wording in place", () => {
    const testCase = loadCase("P001-J001");
    if (!testCase) throw new Error("P001-J001");
    const snapshot = adaptFixtureResume(equalEvidenceInput(testCase).resume).snapshot;
    const saved = JSON.parse(
      readFileSync(path.join(process.cwd(), "benchmarks/editorial/fixtures/p001-saved-drafts.json"), "utf8"),
    ) as { writerArm: WriterDraft };
    const before = saved.writerArm.summary;
    const prepared = prepareWriterResume(saved.writerArm, snapshot, 2, "Data center electrical engineer");
    expect(prepared.content.summary.text).toBe(before);
    expect(prepared.content.review?.some((item) => item.reason === "unsupported_action" && item.ref === "summary")).toBe(
      true,
    );
    const overview = overviewOf(prepared.content, snapshot);
    const note = overview.decisions.find((item) => item.body.includes("states an action the cited text does not"));
    expect(note?.body).toMatch(/installing/i);
    expect(note?.heading).toBe("Claim not confirmed");
  });

  it("leaves a paraphrase that keeps the same action unnamed", () => {
    const snapshot = library([
      role("E1", "Site delivery", ["Led design for a 39kton food plant in Gamharia."]),
    ]);
    const prepared = prepareWriterResume(
      draft({
        summary: "Led design for a 39kton food plant in Gamharia.",
        sections: [
          {
            ref: "E1",
            lines: [
              {
                id: "L1",
                text: "Directed the design of a 39kton food plant in Gamharia.",
                sourceRefs: ["E1.B1"],
              },
            ],
          },
        ],
      }),
      snapshot,
      1,
      "Food plant design",
    );
    expect(prepared.content.review?.some((item) => item.reason === "unsupported_action")).toBe(false);
    expect(prepared.content.entries[0]?.bullets[0]?.text).toBe(
      "Directed the design of a 39kton food plant in Gamharia.",
    );
  });

  it("names an installed food plant when the cited line is design, and keeps the line", () => {
    const snapshot = library([
      role("E1", "Site delivery", ["Led design for a 39kton food plant in Gamharia."]),
    ]);
    const text = "Installed and commissioned the 39kton food plant.";
    const prepared = prepareWriterResume(
      draft({
        summary: "Site delivery lead.",
        sections: [{ ref: "E1", lines: [{ id: "L1", text, sourceRefs: ["E1.B1"] }] }],
      }),
      snapshot,
      1,
    );
    expect(prepared.content.entries[0]?.bullets.find((bullet) => bullet.included)?.text).toBe(text);
    expect(prepared.content.review?.some((item) => item.reason === "unsupported_action" && item.ref === "L1")).toBe(
      true,
    );
  });

  it("names a posting credential the draft left off and does not add it to skills", () => {
    const snapshot = library(
      [
        role("E1", "Warehouse associate", ["Coordinated inbound freight."]),
        {
          ref: "E2",
          id: "id-E2",
          kind: "CERTIFICATION",
          title: "Electrical Supervisor Licence",
          organization: null,
          location: null,
          startDate: "2019",
          endDate: null,
          isCurrent: false,
          url: null,
          bullets: [],
        },
      ],
      [{ ref: "S1", id: "skill-1", name: "inventory records", category: null }],
    );
    const prepared = prepareWriterResume(
      draft({
        sections: [
          { ref: "E1", lines: [{ id: "L1", text: "Coordinated inbound freight.", sourceRefs: ["E1.B1"] }] },
          { ref: "E2", included: false, lines: [] },
        ],
        skillRefs: ["S1"],
      }),
      snapshot,
      1,
      "The role requires an Electrical Supervisor Licence.",
    );
    expect(prepared.content.skills.flatMap((group) => group.names)).toEqual(["inventory records"]);
    expect(prepared.content.entries.find((entry) => entry.ref === "E2")?.included).toBe(false);
    expect(snapshot.entries.find((entry) => entry.ref === "E2")?.title).toBe("Electrical Supervisor Licence");
    const overview = overviewOf(prepared.content, snapshot);
    expect(
      overview.decisions.some((item) =>
        item.body.includes("Electrical Supervisor Licence is in your library and in this posting"),
      ),
    ).toBe(true);
  });

  it("keeps a distinct credential on an included section", () => {
    const snapshot = library([
      {
        ref: "E1",
        id: "id-E1",
        kind: "EDUCATION",
        title: "Studies",
        organization: null,
        location: null,
        startDate: null,
        endDate: null,
        isCurrent: false,
        url: null,
        bullets: [{ ref: "E1.B1", id: "b1", text: "High school diploma, 2018." }],
      },
    ]);
    const prepared = prepareWriterResume(
      draft({ sections: [{ ref: "E1", lines: [] }] }),
      snapshot,
      1,
      "Bring a high school diploma.",
    );
    const bullet = prepared.content.entries[0]?.bullets.find((item) => item.text.includes("diploma"));
    expect(bullet?.included).toBe(true);
    expect(prepared.content.review?.some((item) => item.reason === "credential_retained")).toBe(true);
    expect(prepared.content.review?.some((item) => item.reason === "credential_left_off")).toBe(false);
  });

  it("shows the page-overflow sentence without removing a line", () => {
    const snapshot = library([role("E1", "Analyst", ["Built the weekly report."])]);
    const prepared = prepareWriterResume(
      draft({
        sections: [{ ref: "E1", lines: [{ id: "L1", text: "Built the weekly report.", sourceRefs: ["E1.B1"] }] }],
      }),
      snapshot,
      1,
    );
    const over = applyWriterMeasurement(prepared.content, { agrees: true, overflow: true });
    expect(over.entries).toEqual(prepared.content.entries);
    const shown = overviewOf(over, snapshot);
    expect(shown.decisions.some((item) => item.body.includes("still longer than the page length"))).toBe(true);
    const fit = applyWriterMeasurement(prepared.content, { agrees: true, overflow: false });
    const quiet = overviewOf(fit, snapshot);
    expect(quiet.decisions.some((item) => item.body.includes("still longer than the page length"))).toBe(false);
  });

  it("gives a left-off role a reason and keeps the library row", () => {
    const snapshot = library([
      role("E1", "Plant electrician", ["Installed switchgear at the cement plant."]),
      role("E2", "Cafe server", ["Served customers during the lunch rush."]),
    ]);
    const libraryBefore = JSON.stringify(snapshot);
    const prepared = prepareWriterResume(
      draft({
        sections: [
          {
            ref: "E1",
            lines: [{ id: "L1", text: "Installed switchgear at the cement plant.", sourceRefs: ["E1.B1"] }],
          },
          { ref: "E2", included: false, lines: [] },
        ],
      }),
      snapshot,
      1,
      "Electrical work on a cement plant, including switchgear.",
    );
    expect(JSON.stringify(snapshot)).toBe(libraryBefore);
    expect(prepared.content.entries.find((entry) => entry.ref === "E2")?.included).toBe(false);
    const overview = overviewOf(prepared.content, snapshot);
    const leftOff = overview.decisions.find((item) => item.heading === "Left off");
    expect(leftOff?.body).toContain("Nothing in this role matches the posting");
    expect(leftOff?.body).not.toContain("was not selected");
  });
});

function overviewOf(
  content: ReturnType<typeof prepareWriterResume>["content"],
  snapshot: LibrarySnapshot,
) {
  return tailoringOverview({
    content,
    snapshot,
    jobTitle: "Engineer",
    requirements: [],
  });
}

function draft(partial: Partial<WriterDraft> & { sections: WriterDraft["sections"] }): WriterDraft {
  return {
    headline: partial.headline ?? "Headline",
    summary: partial.summary ?? "Summary of the work.",
    skillRefs: partial.skillRefs ?? [],
    sections: partial.sections,
  };
}

function library(
  entries: LibrarySnapshot["entries"],
  skills: LibrarySnapshot["skills"] = [],
): LibrarySnapshot {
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
    entries,
    skills,
  };
}

function role(ref: string, title: string, bullets: string[]): LibrarySnapshot["entries"][number] {
  return {
    ref,
    id: `id-${ref}`,
    kind: "EXPERIENCE",
    title,
    organization: null,
    location: null,
    startDate: "2020-01",
    endDate: null,
    isCurrent: true,
    url: null,
    bullets: bullets.map((text, index) => ({ ref: `${ref}.B${index + 1}`, id: `${ref}-b${index + 1}`, text })),
  };
}
