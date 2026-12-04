# RoleRefine — Writer tailoring acceptance

TB.1, rescoped 2026-12-04 (D-38). The live tailor is the writer (`editorial-writer-v2`, `TAILOR_PIPELINE` unset). `legacy` keeps the previous tailor. Model-led (`outcome-first-v1`) and the write-then-verify waves stay benchmark-only. They are not the remaining work.

The old checklist asked whether Claude should write the resume, with code guarding facts, instead of `composeResume` deciding the page. That question is answered. The four gaps below were the remaining bar. They are met.

## Already met

- [x] The writer receives the whole library. Nothing is dropped for a keyword score. A library over the planning budget is still sent; the benchmark note that flags it is not a product refusal.
- [x] The writer chooses which roles and lines belong on the resume. A second grounded line may cite a source already used. The check does not drop it, and it does not replace the writer's sentence with the library sentence.
- [x] Titles, employers, and dates come from the library snapshot.
- [x] A line that cites a missing source, a source from another role, a number the cited text does not contain, or a skill the cited role does not state stays on the page and is named on the overview.
- [x] An included education or certification heading stays when it has no bullets. A distinct credential bullet under that included section is put back. A line that only repeats its heading is turned off. An unclosed parenthesis at the end of a heading is closed. Dates already written in the title are not printed again.
- [x] The PDF is measured, and spacing may tighten. Lines are not deleted to meet an estimated page budget.
- [x] Edits and exclusions from the previous version carry forward. A wording choice stored on the job still replaces the headline, the summary, and sole-source bullets.
- [x] The reviewer, the revision call, and the layout call stay off the live path. The held-out read did not justify their cost.
- [x] The comparison against the old tailor is already recorded. The 18-pair regression was 10 writer wins, 8 ties, and no wins for the old tailor (D-37). The held-out ten were 7 writer wins, 2 ties, and one old-tailor failure (D-36). Neither read is a guarantee about every resume.

## Accepted as it is

- [x] The stored match score on a writer resume stays unassessed. This draft has no requirement verdicts. Changing that score is not part of TB.1.

## Met 2026-12-04

- [x] **Overstated action.** A summary or bullet that states an action the cited library text does not state is named on the overview, the same way an unsupported number is named. The line stays. A paraphrase that keeps the same action is left alone.
  *Accept:* the food-plant summary in `benchmarks/editorial/DIAGNOSTIC-MISSES.md` is named. Design leadership is not written up as installed, commissioned, and maintained without a check the person can see.

- [x] **Job-relevant credential.** A licence, diploma, or certification whose name appears in the posting and in the library is on the resume, or the overview names it as left off and says why. A credential is restored today only when its education or certification section was already included. A skill the draft never mentions is absent, with no note. The full skills list is not appended.
  *Accept:* an included education or certification section still keeps a distinct credential bullet; a posting that names a library credential the draft left off produces an overview note for that credential; the skills list is not filled in by code.

- [x] **Page ceiling.** When the measured PDF is over the ceiling for the length that was asked for, the overview includes the existing page-overflow sentence ("This version is still longer than the page length. Turn a line off, or choose two pages."). The resume is still saved. Lines are not deleted to fit.
  *Accept:* a measured resume over the ceiling shows that sentence; a resume that fits does not; no line is removed to create the fit.

- [x] **Why a role was left off.** Each role left off the resume has one sentence on the overview saying why. "Was not selected for this version" is not that sentence. The library row is unchanged.
  *Accept:* a left-off role shows a reason the person can read; the library entry is still there.

No new paid bakeoff is required to close these boxes. Offline checks are enough where the behaviour is deterministic. A saved run is required only for a claim that the writer now writes the missing sentence itself.

## Closed experiment

Model-led asked the same Claude model for one complete resume and let `composeModelLed` keep the guarded lines. It does not write a user's resume. The 2026-11-13 three-arm read and the 2026-11-14 outcome-first read found it even with direct Claude. Those results stay below as history. They do not reopen the question of which tailor ships.

## History (model-led, closed)

The boxes in the previous version of this document stayed open through 2026-11-14. This section keeps that record.

Offline checks confirmed the experimental path keeps two grounded lines that share a source, rejects an unsupported number, honours an explicit omit, and reports a skills-section claim when that section was not written. It does not insert the skill list itself. Production `composeResume` on the legacy path still drops the second shared-source line. The fabrication guard still runs on that path. Page count uses the PDF renderer. A rendered resume over two pages can ask Claude to shorten before the fitter runs. A sparse second page can still lose a line in the fitter without that revision. Those removals are recorded.

The paid set was P006-J047, P011-J052, P012-J037, P014-J055, P001-J001, P008-J024, P010-J028, P013-J040, P016-J050, and P017-J043. Arms A and B are in `benchmarks/results/paid-2026-11-13T16-11-06-576Z` and cost $0.7293. Arm C is in `benchmarks/results/model-led-2026-11-13T16-16-52-462Z` and cost $0.4504. All 30 fitted documents measured one page, and the fitter removed no lines.

An informed reading of those fitted resumes found no overall winner. Direct Claude kept more of the quantified record on the long industrial resume, the sales ranks, and the mechanic's summary. Model-led avoided the broken headings, the missing-licence disclaimer, and the production summary that says a certificate "is not listed in the library." Model-led still left FERPA off P014 after a coverage revision, left the 84% to 92% availability result off P001, and left Timberline off P008. Production's P012 summary still begins mid-sentence.

A later run of the outcome-first prompt, `benchmarks/results/model-led-2026-11-14T05-18-55-399Z`, cost $0.5549. It recovered the 84% to 92% availability result, Timberline, and several complete summaries. It still omitted the Electrical Supervisor Licence and FERPA, and several bullets remained fragments. Direct Claude and the outcome-first prompt were even. Neither replaced the other. The writer, not this prompt, became the live tailor on 2026-11-29 (D-37).
