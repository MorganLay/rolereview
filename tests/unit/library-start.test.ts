import { describe, expect, it } from "vitest";

import { strings } from "@/copy/strings";
import {
  BULLET_LIMITS,
  START_LIBRARY_BULLETS,
  startLibrarySchema,
} from "@/features/library/schemas";

const bulletErrors = strings.library.bullets.errors;
const entryErrors = strings.library.entries.errors;
const guide = strings.library.empty.guide;

const role = {
  title: "Analyst",
  organization: "Northwind",
  startDate: "2019-04",
  endDate: "2021",
  isCurrent: false,
};

describe("startLibrarySchema", () => {
  it("keeps one role and the bullet the person wrote", () => {
    const parsed = startLibrarySchema.parse({
      ...role,
      title: "  Analyst  ",
      organization: "   ",
      bullets: ["  Reconciled the monthly close.  ", "   "],
      email: "person@example.com",
      resumeEmail: "resume@example.com",
      userId: "00000000-0000-4000-8000-000000000099",
      kind: "PROJECT",
    });

    expect(parsed).toEqual({
      title: "Analyst",
      organization: null,
      startDate: "2019-04",
      endDate: "2021",
      isCurrent: false,
      bullets: ["Reconciled the monthly close."],
    });
    expect(parsed).not.toHaveProperty("email");
    expect(parsed).not.toHaveProperty("resumeEmail");
    expect(parsed).not.toHaveProperty("userId");
    expect(parsed).not.toHaveProperty("kind");
  });

  it("rejects a role with no written bullet", () => {
    for (const bullets of [[], ["   "], ["\n\t"]]) {
      const parsed = startLibrarySchema.safeParse({ ...role, bullets });
      expect(parsed.success).toBe(false);
      if (!parsed.success) {
        expect(parsed.error.issues.some((issue) => issue.message === bulletErrors.text)).toBe(
          true,
        );
      }
    }
  });

  it("rejects a bullet over 400 characters and more than eight bullets", () => {
    const long = startLibrarySchema.safeParse({
      ...role,
      bullets: ["a".repeat(BULLET_LIMITS.text + 1)],
    });
    expect(long.success).toBe(false);
    if (!long.success) {
      expect(long.error.issues[0]?.message).toBe(bulletErrors.textLength);
    }

    const tooMany = startLibrarySchema.safeParse({
      ...role,
      bullets: Array.from({ length: START_LIBRARY_BULLETS + 1 }, () => "Did the work."),
    });
    expect(tooMany.success).toBe(false);
    if (!tooMany.success) {
      expect(tooMany.error.issues[0]?.message).toBe(guide.bulletsMax);
    }
  });

  it("rejects an end date before the start, and clears the end when the role is current", () => {
    const outOfOrder = startLibrarySchema.safeParse({
      ...role,
      startDate: "2020",
      endDate: "2019",
      bullets: ["Closed the books each month."],
    });
    expect(outOfOrder.success).toBe(false);
    if (!outOfOrder.success) {
      expect(outOfOrder.error.issues[0]?.message).toBe(entryErrors.dateOrder);
    }

    const current = startLibrarySchema.parse({
      ...role,
      startDate: "2020",
      endDate: "2010",
      isCurrent: true,
      bullets: ["Closed the books each month."],
    });
    expect(current.endDate).toBeNull();
    expect(current.isCurrent).toBe(true);
  });
});
