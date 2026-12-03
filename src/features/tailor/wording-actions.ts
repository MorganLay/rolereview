"use server";

import { revalidatePath } from "next/cache";

import { Prisma } from "@/generated/prisma/client";
import { requireUserForAction } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/result";

import { blankWordingChoice, wordingChoiceSchema, type WordingChoice } from "./wording-choice";

/** Save a manual wording choice for one job, or clear it when nothing is selected. */
export async function saveJobWording(input: unknown): Promise<ActionResult<{ automatic: boolean }>> {
  const user = await requireUserForAction();
  if (!user) return fail("UNAUTHENTICATED");
  const parsed = wordingChoiceSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION");
  const job = await db.job.findFirst({
    where: { id: parsed.data.jobId, userId: user.id },
    select: { id: true },
  });
  if (!job) return fail("NOT_FOUND");

  const choice = blankWordingChoice({
    headlineId: parsed.data.headlineId,
    summaryId: parsed.data.summaryId,
    bullets: parsed.data.bullets,
  });
  const kept = choice ? await keepOwned(user.id, job.id, choice) : null;
  await db.job.updateMany({
    where: { id: job.id, userId: user.id },
    data: { wordingChoice: kept === null ? Prisma.DbNull : kept },
  });
  revalidatePath(`/jobs/${job.id}`);
  return ok({ automatic: kept === null });
}

async function keepOwned(userId: string, jobId: string, choice: WordingChoice): Promise<WordingChoice | null> {
  const ids = [
    choice.headlineId,
    choice.summaryId,
    ...choice.bullets.map((bullet) => bullet.variantId),
  ].filter((id): id is string => id !== null);
  if (ids.length === 0) return null;
  const rows = await db.wordingVariant.findMany({
    where: {
      userId,
      id: { in: ids },
      status: "APPROVED",
      OR: [{ jobId: null }, { jobId }],
    },
    select: { id: true, kind: true, bulletId: true, jobId: true },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  const headline = choice.headlineId ? byId.get(choice.headlineId) : undefined;
  const summary = choice.summaryId ? byId.get(choice.summaryId) : undefined;
  const bullets = choice.bullets.filter((bullet) => {
    const row = byId.get(bullet.variantId);
    return (
      row?.kind === "BULLET" &&
      row.bulletId === bullet.bulletId &&
      (row.jobId === null || row.jobId === jobId)
    );
  });
  return blankWordingChoice({
    headlineId: headline?.kind === "HEADLINE" && headline.jobId === null ? headline.id : null,
    summaryId:
      summary?.kind === "SUMMARY" && (summary.jobId === null || summary.jobId === jobId)
        ? summary.id
        : null,
    bullets,
  });
}
