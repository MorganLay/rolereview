import { describe, expect, it } from "vitest";
import { Font } from "@react-pdf/renderer";

import type { ResumePdfModel } from "@/lib/pdf/model";
import { fitResumePdf } from "@/lib/pdf/render";

import { pdfPlainText } from "../e2e/helpers/pdf-text";

const APOSTROPHE = "\u2019";

function resume(bullet: string): ResumePdfModel {
  return {
    name: "Ada Lovelace",
    headline: null,
    contact: null,
    links: [],
    summary: null,
    sections: [
      {
        heading: "Experience",
        entries: [
          {
            title: "Coordinator",
            meta: null,
            detail: "Northwind",
            dates: "2020 – 2024",
            url: null,
            bullets: [bullet],
          },
        ],
      },
    ],
    skills: [],
  };
}

type CachedFont = {
  getGlyph?: (glyph: number, characters?: number[]) => { codePoints: number[] } | null;
  _glyphs?: Record<number, { codePoints: number[] }>;
};

/** The subsetter records this glyph with no characters after the first PDF. */
function forgetApostropheCharacters(): void {
  const store = Font as unknown as {
    fontFamilies?: Record<string, { sources?: { data: CachedFont | null }[] }>;
  };
  for (const family of Object.values(store.fontFamilies ?? {})) {
    for (const source of family.sources ?? []) {
      const font = source.data;
      if (!font?.getGlyph) continue;
      const glyph = font.getGlyph(1483);
      if (glyph) glyph.codePoints = [];
    }
  }
}

describe("PDF glyph cache", () => {
  it("keeps the apostrophe and the following words after another PDF has been rendered", async () => {
    const first = await fitResumePdf(resume("Kept a warehouse schedule for the morning shift."), "classic");
    expect(first.pageCount).toBe(1);
    forgetApostropheCharacters();

    const sentence =
      "Served as a direct report to the Commander. Cultivated strong stakeholder ties to advance the Commander" +
      APOSTROPHE +
      "s vision, rolling out systems that aligned teams to enterprise goals. Also led Commander-sponsored initiatives and handled leadership communications.";
    const second = await fitResumePdf(resume(sentence), "classic");
    const text = pdfPlainText(second.pdf) ?? "";

    expect(text).toContain(`Commander${APOSTROPHE}s vision`);
    expect(text).toContain("handled leadership");
    expect(text).not.toContain("Commander8");
  });
});
