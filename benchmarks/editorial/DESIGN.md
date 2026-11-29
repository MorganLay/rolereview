# Editorial writer review

Branch `experiment/editorial-writer-review`, started from `dfac5634bdbb6dc8f9e113d0ba4549c01dbbb8b2` on `main`. Production tailoring is the path in `src/features/tailor/actions.ts` through `compose.ts`, `validate.ts`, and `page-fit.ts`. This experiment does not change that path.

This is a hypothesis. The v1 and v2 previews were run and are kept unchanged. The finding split and the page-text comparison are not a new paid run. Nothing here is a quality result.

## What the current code does

- `preferBullets` in `src/features/tailor/compose.ts` skips a later bullet when every source ref is already used, even when the bullet states a different accomplishment.
- `fitToCeiling` in `src/features/tailor/page-fit.ts` turns off the last included bullet of the lowest-weight entry. That choice is about the entry, not the claim.
- The W5 manifest records `meaningCheck: "not used"`. W5 still showed attribution, duplication, date, and layout problems after strong designated-fact retention.
- `applyW5Cut` refuses to drop the only line that holds a number, credential, or named system while another line can be cut. That blocks useful shortening.
- Some failures start in import or PDF rendering. The writer never sees those facts, or the page the reader sees is not the JSON. This experiment records import gaps and checks the rendered text. It does not repair one arm.

## What this pipeline reuses

The normalized library text, the fixture loader, the snapshot adapter, the import-gap counter, the PDF renderer and its existing spacing steps, the number check, and the spend gate. Arm A also uses the production prompts, guard, composer, and page fitter. The live call uses `callTailor` with `persist: false`, so it does not write `AiCall` and does not use a person or the seed user.

## The four arms

All four receive the normalized library, the same posting, and automatic length. Arm A then builds the job analysis the production tailor expects. Arm D keeps `prompts/direct-baseline-v1.md` as its instructions and receives the library where that prompt used to receive the original resume. Arm B is the checked draft arm C saved before review.

## What the experimental path does not do

It does not call `validateTailorOutput`, `composeResume`, `preferBullets`, `settlePageLength`, or `fitResumeDocument`. Arm A does, because that is the production path. The experiment does not restore library wording because the writer phrased a supported fact differently. It does not drop a second line only because it shares a source. It does not fill omitted roles back in. It does not rank keywords. It does not send the original resume, a must-keep list, or a defect label to any arm.

## What still guards facts

A role bullet may cite another record only when those records are the same role. A summary may mention more than one role. An unknown reference stays on the line and blocks a verified result. Dropping that reference is not treated as support for the remaining words. Entry dates and headings are numeric evidence, so a year that belongs to the role is supported, and a year or amount that belongs to neither the heading nor the cited text is not. A whole-year tenure claim uses the same date utility as the production summary guard. When that utility already allows the sentence, the wording is not rewritten to satisfy a shorter count. The page-text check ignores a leading list marker and differences in whitespace. A missing heading, a missing sentence, a changed number, or a minus sign on a number still fails that check. Findings are split into draft defects the library can correct, factual questions that need the user, and job-fit gaps with no library evidence. Only a correctable defect asks for a rewrite. A supported formatting defect is correctable even when it is a note, and that note is included when a revision runs. Verification has to quote the current draft. A stale quote is an invalid check. A revision does not add a supported fact the finding did not ask for. The result report separates factual status, open editorial defects, and render integrity. An uncertain claim is rewritten only when the cited text supports a narrower sentence. An education record or a credential that stays included keeps its heading when its bullets are removed. Those bullets are not copied back, and a section the revision left out is not put back. `included: false` removes that heading. The reviewer sees the assembled text and judges omissions against it. A headline, summary, skill, section, line, or citation change is verified. An unsupported claim or an uncertain factual finding stays unresolved even when it is not important enough to spend another call. An unsupported number, a failed review, a failed verification, or a page whose text was not checked also blocks a verified result. A revision or a layout change is followed by verification. If the call budget ends first, the draft is saved as unresolved. Page count for arms B, C, and D comes from the PDF without removing lines. Arm A may still remove lines, because production page fit does.

## Spend

Expected cost uses typical output sizes for the calls a clean case needs. The planning worst case adds every follow-up at those sizes. The hard cap is the sum of one ceiling per possible call, priced at the model's maximum output. Reviewer, revision, layout, and verification ceilings include a full assembled resume, not only the writer prompt. The runner reserves the next call's ceiling and does not ask the SDK to retry. A failure that returns no usage is charged at that ceiling and marked unknown, so it is not treated as free. A failed response that reports tokens counts as billable. A second verification is a retry.

## Cases

The preview is `P001-J001`, `P011-J052`, and `P014-J055`: a long career, an in-progress credential beside a different licence, and the shared-source payroll and grant lines. The v1 and v2 previews of those three are kept, as is the saved-draft continuation that reviewed the v2 writer drafts. A later continuation can review those same drafts again without calling the writer, production, or the direct baseline. The held-out ten are regression cases. Their scored run and writer drafts stay frozen. The diagnostic ten remain available with `--diagnostic`. The held-out ten run only with `--evaluate-held-out`. Using those outcomes to tune, and still calling the set held-out, is no longer valid. Two diagnostic misses, the P001 food-plant attribution and the P011 stored date, are recorded in `DIAGNOSTIC-MISSES.md`. That note is not given to the writer or the reviewer. A held-out packet shows the normalized library and the posting beside four anonymous documents. A result with no blocking findings is reported as "no blocking findings detected." That phrase does not certify the claims.

The experiment does not establish that the new pipeline is better. It does not establish that a reviewer's finding is true. It does not fix import loss.

## Decision rule

Accept the experiment only when a human blind read shows no critical factual regression, no systematic loss of essential supported qualifications, and more editorial wins than losses against production. Review must show value over the initial writer, or the simpler writer should be preferred. Cost and latency are reported, not assumed fine. A small or mixed result is inconclusive.

## Production

`src/features/tailor/` is unchanged. The app still tailors through the existing actions. This branch is not merged and not deployed.
