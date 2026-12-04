"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { strings } from "@/copy/strings";

import type { AnswerOriginView } from "@/features/questions/view";

import type { LibraryEntry, LibrarySkill } from "../types";
import type { WordingView } from "../wording";
import { LibrarySections } from "./library-sections";
import { LibraryStart } from "./library-start";
import { SkillList } from "./skill-list";

type LibraryEmptyProps = {
  entries: LibraryEntry[];
  skills: LibrarySkill[];
  skillNames: readonly string[];
  wordings?: readonly WordingView[];
  origins?: readonly AnswerOriginView[];
};

const copy = strings.library.empty;

/** Shown when the library has no entries and no skills. The guide records a role the person types. Add manually reveals the editors. */
export function LibraryEmpty({
  entries,
  skills,
  skillNames,
  wordings = [],
  origins = [],
}: LibraryEmptyProps) {
  const [manual, setManual] = useState(false);

  if (manual) {
    return (
      <>
        <LibrarySections entries={entries} skills={skillNames} wordings={wordings} origins={origins} />
        <SkillList skills={skills} origins={origins} />
      </>
    );
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="text-base font-medium text-ink">{copy.title}</h2>
        <p className="text-sm text-slate">{copy.body}</p>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" className="h-11 w-full px-4 sm:w-auto">
            <Link href="/library/import">{strings.library.importResume}</Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full px-4 sm:w-auto"
            onClick={() => setManual(true)}
          >
            {copy.addManually}
          </Button>
        </div>
        <div className="border-t border-line pt-6">
          <LibraryStart />
        </div>
      </CardContent>
    </Card>
  );
}
