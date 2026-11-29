import { describe, expect, it } from "vitest";

import { rejectStaleWriterFlag, tailorPipeline, tailorPipelineFrom } from "@/lib/env";

describe("tailor pipeline selection", () => {
  it("uses the writer when the setting is absent", () => {
    expect(tailorPipelineFrom(undefined)).toBe("writer");
    expect(tailorPipeline()).toBe("writer");
  });

  it("keeps the previous tailor when legacy is set", () => {
    expect(tailorPipelineFrom("legacy")).toBe("legacy");
    expect(tailorPipelineFrom("writer")).toBe("writer");
  });

  it("refuses an unknown pipeline instead of choosing one", () => {
    expect(() => tailorPipelineFrom("production")).toThrow(/TAILOR_PIPELINE/);
    expect(() => tailorPipelineFrom("")).toThrow(/TAILOR_PIPELINE/);
  });

  it("refuses a leftover writer flag instead of letting it choose the path", () => {
    expect(() => rejectStaleWriterFlag("0")).toThrow(/WRITER_ONLY_TAILOR/);
    expect(() => rejectStaleWriterFlag("1")).toThrow(/WRITER_ONLY_TAILOR/);
    expect(() => rejectStaleWriterFlag(undefined)).not.toThrow();
  });
});
