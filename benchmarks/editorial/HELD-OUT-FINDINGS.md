# Held-out findings

Frozen after one authorized run on 2026-11-27. Result files stay in `benchmarks/results/editorial-held-out-2026-11-27T09-27-21-473Z`. Do not rewrite them. These ten cases are regression cases for later changes. They are not prompt answers, and the set is still called held-out.

Spend was $1.0263 of the $18.19 cap. 58 calls, SDK retries 0, unknown billing 0. One production analysis failed (P018-J033) and that document was not rendered. Six editorial results stayed unresolved. Four reported no blocking findings. That phrase is not a certification.

The blind read, scored before the arm key was opened:

- Seven editorial wins for the writer's first draft over production, without a pattern of extra factual errors: P002-J004, P003-J007, P004-J011, P005-J014, P007-J021, P009-J026, P020-J044.
- Two ties: P015-J039 and P019-J042.
- One separate production execution failure: P018-J033. The writer still produced a weak page. That is not a quality win.

This is not universal superiority. Review changed the visible page in two cases and did not justify its cost.

## Stage notes

These were read from the saved writer drafts and a later offline render. They are causes, not gold sentences.

- **Missing diploma (P015).** The writer included the education heading and left off the bullet that holds a different credential. Structure did not flag it. The reviewer did not flag it.
- **Skill assigned to a role (P018).** The writer cited the entry ref, not a bullet, and wrote skills as duties of one role inside a combined title. The revision later removed those lines. The writer draft itself was not clean.
- **Broken school date (P009).** The library heading ends with an unclosed parenthesis. The writer copied it. The reviewer marked it uncertain and did not repair it.
- **Repeated dates (P007, P015, and others).** The library title already contains the date range, and the renderer prints that range again from the date fields.
- **P004 render verdict.** Replaying the saved writer draft through the current page-text check agrees, including every included line, on one page. The stored verdict used one sentence for an unchecked page and a real mismatch, and the run did not keep the page text. The cause is not a missing line in the saved draft.

`regression/held-out-writers.json` is the writer draft of each case. The arm key is not in that file.
