import path from "node:path";

import { Font } from "@react-pdf/renderer";

let registered = false;

type CachedGlyph = { codePoints: number[] };
type CachedFont = {
  getGlyph?: (glyph: number, characters?: number[]) => CachedGlyph | null;
  _glyphs?: Record<number, CachedGlyph>;
  codePointsRepaired?: boolean;
};

/**
 * fontkit keeps the first code-point list it sees for a glyph id.
 * Subsetting asks for glyphs with an empty list. The next resume then
 * lays those glyphs out as if they had no characters, so a line can
 * break one letter into the following word and the ToUnicode map omits
 * the character. A later lookup with real characters fills the list.
 */
function repairGlyphCodePoints(font: CachedFont): void {
  if (font.codePointsRepaired || !font.getGlyph) return;
  font.codePointsRepaired = true;
  const original = font.getGlyph;
  font.getGlyph = function (this: CachedFont, glyph: number, characters: number[] = []) {
    const cached = this._glyphs?.[glyph];
    if (cached && cached.codePoints.length === 0 && characters.length > 0) {
      cached.codePoints = characters.slice();
    }
    return original.call(this, glyph, characters);
  };
}

function repairLoadedFonts(): void {
  const store = Font as unknown as {
    fontFamilies?: Record<string, { sources?: { data: CachedFont | null }[] }>;
  };
  for (const family of Object.values(store.fontFamilies ?? {})) {
    for (const source of family.sources ?? []) {
      if (source.data) repairGlyphCodePoints(source.data);
    }
  }
}

/** Embed Inter and Source Serif 4. No hyphenation, so copied text stays whole words. */
export function ensurePdfFonts(): void {
  repairLoadedFonts();
  if (registered) return;
  const dir = path.join(process.cwd(), "src/lib/pdf/fonts");
  Font.register({
    family: "Inter",
    fonts: [
      { src: path.join(dir, "Inter-Regular.ttf"), fontWeight: 400 },
      { src: path.join(dir, "Inter-SemiBold.ttf"), fontWeight: 600 },
    ],
  });
  Font.register({
    family: "Source Serif 4",
    src: path.join(dir, "SourceSerif4-Semibold.ttf"),
    fontWeight: 600,
  });
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}
