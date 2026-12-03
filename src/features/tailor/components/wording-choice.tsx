"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { strings } from "@/copy/strings";
import type { JobWording } from "@/features/tailor/status";

import { saveJobWording } from "../wording-actions";

const copy = strings.jobs.documents;

export function WordingChoiceForm({ jobId, wording }: { jobId: string; wording: JobWording }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [headlineId, setHeadlineId] = useState(wording.choice?.headlineId ?? "");
  const [summaryId, setSummaryId] = useState(wording.choice?.summaryId ?? "");
  const [bulletIds, setBulletIds] = useState<Record<string, string>>(() => {
    const selected: Record<string, string> = {};
    for (const bullet of wording.choice?.bullets ?? []) selected[bullet.bulletId] = bullet.variantId;
    return selected;
  });
  const available = wording.headlines.length + wording.summaries.length + wording.bullets.length > 0;
  const manual = wording.choice !== null;

  function save(next: { headlineId: string | null; summaryId: string | null; bullets: { bulletId: string; variantId: string }[] }) {
    startTransition(async () => {
      const result = await saveJobWording({ jobId, ...next });
      if (!result.ok) {
        toast.error(copy.wordingFailed);
        return;
      }
      toast.success(result.data.automatic ? copy.wordingAutomatic : copy.wordingSaved);
      router.refresh();
    });
  }

  return (
    <div className="grid w-full gap-2">
      <p className="text-sm text-slate">{manual ? copy.wordingManual : copy.wordingAutomatic}</p>
      <details className="rounded-lg border border-line bg-surface px-3 py-2">
        <summary className="cursor-pointer text-sm text-pine focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          {copy.wordingChoose}
        </summary>
        {available ? (
          <form
            className="mt-3 grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              save({
                headlineId: headlineId || null,
                summaryId: summaryId || null,
                bullets: wording.bullets.flatMap((bullet) => {
                  const variantId = bulletIds[bullet.bulletId];
                  return variantId ? [{ bulletId: bullet.bulletId, variantId }] : [];
                }),
              });
            }}
          >
            <Picker
              label={copy.wordingHeadline}
              value={headlineId}
              options={wording.headlines}
              onChange={setHeadlineId}
            />
            <Picker
              label={copy.wordingSummary}
              value={summaryId}
              options={wording.summaries}
              onChange={setSummaryId}
            />
            {wording.bullets.map((bullet) => (
              <Picker
                key={bullet.bulletId}
                label={clip(bullet.libraryText)}
                value={bulletIds[bullet.bulletId] ?? ""}
                options={bullet.variants}
                onChange={(value) => setBulletIds((current) => ({ ...current, [bullet.bulletId]: value }))}
              />
            ))}
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="text-sm text-pine underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
                disabled={pending}
              >
                {copy.wordingSave}
              </button>
              {manual ? (
                <button
                  type="button"
                  className="text-sm text-slate underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-60"
                  disabled={pending}
                  onClick={() => save({ headlineId: null, summaryId: null, bullets: [] })}
                >
                  {copy.wordingUseAutomatic}
                </button>
              ) : null}
            </div>
            <p className="text-[0.8125rem] text-slate">{copy.wordingScope}</p>
          </form>
        ) : (
          <p className="mt-2 text-sm text-slate">{copy.wordingNone}</p>
        )}
      </details>
    </div>
  );
}

function Picker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { id: string; text: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid gap-1 text-sm text-ink">
      {label}
      <select
        className="rounded-md border border-line bg-surface px-2 py-1.5 text-sm text-ink"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{copy.wordingAutomaticOption}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {clip(option.text)}
          </option>
        ))}
      </select>
    </label>
  );
}

function clip(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 90 ? `${line.slice(0, 89)}…` : line;
}
