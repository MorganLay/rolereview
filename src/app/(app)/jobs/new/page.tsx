import type { Metadata } from "next";
import { connection } from "next/server";

import { strings } from "@/copy/strings";
import { getPreferences } from "@/features/account/queries";
import { NewJobForm } from "@/features/jobs/components/new-job-form";
import {
  APPLY_BY_LEAD_DEFAULT,
  calendarDateInTimeZone,
  resolveApplyByDate,
} from "@/features/jobs/dates";
import { analysesRemaining } from "@/features/jobs/queries";
import { requireUser } from "@/lib/auth";

/** Analysis calls the model and can take several seconds. */
export const maxDuration = 120;

export const metadata: Metadata = {
  title: strings.pages.jobsNew.title,
  description: strings.pages.jobsNew.body,
};

/** The analyses-left count comes from the signed-in user. */
export const instant = false;

export default async function NewJobPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string | string[] }>;
}) {
  await connection();
  const user = await requireUser();
  const params = await searchParams;
  const fresh = Array.isArray(params.new) ? params.new[0] : params.new;
  const [analysesLeft, preferences] = await Promise.all([
    analysesRemaining(user.id, user.plan),
    getPreferences(user.id),
  ]);
  const applyByLeadDays = preferences
    ? preferences.applyByLeadDays
    : APPLY_BY_LEAD_DEFAULT;
  const defaultDeadline =
    resolveApplyByDate({
      supplied: null,
      leadDays: applyByLeadDays,
      today: calendarDateInTimeZone(
        new Date(),
        preferences?.timezone ?? "America/Toronto",
      ),
    }) ?? "";

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[52.5rem] flex-col gap-5">
      <header>
        <h1 className="font-serif text-[1.75rem] leading-tight font-semibold tracking-tight text-ink md:text-[2rem]">
          {strings.pages.jobsNew.title}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate">
          {strings.pages.jobsNew.body}
        </p>
      </header>
      {/* The key remounts when the router applies `new`. The form also clears state the app router and the back-forward cache keep. */}
      <NewJobForm
        key={fresh ?? "new"}
        analysesLeft={analysesLeft}
        defaultDeadline={defaultDeadline}
        applyByLeadDays={applyByLeadDays}
      />
    </div>
  );
}
