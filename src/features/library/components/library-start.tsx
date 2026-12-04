"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { strings } from "@/copy/strings";
import {
  composeResumeDate,
  formatMonth,
  getResumeYearOptions,
} from "@/features/library/dates";
import {
  BULLET_LIMITS,
  ENTRY_LIMITS,
  START_LIBRARY_BULLETS,
  startLibraryRoleSchema,
  startLibrarySchema,
  zodFieldErrors,
} from "@/features/library/schemas";
import type { FieldErrors } from "@/lib/result";

import { startLibrary } from "../actions";

const guide = strings.library.empty.guide;
const entries = strings.library.entries;
const bulletsCopy = strings.library.bullets;
const roleCopy = entries.kinds.EXPERIENCE;

const dateSelectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:border-destructive/50";

function fieldMessage(fields: FieldErrors, key: string): string | undefined {
  return fields[key]?.[0];
}

function rolePayload(values: {
  title: string;
  organization: string;
  startYear: string;
  startMonth: string;
  endYear: string;
  endMonth: string;
  isCurrent: boolean;
}) {
  return {
    title: values.title,
    organization: values.organization,
    startDate: composeResumeDate(values.startYear, values.startMonth),
    endDate: values.isCurrent
      ? ""
      : composeResumeDate(values.endYear, values.endMonth),
    isCurrent: values.isCurrent,
  };
}

/** Two steps: a role, then the bullets the person types. No model call. */
export function LibraryStart() {
  const formId = useId();
  const titleRef = useRef<HTMLInputElement>(null);
  const firstBulletRef = useRef<HTMLTextAreaElement>(null);
  const moved = useRef(false);
  const [step, setStep] = useState<"role" | "bullets">("role");
  const [title, setTitle] = useState("");
  const [organization, setOrganization] = useState("");
  const [startYear, setStartYear] = useState("");
  const [startMonth, setStartMonth] = useState("");
  const [endYear, setEndYear] = useState("");
  const [endMonth, setEndMonth] = useState("");
  const [isCurrent, setIsCurrent] = useState(false);
  const [bulletDrafts, setBulletDrafts] = useState<string[]>([""]);
  const [fields, setFields] = useState<FieldErrors>({});
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!moved.current) {
      moved.current = true;
      return;
    }
    if (step === "bullets") firstBulletRef.current?.focus();
    else titleRef.current?.focus();
  }, [step]);

  function dates() {
    return {
      title,
      organization,
      startYear,
      startMonth,
      endYear,
      endMonth,
      isCurrent,
    };
  }

  function onContinue() {
    setFields({});
    const parsed = startLibraryRoleSchema.safeParse(rolePayload(dates()));
    if (!parsed.success) {
      setFields(zodFieldErrors(parsed.error));
      return;
    }
    setStep("bullets");
  }

  function onSave() {
    setFields({});
    const payload = {
      ...rolePayload(dates()),
      bullets: bulletDrafts,
    };
    const parsed = startLibrarySchema.safeParse(payload);
    if (!parsed.success) {
      const nextFields = zodFieldErrors(parsed.error);
      setFields(nextFields);
      if (Object.keys(nextFields).some((key) => !key.startsWith("bullets"))) {
        setStep("role");
      }
      return;
    }

    startTransition(async () => {
      const result = await startLibrary(payload);
      if (!result.ok) {
        if (result.error.code === "VALIDATION" && result.error.fields) {
          setFields(result.error.fields);
          const roleProblem = Object.keys(result.error.fields).some(
            (key) => !key.startsWith("bullets"),
          );
          if (roleProblem) setStep("role");
          return;
        }
        toast.error(guide.saveFailed);
        return;
      }
      toast.success(guide.saved);
    });
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (step === "role") onContinue();
    else onSave();
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {step === "role" ? (
        <RoleStep
          formId={formId}
          titleRef={titleRef}
          title={title}
          organization={organization}
          startYear={startYear}
          startMonth={startMonth}
          endYear={endYear}
          endMonth={endMonth}
          isCurrent={isCurrent}
          fields={fields}
          pending={pending}
          onTitle={setTitle}
          onOrganization={setOrganization}
          onStartYear={setStartYear}
          onStartMonth={setStartMonth}
          onEndYear={setEndYear}
          onEndMonth={setEndMonth}
          onCurrent={setIsCurrent}
        />
      ) : (
        <BulletStep
          formId={formId}
          firstBulletRef={firstBulletRef}
          drafts={bulletDrafts}
          fields={fields}
          pending={pending}
          onChange={(index, value) => {
            setBulletDrafts((current) =>
              current.map((item, itemIndex) => (itemIndex === index ? value : item)),
            );
          }}
          onAdd={() => {
            setBulletDrafts((current) =>
              current.length >= START_LIBRARY_BULLETS ? current : [...current, ""],
            );
          }}
          onRemove={(index) => {
            setBulletDrafts((current) =>
              current.length === 1 ? current : current.filter((_, itemIndex) => itemIndex !== index),
            );
          }}
          onBack={() => setStep("role")}
        />
      )}
    </form>
  );
}

function RoleStep({
  formId,
  titleRef,
  title,
  organization,
  startYear,
  startMonth,
  endYear,
  endMonth,
  isCurrent,
  fields,
  pending,
  onTitle,
  onOrganization,
  onStartYear,
  onStartMonth,
  onEndYear,
  onEndMonth,
  onCurrent,
}: {
  formId: string;
  titleRef: React.RefObject<HTMLInputElement | null>;
  title: string;
  organization: string;
  startYear: string;
  startMonth: string;
  endYear: string;
  endMonth: string;
  isCurrent: boolean;
  fields: FieldErrors;
  pending: boolean;
  onTitle: (value: string) => void;
  onOrganization: (value: string) => void;
  onStartYear: (value: string) => void;
  onStartMonth: (value: string) => void;
  onEndYear: (value: string) => void;
  onEndMonth: (value: string) => void;
  onCurrent: (value: boolean) => void;
}) {
  const titleError = fieldMessage(fields, "title");
  const organizationError = fieldMessage(fields, "organization");

  return (
    <div className="grid gap-4">
      <div>
        <h3 className="text-sm font-medium text-ink">{guide.roleHeading}</h3>
        <p className="mt-1 text-sm text-slate">{guide.roleBody}</p>
      </div>

      <Field id={`${formId}-title`} label={roleCopy.titleLabel} error={titleError}>
        <Input
          ref={titleRef}
          id={`${formId}-title`}
          name="title"
          value={title}
          onChange={(event) => onTitle(event.target.value)}
          maxLength={ENTRY_LIMITS.title}
          required
          aria-invalid={Boolean(titleError)}
          aria-describedby={titleError ? `${formId}-title-error` : undefined}
        />
      </Field>

      <Field
        id={`${formId}-organization`}
        label={roleCopy.organizationLabel}
        error={organizationError}
      >
        <Input
          id={`${formId}-organization`}
          name="organization"
          value={organization}
          onChange={(event) => onOrganization(event.target.value)}
          maxLength={ENTRY_LIMITS.organization}
          aria-invalid={Boolean(organizationError)}
          aria-describedby={
            organizationError ? `${formId}-organization-error` : undefined
          }
        />
      </Field>

      <DateFields
        id={`${formId}-start`}
        legend={entries.start}
        year={startYear}
        month={startMonth}
        error={fieldMessage(fields, "startDate")}
        onYear={onStartYear}
        onMonth={onStartMonth}
      />

      <div className="flex items-center gap-2">
        <Checkbox
          id={`${formId}-current`}
          checked={isCurrent}
          onCheckedChange={(checked) => onCurrent(checked === true)}
        />
        <Label htmlFor={`${formId}-current`}>{roleCopy.current}</Label>
      </div>

      {isCurrent ? null : (
        <DateFields
          id={`${formId}-end`}
          legend={entries.end}
          year={endYear}
          month={endMonth}
          error={fieldMessage(fields, "endDate")}
          onYear={onEndYear}
          onMonth={onEndMonth}
        />
      )}

      <Button type="submit" className="h-11 w-full sm:w-auto" disabled={pending}>
        {strings.common.continue}
      </Button>
    </div>
  );
}

function BulletStep({
  formId,
  firstBulletRef,
  drafts,
  fields,
  pending,
  onChange,
  onAdd,
  onRemove,
  onBack,
}: {
  formId: string;
  firstBulletRef: React.RefObject<HTMLTextAreaElement | null>;
  drafts: readonly string[];
  fields: FieldErrors;
  pending: boolean;
  onChange: (index: number, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onBack: () => void;
}) {
  const listError = fieldMessage(fields, "bullets");
  const atMax = drafts.length >= START_LIBRARY_BULLETS;

  return (
    <div className="grid gap-4">
      <div>
        <h3 className="text-sm font-medium text-ink">{guide.bulletsHeading}</h3>
        <p className="mt-1 text-sm text-slate">{guide.bulletsBody}</p>
      </div>

      {listError ? (
        <p className="text-sm text-destructive" role="alert">
          {listError}
        </p>
      ) : null}

      <div className="grid gap-4">
        {drafts.map((draft, index) => {
          const error = fieldMessage(fields, `bullets.${index}`);
          const fieldId = `${formId}-bullet-${index}`;
          const countId = `${fieldId}-count`;
          const errorId = `${fieldId}-error`;
          const label =
            drafts.length === 1
              ? bulletsCopy.label
              : `${bulletsCopy.label} ${index + 1}`;
          return (
            <div key={fieldId} className="grid gap-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor={fieldId}>{label}</Label>
                {drafts.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-8 px-2 text-slate"
                    onClick={() => onRemove(index)}
                    disabled={pending}
                    aria-label={guide.removeBullet(index + 1)}
                  >
                    {guide.remove}
                  </Button>
                ) : null}
              </div>
              <Textarea
                ref={index === 0 ? firstBulletRef : undefined}
                id={fieldId}
                value={draft}
                placeholder={bulletsCopy.placeholder}
                maxLength={BULLET_LIMITS.text}
                rows={3}
                required={drafts.length === 1}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `${countId} ${errorId}` : countId}
                onChange={(event) => onChange(index, event.target.value)}
              />
              <p id={countId} className="text-xs text-slate tabular-nums">
                {bulletsCopy.count(draft.length, BULLET_LIMITS.text)}
              </p>
              {error ? (
                <p id={errorId} className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      {atMax ? (
        <p className="text-sm text-slate">{guide.bulletsMax}</p>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full sm:w-auto"
          onClick={onAdd}
          disabled={pending}
        >
          {guide.addBullet}
        </Button>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="submit"
          className="h-11 w-full sm:w-auto"
          disabled={pending}
        >
          {pending ? guide.saving : guide.save}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full sm:w-auto"
          onClick={onBack}
          disabled={pending}
        >
          {guide.back}
        </Button>
      </div>
    </div>
  );
}

function DateFields({
  id,
  legend,
  year,
  month,
  error,
  onYear,
  onMonth,
}: {
  id: string;
  legend: string;
  year: string;
  month: string;
  error?: string;
  onYear: (value: string) => void;
  onMonth: (value: string) => void;
}) {
  const options = getResumeYearOptions();
  const years =
    year.length > 0 && !options.includes(year) ? [year, ...options] : options;

  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`${id}-month`}>{entries.month}</Label>
          <select
            id={`${id}-month`}
            value={month}
            onChange={(event) => onMonth(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className={dateSelectClass}
          >
            <option value="">{entries.yearOnly}</option>
            {Array.from({ length: 12 }, (_, index) => {
              const value = String(index + 1).padStart(2, "0");
              return (
                <option key={value} value={value}>
                  {formatMonth(index + 1)}
                </option>
              );
            })}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-year`}>{entries.year}</Label>
          <select
            id={`${id}-year`}
            value={year}
            onChange={(event) => onYear(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className={dateSelectClass}
          >
            <option value="">{entries.noDate}</option>
            {years.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
