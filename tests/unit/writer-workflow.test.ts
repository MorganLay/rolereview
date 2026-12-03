import { describe, expect, it } from "vitest";

import type { LibrarySnapshot } from "@/features/library/schemas";
import { explainResumeDecisions } from "@/features/tailor/explain";
import { tailoringOverview } from "@/features/tailor/overview";
import { bulletReview } from "@/features/tailor/review";
import { preserveUserEdits, preserveUserExclusions } from "@/features/tailor/content";
import { writerAiOutput, prepareWriterResume, writerRequest } from "@/features/tailor/writer-draft";
import { versionIsFrozen } from "@/features/tailor/version";
import { tailorPipeline } from "@/lib/env";
import { docxDocumentText } from "@/lib/docx/text";
import { renderResumeDocx } from "@/lib/docx/resume";
import { resumePdfLines, resumePdfModel } from "@/lib/pdf/model";
import { fitResumePdf } from "@/lib/pdf/render";
import { lineageText } from "@/features/tailor/canonical";
import { sameRoleText } from "@/features/tailor/stints";
import { callCeiling } from "../../benchmarks/editorial/spend";
import { measureContent, missingRenderedLines } from "../../benchmarks/editorial/measure";
import { serializeLibrary } from "@/features/library/serialize";
import type { LibraryEntry } from "@/features/library/types";
import { strings } from "@/copy/strings";

import { pdfPlainText } from "../e2e/helpers/pdf-text";

describe("writer-only development workflow", () => {
  it("uses the writer unless the process is started with the legacy pipeline", () => {
    expect(tailorPipeline()).toBe("writer");
  });

  it("builds a resume, shows open checks, and leaves unsupported attribution visible", () => {
    const snapshot = realisticLibrary();
    const prepared = prepareWriterResume(scriptedDraft(), snapshot, 2);
    const overview = tailoringOverview({
      content: prepared.content,
      snapshot,
      jobTitle: "Logistics coordinator",
      requirements: [],
    });
    const explained = explainResumeDecisions({
      content: prepared.content,
      snapshot,
      title: "Logistics coordinator",
      company: "Northwind",
    });

    const experience = prepared.content.entries.find((entry) => entry.ref === "E1");
    const education = prepared.content.entries.find((entry) => entry.ref === "E3");
    const certificate = prepared.content.entries.find((entry) => entry.ref === "E4");
    expect(experience?.bullets.find((bullet) => bullet.id === "L1")?.text).toMatch(/inbound freight/);
    expect(experience?.displayTitle).toBeUndefined();
    const printed = resumePdfModel(prepared.content, snapshot);
    const role = printed.sections
      .flatMap((section) => section.entries)
      .find((entry) => entry.title?.includes("Warehouse associate"));
    expect(role?.title).toMatch(/Warehouse associate/);
    expect(certificate?.included).toBe(true);
    expect(certificate?.bullets.every((bullet) => !bullet.included)).toBe(true);
    expect(education?.bullets.find((bullet) => bullet.sourceRefs.includes("E3.B1"))?.included).toBe(true);
    expect(prepared.content.review?.some((item) => item.reason === "credential_retained")).toBe(true);

    const attribution = experience?.bullets.find((bullet) => bullet.id === "L2");
    expect(attribution?.included).toBe(true);
    expect(prepared.content.review?.some((item) => item.reason === "skill_not_in_role" && item.ref === "L2")).toBe(
      true,
    );
    const python = overview.decisions.find((item) => item.body.includes("Used Python"));
    expect(python?.heading).toBe("Claim not confirmed");
    expect(python?.body).toMatch(/cited text does not state/);
    expect(python?.links[0]?.elementId).toBe("resume-bullet-L2");
    expect(explained).toMatch(/assigns a skill to this role/);
    expect(explained).toMatch(/distinct credential/);

    const source = bulletReview(
      attribution!,
      "Coordinated inbound freight with two carriers.",
    );
    expect(source.state).toBe("applied");
    expect(source.original).toMatch(/inbound freight/);
  });

  it("respects a section the writer left off and a bullet that is not a separate credential", () => {
    const snapshot = realisticLibrary();
    const omitted = prepareWriterResume(
      {
        ...scriptedDraft(),
        sections: scriptedDraft().sections.map((section) =>
          section.ref === "E3" ? { ...section, included: false, lines: [] } : section,
        ),
      },
      snapshot,
      2,
    );
    const education = omitted.content.entries.find((entry) => entry.ref === "E3");
    expect(education?.included).toBe(false);
    expect(education?.bullets.every((bullet) => !bullet.included)).toBe(true);
    expect(omitted.content.review?.some((item) => item.reason === "credential_retained")).toBe(false);

    const coursework = prepareWriterResume(scriptedDraft(), snapshot, 2);
    const course = coursework.content.entries
      .find((entry) => entry.ref === "E3")
      ?.bullets.find((bullet) => bullet.sourceRefs.includes("E3.B2"));
    expect(course?.included).toBe(false);

    const named = realisticLibrary();
    const school = named.entries.find((entry) => entry.ref === "E3");
    if (!school) throw new Error("missing education");
    school.title = "High school diploma";
    school.bullets = [
      { ref: "E3.B1", id: "bullet-e3-b1", text: "High school diploma, Sir John A. Macdonald, 2018." },
    ];
    const repeated = prepareWriterResume(scriptedDraft(), named, 2);
    const echo = repeated.content.entries
      .find((entry) => entry.ref === "E3")
      ?.bullets.find((bullet) => bullet.sourceRefs.includes("E3.B1"));
    expect(echo?.included).toBe(false);
    expect(repeated.content.review?.some((item) => item.reason === "credential_retained")).toBe(false);
  });

  it("keeps an edited bullet when the snapshot refs themselves do not change", () => {
    const snapshot = realisticLibrary();
    const first = prepareWriterResume(scriptedDraft(), snapshot, 2);
    const freight = first.content.entries
      .find((entry) => entry.ref === "E1")
      ?.bullets.find((bullet) => bullet.sourceRefs.includes("E1.B1"));
    expect(freight).toBeTruthy();
    const editedFirst = {
      ...first.content,
      entries: first.content.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) =>
          bullet.id === freight?.id
            ? { ...bullet, text: "Coordinated inbound freight and kept the dock log.", edited: true }
            : bullet,
        ),
      })),
    };

    const expanded = realisticLibrary();
    const added = expanded.entries[0];
    if (!added) throw new Error("missing role");
    added.bullets = [
      ...added.bullets,
      { ref: "E1.B3", id: "bullet-e1-b3", text: "Counted cycle stock every Friday." },
    ];
    expanded.entries = [expanded.entries[1], expanded.entries[2], expanded.entries[3], added].filter(
      (entry): entry is NonNullable<typeof entry> => entry !== undefined,
    );

    const secondDraft = scriptedDraft();
    const role = secondDraft.sections.find((section) => section.ref === "E1");
    if (!role) throw new Error("missing section");
    role.lines = [
      {
        id: "L9",
        text: "Coordinated inbound freight with two carriers.",
        sourceRefs: ["E1.B1"],
      },
    ];
    const second = prepareWriterResume(secondDraft, expanded, 2);
    const kept = preserveUserEdits(second.content, editedFirst, writerAiOutput(first.draft));
    // The array moved, but each bullet kept its E1.B1 label. The live failure
    // reassigned that label. This case only proves a stable label still matches.
    const again = kept.entries
      .find((entry) => entry.ref === "E1")
      ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-e1-b1"));
    expect(again?.text).toBe("Coordinated inbound freight and kept the dock log.");
    expect(again?.edited).toBe(true);
    expect(again?.sourceRefs).toEqual(["E1.B1"]);
    expect(again?.sourceIds).toEqual(["bullet-e1-b1"]);
    const addedLine = kept.entries
      .find((entry) => entry.ref === "E1")
      ?.bullets.find((bullet) => bullet.sourceRefs.includes("E1.B3"));
    expect(addedLine?.included).toBe(false);
    expect(addedLine?.text).toMatch(/cycle stock/);
  });

  it("keeps the freight edit after serialization assigns E1.B1 to the other warehouse record", () => {
    const firstSnap = warehouseSnapshot("freight-first");
    const freightRef = firstSnap.entries.find((entry) => entry.id === "entry-freight");
    const countsRef = firstSnap.entries.find((entry) => entry.id === "entry-counts");
    expect(freightRef?.ref).toBe("E1");
    expect(freightRef?.bullets[0]?.ref).toBe("E1.B1");
    const first = prepareWriterResume(
      {
        headline: "Logistics coordinator",
        summary: "",
        skillRefs: [],
        sections: [
          {
            ref: "E1",
            included: true,
            lines: [
              {
                id: "L1",
                text: "Coordinated inbound freight with two carriers.",
                sourceRefs: ["E1.B1"],
              },
            ],
          },
          {
            ref: "E2",
            included: true,
            lines: [
              {
                id: "L2",
                text: "Recorded daily inventory counts for the same warehouse.",
                sourceRefs: ["E2.B1"],
              },
            ],
          },
        ],
      },
      firstSnap,
      1,
    );
    const freightBullet = first.content.entries
      .find((entry) => entry.entryId === "entry-freight")
      ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-freight"));
    expect(freightBullet?.sourceIds).toEqual(["bullet-freight"]);
    const edited = {
      ...first.content,
      entries: first.content.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) =>
          bullet.sourceIds?.includes("bullet-freight")
            ? { ...bullet, text: "Coordinated inbound freight and kept the dock log.", edited: true }
            : bullet,
        ),
      })),
    };

    const secondSnap = warehouseSnapshot("counts-first", true);
    expect(secondSnap.entries.find((entry) => entry.id === "entry-counts")?.bullets[0]?.ref).toBe("E1.B1");
    expect(secondSnap.entries.find((entry) => entry.id === "entry-freight")?.bullets[0]?.ref).toBe("E2.B1");
    const second = prepareWriterResume(
      {
        headline: "Logistics coordinator",
        summary: "",
        skillRefs: [],
        sections: [
          {
            ref: "E1",
            included: true,
            lines: [
              {
                id: "L1",
                text: "Recorded daily inventory counts for the same warehouse.",
                sourceRefs: ["E1.B1"],
              },
            ],
          },
          {
            ref: "E2",
            included: true,
            lines: [
              {
                id: "L2",
                text: "Coordinated inbound freight with two carriers.",
                sourceRefs: ["E2.B1"],
              },
              {
                id: "L3",
                text: "Labeled each pallet before the carrier collected it.",
                sourceRefs: ["E2.B3"],
              },
            ],
          },
        ],
      },
      secondSnap,
      1,
    );
    const kept = preserveUserEdits(second.content, edited, writerAiOutput(first.draft));
    const freight = kept.entries
      .find((entry) => entry.entryId === "entry-freight")
      ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-freight"));
    const counts = kept.entries
      .find((entry) => entry.entryId === "entry-counts")
      ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-counts"));
    expect(freight?.text).toBe("Coordinated inbound freight and kept the dock log.");
    expect(freight?.edited).toBe(true);
    expect(freight?.sourceRefs).toEqual(["E2.B1"]);
    expect(counts?.text).toBe("Recorded daily inventory counts for the same warehouse.");
    expect(counts?.edited).toBe(false);
    expect(
      kept.entries
        .find((entry) => entry.entryId === "entry-freight")
        ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-pallet"))?.text,
    ).toMatch(/pallet/);

    const positional = {
      ...edited,
      entries: edited.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) =>
          bullet.sourceIds?.includes("bullet-freight") ? { ...bullet, sourceIds: ["E1.B1"] } : bullet,
        ),
      })),
    };
    const guarded = preserveUserEdits(second.content, positional, null);
    expect(
      guarded.entries
        .find((entry) => entry.entryId === "entry-counts")
        ?.bullets.some((bullet) => bullet.text.includes("dock log")),
    ).toBe(false);
    expect(guarded.review?.some((item) => item.reason === "edit_unmapped")).toBe(true);
    expect(countsRef?.id).toBe("entry-counts");
  });

  it("does not copy one source's edit onto a combined line or an ambiguous pair", () => {
    const snapshot = realisticLibrary();
    const prepared = prepareWriterResume(scriptedDraft(), snapshot, 2);
    const freight = prepared.content.entries
      .flatMap((entry) => entry.bullets)
      .find((bullet) => bullet.sourceIds?.includes("bullet-e1-b1"));
    if (!freight) throw new Error("missing freight");
    const previous = {
      ...prepared.content,
      entries: prepared.content.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) =>
          bullet.id === freight.id
            ? {
                ...bullet,
                text: "Coordinated inbound freight and kept the dock log.",
                edited: true,
                sourceIds: ["bullet-e1-b1", "bullet-e1-b2"],
                sourceRefs: ["E1.B1", "E1.B2"],
              }
            : bullet,
        ),
      })),
    };
    const single = prepareWriterResume(scriptedDraft(), snapshot, 2).content;
    const kept = preserveUserEdits(single, previous, null);
    const lone = kept.entries
      .flatMap((entry) => entry.bullets)
      .find((bullet) => bullet.sourceIds?.join() === "bullet-e1-b1");
    expect(lone?.text).not.toMatch(/dock log/);

    const doubled = {
      ...single,
      entries: single.entries.map((entry) =>
        entry.ref === "E1"
          ? {
              ...entry,
              bullets: [
                ...entry.bullets,
                {
                  ...freight,
                  id: "L9",
                  sourceIds: ["bullet-e1-b1", "bullet-e1-b2"],
                  sourceRefs: ["E1.B1", "E1.B2"],
                  text: "Coordinated inbound freight with two carriers.",
                },
                {
                  ...freight,
                  id: "L10",
                  sourceIds: ["bullet-e1-b1", "bullet-e1-b2"],
                  sourceRefs: ["E1.B1", "E1.B2"],
                  text: "Coordinated inbound freight with two carriers.",
                },
              ],
            }
          : entry,
      ),
    };
    const ambiguous = preserveUserEdits(doubled, previous, null);
    expect(ambiguous.entries.flatMap((entry) => entry.bullets).every((bullet) => !bullet.text.includes("dock log"))).toBe(
      true,
    );
    expect(ambiguous.review?.some((item) => item.reason === "edit_unmapped")).toBe(true);
  });

  it("keeps a user exclusion ahead of the writer and the credential rule", () => {
    const snapshot = realisticLibrary();
    const restored = prepareWriterResume(scriptedDraft(), snapshot, 2);
    expect(restored.content.review?.some((item) => item.reason === "credential_retained")).toBe(true);
    const excluded = {
      ...restored.content,
      entries: restored.content.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) =>
          bullet.sourceIds?.includes("bullet-e3-b1")
            ? { ...bullet, included: false, userExcluded: true }
            : bullet,
        ),
      })),
    };
    const again = preserveUserExclusions(prepareWriterResume(scriptedDraft(), snapshot, 2).content, excluded);
    const diploma = again.entries
      .find((entry) => entry.entryId === "entry-e3")
      ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-e3-b1"));
    expect(diploma?.included).toBe(false);
    expect(diploma?.userExcluded).toBe(true);
    expect(again.review?.some((item) => item.reason === "credential_retained")).toBe(false);

    const cited = prepareWriterResume(
      {
        ...scriptedDraft(),
        sections: scriptedDraft().sections.map((section) =>
          section.ref === "E3"
            ? {
                ...section,
                lines: [
                  {
                    id: "L8",
                    text: "High school diploma, Sir John A. Macdonald, 2018.",
                    sourceRefs: ["E3.B1"],
                  },
                ],
              }
            : section,
        ),
      },
      snapshot,
      2,
    );
    expect(cited.content.review?.some((item) => item.reason === "credential_retained")).toBe(false);
    const held = preserveUserExclusions(cited.content, excluded);
    expect(
      held.entries
        .find((entry) => entry.entryId === "entry-e3")
        ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-e3-b1"))?.included,
    ).toBe(false);

    const positional = {
      ...excluded,
      entries: excluded.entries.map((entry) => ({
        ...entry,
        bullets: entry.bullets.map((bullet) =>
          bullet.userExcluded ? { ...bullet, sourceIds: ["E3.B1"] } : bullet,
        ),
      })),
    };
    const unmapped = preserveUserExclusions(cited.content, positional);
    expect(
      unmapped.entries
        .find((entry) => entry.entryId === "entry-e3")
        ?.bullets.find((bullet) => bullet.sourceIds?.includes("bullet-e3-b1"))?.included,
    ).toBe(true);
    expect(unmapped.review?.some((item) => item.reason === "exclusion_unmapped")).toBe(true);
    const overview = tailoringOverview({
      content: unmapped,
      snapshot,
      jobTitle: "Logistics coordinator",
      requirements: [],
    });
    expect(overview.decisions.some((item) => item.heading === "Not carried over" && item.body.includes("diploma"))).toBe(
      true,
    );
  });

  it("names an unknown skill citation instead of only showing an empty skills list", () => {
    const snapshot = realisticLibrary();
    const prepared = prepareWriterResume({ ...scriptedDraft(), skillRefs: ["skills"] }, snapshot, 2);
    expect(prepared.content.skills).toEqual([]);
    const overview = tailoringOverview({
      content: prepared.content,
      snapshot,
      jobTitle: "Logistics coordinator",
      requirements: [],
    });
    const skill = overview.decisions.find((item) => item.body.includes("skill citation"));
    expect(skill?.heading).toBe("Citation not confirmed");
    expect(skill?.body).toContain("“skills”");
    expect(skill?.body).toMatch(/not added to the skills list/);
    expect(skill?.links).toEqual([{ label: "skills", elementId: "resume-skills" }]);
  });

  it("accepts split employer and date lines and still reports a missing sentence", async () => {
    const snapshot = realisticLibrary();
    const prepared = prepareWriterResume(scriptedDraft(), snapshot, 1);
    const measured = await measureContent(prepared.content, snapshot, 1, [], pdfPlainText);
    expect(measured.textAgrees).toBe(true);
    expect(measured.missingLines).toEqual([]);
    const page = [
      "Warehouse associate",
      "Jun 2022 – Present",
      "Harbour Freight · Hamilton, ON",
      "Coordinated inbound freight with two carriers.",
    ].join("\n");
    expect(
      missingRenderedLines(
        ["Harbour Freight · Hamilton, ON", "Jun 2022 – Present", "Labeled each pallet before the carrier collected it."],
        page,
      ),
    ).toEqual(["Labeled each pallet before the carrier collected it."]);
    expect(missingRenderedLines(["Harbour Freight · Hamilton, ON · Jun 2022 – Present"], page)).toEqual([
      "Harbour Freight · Hamilton, ON · Jun 2022 – Present",
    ]);
  });

  it("does not change a submitted version when another version is created", () => {
    expect(versionIsFrozen(new Date())).toBe(true);
    expect(versionIsFrozen(null)).toBe(false);
    const snapshot = realisticLibrary();
    const submitted = prepareWriterResume(scriptedDraft(), snapshot, 2).content;
    const frozen = structuredClone(submitted);
    const next = prepareWriterResume(
      {
        ...scriptedDraft(),
        summary: "A later draft with a different summary.",
      },
      snapshot,
      2,
    ).content;
    expect(submitted).toEqual(frozen);
    expect(next.summary.text).not.toBe(submitted.summary.text);
  });

  it("exports the included lines and reports overflow without dropping one", async () => {
    const snapshot = realisticLibrary();
    const prepared = prepareWriterResume(scriptedDraft(), snapshot, 1);
    const long = {
      ...prepared.content,
      pageLimit: 1 as const,
      entries: prepared.content.entries.map((entry) =>
        entry.ref === "E1"
          ? {
              ...entry,
              bullets: [
                ...entry.bullets.filter((bullet) => bullet.included),
                ...Array.from({ length: 40 }, (_, index) => ({
                  id: `pad-${index}`,
                  text: `Kept accomplishment ${index + 1}. ${"The warehouse team recorded each receipt, each exception, and each carrier handoff in the same shift log. ".repeat(8)}`,
                  included: true,
                  sourceRefs: ["E1.B1"],
                  sourceIds: ["E1.B1"],
                  reverted: false,
                  edited: false,
                  originalText: "Coordinated inbound freight with two carriers.",
                  suggestion: null,
                  suggestionNote: null,
                  changeWhat: null,
                  requirementIds: [],
                })),
              ],
            }
          : entry,
      ),
    };
    const model = resumePdfModel(long, snapshot);
    const included = long.entries.flatMap((entry) =>
      entry.included ? entry.bullets.filter((bullet) => bullet.included).map((bullet) => bullet.text) : [],
    );
    const editorLines = resumePdfLines(model).join("\n");
    for (const line of included) expect(editorLines).toContain(line.trim());

    const fit = await fitResumePdf(model, "classic", { pages: 1 });
    expect(fit.pageCount).toBeGreaterThan(1);
    expect(fit.overByLines).toBeGreaterThan(0);
    expect(strings.resumePreview.overBy(fit.overByLines ?? 0)).toBe(`Over by ${fit.overByLines} lines`);
    const pdf = pdfPlainText(fit.pdf) ?? "";
    expect(pdf.toLowerCase()).toContain("kept accomplishment 40");
    expect(pdf).toContain("High school diploma");

    const docx = docxDocumentText(await renderResumeDocx(model));
    expect(docx.toLowerCase()).toContain("kept accomplishment 40");
    expect(docx).toContain("High school diploma");
  }, 20_000);

  it("adds saved wording, same-role notes, and lineage only to the request", () => {
    const snapshot = realisticLibrary();
    const bare = writerRequest({
      snapshot,
      posting: POSTING,
      policy: "auto",
      savedWording: "none",
      sameRole: "none",
      lineage: "none",
    });
    const full = writerRequest({
      snapshot,
      posting: POSTING,
      policy: "auto",
      savedWording: "E1.B1 id=bullet-e1-b1\n  variant wording-1 (this job): Coordinated inbound freight with two carriers. | Saved wording",
      sameRole: sameRoleText(snapshot.entries, snapshot.takenAt),
      lineage: lineageText(snapshot.entries, snapshot.takenAt),
    });
    expect(full.system).toBe(bare.system);
    expect(bare.user).not.toMatch(/saved-wording|same-role|lineage/);
    expect(full.user).toMatch(/<saved-wording>/);
    expect(full.user).toMatch(/E2 is the heading for E1|E1 is the heading for E2/);
    expect(full.user).toMatch(/<lineage>/);
    expect(full.user).toMatch(/iterations of one product/);
    const fromBare = prepareWriterResume(scriptedDraft(), snapshot, 2);
    const fromFull = prepareWriterResume(scriptedDraft(), snapshot, 2);
    expect(fromFull.content).toEqual(fromBare.content);

    const inputTokens = Math.ceil((full.system.length + full.user.length) / 4);
    const oneCall = callCeiling(inputTokens, "sonnet");
    const analyze = callCeiling(Math.ceil(POSTING.length / 4) + 800, "haiku");
    console.info(
      JSON.stringify({
        event: "writer.workflow.estimate",
        inputTokens,
        oneWriterCeilingUsd: Number(oneCall.toFixed(4)),
        threeWriterCeilingUsd: Number((oneCall * 3).toFixed(4)),
        analyzeCeilingUsd: Number(analyze.toFixed(4)),
      }),
    );
    expect(oneCall).toBeGreaterThan(0.16);
    expect(oneCall).toBeLessThan(0.4);
  });
});

const POSTING = [
  "Logistics coordinator.",
  "Coordinate inbound freight, keep inventory records, and work with carriers.",
  "A high school diploma or equivalent is required.",
  "A forklift certificate is welcome.",
  "Python is not required.",
].join(" ");

function warehouseSnapshot(order: "freight-first" | "counts-first", withPallet = false) {
  const freight: LibraryEntry = {
    id: "entry-freight",
    kind: "EXPERIENCE",
    title: "Warehouse associate",
    organization: "Harbour Freight",
    location: "Hamilton, ON",
    startDate: "2022-06",
    endDate: null,
    isCurrent: true,
    url: null,
    sortOrder: order === "freight-first" ? 0 : 1,
    bullets: [
      { id: "bullet-freight", text: "Coordinated inbound freight with two carriers.", sortOrder: 0 },
      { id: "bullet-inventory", text: "Updated inventory records at the end of each shift.", sortOrder: 1 },
      ...(withPallet
        ? [{ id: "bullet-pallet", text: "Labeled each pallet before the carrier collected it.", sortOrder: 2 }]
        : []),
    ],
  };
  const counts: LibraryEntry = {
    id: "entry-counts",
    kind: "EXPERIENCE",
    title: "Warehouse associate",
    organization: "Harbour Freight",
    location: "Hamilton, ON",
    startDate: "2022-06",
    endDate: null,
    isCurrent: true,
    url: null,
    sortOrder: order === "counts-first" ? 0 : 1,
    bullets: [{ id: "bullet-counts", text: "Recorded daily inventory counts for the same warehouse.", sortOrder: 0 }],
  };
  return serializeLibrary(
    {
      profile: {
        fullName: "Alex Morgan",
        headline: null,
        email: "writer-only-check@example.com",
        phone: null,
        location: null,
        links: [],
        summary: null,
      },
      entries: [freight, counts],
      skills: [],
    },
    "2026-11-28T00:00:00.000Z",
  ).snapshot;
}

function scriptedDraft() {
  return {
    headline: "Logistics coordinator",
    summary: "Warehouse coordinator who handles inbound freight and inventory records.",
    skillRefs: ["S1"],
    sections: [
      {
        ref: "E1",
        included: true,
        lines: [
          {
            id: "L1",
            text: "Coordinated inbound freight with two carriers.",
            sourceRefs: ["E1.B1"],
          },
          {
            id: "L2",
            text: "Used Python to automate the dock schedule.",
            sourceRefs: ["E1.B1"],
          },
        ],
      },
      {
        ref: "E2",
        included: true,
        lines: [
          {
            id: "L3",
            text: "Recorded daily inventory counts for the same warehouse.",
            sourceRefs: ["E2.B1"],
          },
        ],
      },
      { ref: "E3", included: true, lines: [] },
      { ref: "E4", included: true, lines: [] },
      { ref: "E5", included: false, lines: [] },
    ],
  };
}

function realisticLibrary(): LibrarySnapshot {
  return {
    takenAt: "2026-11-12T00:00:00.000Z",
    profile: {
      fullName: "Avery Quinn",
      headline: null,
      email: "avery@example.com",
      phone: null,
      location: "Hamilton, ON",
      links: [],
      summary: null,
    },
    skills: [
      { ref: "S1", id: "skill-inventory", name: "inventory records", category: null },
      { ref: "S2", id: "skill-python", name: "Python", category: null },
    ],
    entries: [
      {
        ref: "E1",
        id: "entry-e1",
        kind: "EXPERIENCE",
        title: "Warehouse associate",
        organization: "Harbour Freight",
        location: "Hamilton, ON",
        startDate: "2022-06",
        endDate: null,
        isCurrent: true,
        url: null,
        bullets: [
          {
            ref: "E1.B1",
            id: "bullet-e1-b1",
            text: "Coordinated inbound freight with two carriers.",
          },
          {
            ref: "E1.B2",
            id: "bullet-e1-b2",
            text: "Updated inventory records at the end of each shift.",
          },
        ],
      },
      {
        ref: "E2",
        id: "entry-e2",
        kind: "EXPERIENCE",
        title: "Warehouse associate",
        organization: "Harbour Freight",
        location: "Hamilton, ON",
        startDate: "2022-06",
        endDate: null,
        isCurrent: true,
        url: null,
        bullets: [
          {
            ref: "E2.B1",
            id: "bullet-e2-b1",
            text: "Recorded daily inventory counts for the same warehouse.",
          },
        ],
      },
      {
        ref: "E3",
        id: "entry-e3",
        kind: "EDUCATION",
        title: "Studies, Mohawk College",
        organization: null,
        location: null,
        startDate: null,
        endDate: null,
        isCurrent: false,
        url: null,
        bullets: [
          { ref: "E3.B1", id: "bullet-e3-b1", text: "High school diploma, Sir John A. Macdonald, 2018." },
          { ref: "E3.B2", id: "bullet-e3-b2", text: "Completed an introductory spreadsheet course." },
        ],
      },
      {
        ref: "E4",
        id: "entry-e4",
        kind: "CERTIFICATION",
        title: "Forklift certificate",
        organization: null,
        location: null,
        startDate: "2023",
        endDate: null,
        isCurrent: false,
        url: null,
        bullets: [],
      },
      {
        ref: "E5",
        id: "entry-e5",
        kind: "PROJECT",
        title: "Dock board",
        organization: null,
        location: null,
        startDate: "2024-01",
        endDate: "2024-03",
        isCurrent: false,
        url: null,
        bullets: [
          { ref: "E5.B1", id: "bullet-e5-b1", text: "Prototyped a paper board for dock appointments." },
        ],
      },
      {
        ref: "E6",
        id: "entry-e6",
        kind: "PROJECT",
        title: "Shared sheet",
        organization: null,
        location: null,
        startDate: "2024-04",
        endDate: "2024-06",
        isCurrent: false,
        url: null,
        bullets: [
          { ref: "E6.B1", id: "bullet-e6-b1", text: "Replaced the Dock board with a shared sheet." },
        ],
      },
    ],
  };
}
