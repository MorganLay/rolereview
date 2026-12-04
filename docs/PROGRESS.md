# Progress

> Updated by the `/finish-task` command (or by hand). `/next-task` starts the first unticked task. Release 1.0 only; 1.1/1.2 tasks get added when 1.0 ships.

Status: `[ ]` not started · `[~]` in progress · `[x]` done


## Phase 0 — Foundation
- [x] **T0.1** Create the project
- [x] **T0.2** UI kit & brand tokens
- [x] **T0.3** Database
- [x] **T0.4** Tests & CI

## Phase 1 — Auth & shell
- [x] **T1.1** Supabase Auth
- [x] **T1.2** requireUser() / requireAdmin()
- [x] **T1.3** App shell

## Phase 2 — Brand & waitlist
- [x] **T2.1** Brand basics
- [x] **T2.2** Waitlist page + launch

## Phase 3 — Library
- [x] **T3.1** Library read + profile
- [x] **T3.2** Entries CRUD
- [x] **T3.3** Bullets
- [x] **T3.4** Skills
- [x] **T3.5** Strength & health
- [x] **T3.6** Seed & empty states

## Phase 4 — Import
- [x] **T4.1** AI plumbing
- [x] **T4.2** Extraction
- [x] **T4.3** Review & commit

## Phase 5 — Jobs core
- [x] **T5.1** Create + analyse
- [x] **T5.2** Pipeline engine
- [x] **T5.3** Job detail — Overview
- [x] **T5.4** Jobs board — list view

## Phase 6 — Tailor ⭐
- [x] **T6.1** Serialize + snapshot
- [x] **T6.2** Guard, assemble, score, keywords, plainText
- [x] **T6.3** Tailor action + Documents tab
- [x] **T6.4** Workspace editor
- [x] **T6.5** Match panel
- [x] **T6.6** Evals harness

## Phase 7 — Export
- [x] **T7.1** PDF templates
- [x] **T7.2** Finishing touches
- [x] **M3 checkpoint** Use RoleRefine for your own applications for a week; log issues in docs/FEEDBACK.md; fix the top 3

## Phase 8 — Full tracker
- [x] **T8.1** Board view
- [x] **T8.2** Timeline tab
- [x] **T8.3** Interviews tab
- [x] **T8.4** Contacts
- [x] **T8.5** Reminders
- [x] **T8.6** Offers
- [x] **T8.7** Dashboard

## Phase 9 — Cover letters
- [x] **T9.1** Letter logic
- [x] **T9.2** Letter action + dialog
- [x] **T9.3** Letter workspace + PDF

## Phase 10 — Insights
- [x] **T10.1** Metrics queries
- [x] **T10.2** Insights UI

## Phase 11 — Billing
- [x] **T11.1** Usage & gating UI
- [x] **T11.2** Checkout & portal
- [x] **T11.3** Webhook
- [x] **T11.4** DOCX export (Pro)

## Phase 12 — Marketing site
- [x] **T12.1** Homepage structure
- [x] **T12.2** Interactive demo
- [x] **T12.3** Pricing page
- [x] **T12.4** Free tools
- [x] **T12.5** SEO & content plumbing
- [x] **T12.6** Legal, consent & welcome email

## Phase 13 — Launch readiness
- [x] **T13.1** Account & trust
- [x] **T13.2** Hardening
- [x] **T13.3** E2E happy path
- [x] **T13.4** Production deploy guards + first deploy (rest moved to T13.4b)

## Phase Q — Core quality (before public launch)
- [x] **TQ.1** Requirement states (truthful match panel)
- [x] **TQ.2** Labels and counting that agree
- [x] **TQ.3** Better writing advice
- [x] **TQ.4** Summary guard
- [x] **TQ.5** Submitted versions are frozen
- [x] **TQ.6** Mobile shell and overflow
- [x] **TQ.7** Mobile lists and job header
- [x] **TQ.8** Library and editor density
- [x] **TQ.9** State-based primary action
- [x] **TQ.10** Dashboard with a job to do
- [x] **TQ.11** Real preview and strict fit
- [x] **TQ.12** Save before export, identical outputs
- [x] **TQ.13** Workspace navigation and recovery

## Phase S — Revisions from this week
- [x] **TS.1** Turn the week's notes into tasks
- [x] **TS.2** Short board cards
- [x] **TS.3** Sidebar usage stays put
- [x] **TS.4** Analyses left drops by one
- [x] **TS.5** New job paste and a blank form
- T13.4b waits until TS.2–TS.5 are ticked.

## Phase R — Before the formal beta
- [x] **TR.1** Grounded bullet rewrite
- [x] **TR.2** Choose the wording for this job
- [x] **TR.3** Resume email
- [x] **TR.4** Messy import opens the review
- [x] **TR.5** Default apply-by date
- [x] **TR.6** Plan & billing spacing
- [x] **TR.7** Start from an empty library
- Phase R is done. A linked inbox stays a note.

## Writer gaps (not the beta queue)
- [x] **TB.1** Writer tailoring gaps
- The formal beta is T13.5a. Model-led stays a closed benchmark (D-38).

## Production and launch
- [x] **T13.4b** Separate production environment
- [ ] **T13.5a** Private beta (5–10 people)
- [ ] **TQ.14** Behaviour test pass
- [ ] **TQ.15** Fix what testers hit
- [ ] **T13.5b** Public launch

## Notes

- **2026-12-04 TB.1:** The writer names an overstated action, a posting credential left off the page, a measured resume over the ceiling, and why a role was left off. The line stays, the skills list is not filled in, and the library row stays. Close-out lint, typecheck, and tests passed. The saved P001 food-plant summary is named. A live tailor was not sent.
- **2026-12-04 TR.7:** An empty library asks for a role, then a bullet the person types. Saving stores that role and does not call the model. Import and Add manually stay. The sign-in email was unchanged. Checked signed in at desktop width and at 375px. The test role was removed, and Returning was loaded afterward.
- **2026-12-04 TR.6:** The renewal explanation is its own block under the price buttons. "2 extra" and "Up to 40 a day" sit clear of the bars. Checked signed in at desktop width and at 375px. Currency was switched to CA$ and set back to US$. The upgrade dialog still uses one paragraph.
- **2026-12-04 TR.5:** A new job with no date starts 7 days out, and the reminder is 3 days before. Preferences set to none leaves Deadline empty. Clearing the date on a job dismisses that reminder. The checked account was set back to 7. A live analysis was not sent.
- **2026-12-03 TR.4:** One long bullet stays on the confirmation. A bad date, a missing title, and a long bullet open the review. A title shortened to fit does too. Checked through import post-processing and the step the screen calls. A live import was not sent.
- **2026-12-03 TR.3:** Resume email is separate from the sign-in address. Blank prints the sign-in address. A saved address is what a new tailor stores and what the PDF prints. The check address was cleared afterward. A live tailor was not sent.
- **2026-12-03 TR.2:** Choose wording stays closed until opened. A saved headline, summary, and bullet stay on that job, a second job stays automatic, and Use automatic wording clears the choice. The library text was unchanged. A live tailor was not sent.
- **2026-12-03 Wording choice:** Tailor keeps choosing the headline, summary, and bullet wording automatically. A manual pick for one job is optional.
- **2026-11-29 Writer default:** The frozen 18-pair regression is the reason the writer is the tailor. `TAILOR_PIPELINE=legacy` keeps the previous path. The comparison folder is unchanged. PDF line breaks and the analysis `UNKNOWN` employment type were fixed after that run and are not part of its scores.
- **2026-11-27 Held-out regression:** The ten-case run is frozen. Seven writer drafts beat production, two were ties, and P018's production analysis failed. `WRITER_ONLY_TAILOR` stays off. The production tailor is unchanged. Not a task yet.
- **2026-11-27 Held-out comparison prepared:** The four-arm held-out run is ready and has not been sent. A review with nothing blocking is reported as "no blocking findings detected," which is not a certification. P001's food-plant attribution and P011's stored date are diagnostic misses in `benchmarks/editorial/DIAGNOSTIC-MISSES.md` and are not prompt text. Not a task yet.
- **2026-11-26 Editorial comparison:** The experiment branch now runs production, the writer draft, the reviewed draft, and the direct baseline on the same normalized library. The three-case preview is the first run that can be authorized. The held-out ten stay sealed. No paid call was sent. Not a task yet.
- **2026-11-19 Admin and tailoring review:** The current app is the main snapshot. Admin is still the placeholder, and the tailoring checks on `bench/write-verify` and `feat/job-questions` have not been reviewed. Not a task yet.
- **2026-11-18 Find jobs:** A page that searches licensed boards and saves a fitting listing as a normal job is logged in `docs/Feedback.md`. Indeed’s public search API is closed. Not a task yet.
- **2026-11-15 Offsite tailored resume:** Documents can only add a resume RoleRefine tailored. Uploading one made elsewhere, as the file that was sent, is logged in `docs/Feedback.md`. Not a task yet.
- **2026-11-14 Outcome-first reading:** The new prompt cost $0.5549 on the same ten cases. It recovered the availability result, Timberline, and several summaries. FERPA and the electrical licence were still missing, and some bullets stayed fragments. Direct Claude and the outcome-first prompt were even. TB.1 stays open.

- **2026-11-13 Outcome-first prompt:** The model-led experiment now uses the outcome-first editorial prompt (`outcome-first-v1`). Production tailoring still uses its own prompt. No paid call was sent for the new prompt.

- **2026-11-13 Ten-case reading:** Arms A and B cost $0.7293 and arm C cost $0.4504. Every fitted resume measured one page and the fitter dropped nothing. Direct Claude kept more quantified evidence on the longer careers. Model-led avoided several broken summaries and headings. FERPA, the 84% to 92% availability result, and Timberline were still missing on model-led pages. TB.1 stays open.

- **2026-11-13 Evaluation plan:** Ten cases share one normalized library for both RoleRefine arms and the original resume for direct Claude. The worst-case estimate is about $3.55. No paid call was sent. TB.1 stays open.

- **2026-11-13 Model-led composer:** The experiment keeps Claude’s validated lines, including two grounded lines that share a source, and records an omit, a duplicate, or a missing draft. It does not score keywords or apply an estimated page budget. A claimed skills section is checked and sent back to the model. Page count is measured before any line is removed. Production composition is unchanged. Not a close of TB.1.

- **2026-11-13 Tailoring acceptance:** TB.1 is judged against `docs/12-TAILORING-ACCEPTANCE.md`. The boxes stay open. Production composition still drops a second grounded line that shares a source. The model-led arm on the four diagnostic cases cost $0.1610 and is not a close of the task.

- **2026-11-11 Phase R:** TR.1 is done. The library rewrite, Find missing details, headlines and summaries, and saved wording shipped on 2026-11-09. The tailor already chooses a saved variant, the library bullet, or a new line. Still to build, in order: the person chooses that combination (TR.2), a resume email separate from sign-in (TR.3), a messy import opening the review (TR.4), a 7-day apply-by default (TR.5), Plan & billing spacing (TR.6), and a guided empty library (TR.7). A linked inbox stays a note.
- **2026-11-11 Privacy policy:** `/privacy` now describes the live flows: production database in AWS ca-central-1, Vercel functions in `iad1`, Anthropic commercial API terms checked the same day, PostHog click tracking left on, and deletion that leaves Stripe, feedback, testimonials, the send log, and waitlist emails. No public privacy mailbox and no mailing address are published. Terms were left as they were.
- **2026-11-10 Strategy:** The tailor records a job-specific strategy before the bullets: which entries lead, support, or stay off, and how many lines each one should have. Composition follows that allocation. Keyword ranking does not replace it. One editorial call can change the selection when the draft disagrees with the strategy or the ranking is a close call. A draft that already matches a clear strategy makes no extra call. The library is not written.
- **2026-11-10 Same role:** Imported records of one job or project stay in the library and share one resume heading. A bullet may cite facts from any of those records. A second project stays off a one-page resume when stronger entries already show that evidence, and a shipped project outranks one that only shares a keyword. On one page, a role that matches the posting less keeps two bullets. The regular PDF layout is measured against the chosen length. The library is not merged or deleted.
- **2026-11-10 Tailoring:** A bullet may combine up to five sources from the same entry. The guard keeps the line when every claim is in those sources, and puts the sources back when it is not. Familiarity, use, coursework, a project, and professional experience stay distinct. A summary sentence needs the same support and may combine roles. Page space follows relevance, with a 14- or 22-line budget. One revision call runs when a must-have requirement has direct evidence the draft left off, or a selected line hides job-relevant facts its sources state. Restoring a combined line splits it back into those sources. The library is not written. Repair and revision do not use a second tailored-resume allowance.
- **2026-11-09 Tailoring:** A tailor now saves a finished resume. Rewritten bullets are already the page wording, with a specific why when one was recorded. A vague note is dropped. One repair call can replace a line the guard reverted, and it does not take a second credit. The library is not written. The match labels are Met, Not on this resume, Needs review, and Not demonstrated. Live `npm run evals` was not re-run.
- **2026-11-09 Getting started:** The four-step checklist stays until a library entry, a job, a ready resume, and an export are done. It uses the same card as the search dashboard. Finishing the steps shows the success line and replaces the checklist with that dashboard.
- **2026-11-09 Dashboard:** The page leads with a new job or the library, then continue-where-you-left-off for a resume still being written or a Saved job. An applied job is not asked to review its resume. Needs your attention is reminders, deadlines, interviews, and offers. Recent applications is one row per job. The Jobs toolbar no longer repeats New job; the header and the empty board still have it.
- **2026-11-09 Header New job:** The header has New job before the reminders bell. It opens a blank posting form. The Jobs toolbar does not repeat it.
- **2026-11-09 Phase R:** T13.5a is deferred, not closed. Friends can keep using the live app, and notes still go in `docs/Feedback.md`. The formal 5–10 person pass waits until the library and tailoring tasks are done. TR.1 is the first of those tasks. Building a library from nothing, with no resume to import, is logged in `docs/Feedback.md`. Not a task yet.
- **2026-11-08 T13.4b:** Production uses `rolerefine-prod` in Canada on Vercel Pro, with live Stripe. A CA$32.77 charge upgraded the account to Pro; the refund and an immediate cancel returned it to Free. PostHog project 672487 is on Vercel Production. The local `.env` PostHog key stays the placeholder. `MAILING_ADDRESS` stays unset until a PO box. No new founding coupon. Deploy `fa8bea1` fixed the board-title type error that had failed the build.
- **2026-11-07 Library variants:** Completeness names the whole profile check when only the headline is empty. Bullet advice is the strength checks, including a number and an action verb. Approved headlines, summaries, and bullet variants, chosen per job with a reason, are logged in `docs/Feedback.md`. Not a task yet.
- **2026-11-07 Jobs board density:** Columns are 320px, about 480px tall when empty, and grow with their cards. The card title is the role, the place line drops a street, and a score reads "Match N of 100". Checked signed in. Move to… → Closed opened the close dialog and was cancelled, so the job stayed Saved. A cross-column drop was not completed.
- **2026-11-07 Jobs board layout:** Columns are equal surfaces with a sticky header and a full-height drop area. Cards lead with the title, then the company, and the next step is a text link. Search updates as you type. Filters open from one control, and active filters are chips. New job stays beside Board and List. The header keeps the reminders bell and the account menu. Checked signed in on the board, the list, and a 375px width.
- **2026-11-07 Import confirmation tests:** The confirmation tests count sections and flag a blank or over-long bullet. A wider set that runs a person’s input, and opening the full review when enough checks fail, is logged in `docs/Feedback.md`. Not a task yet.
- **2026-11-07 Inbox updates:** Nothing reads Gmail or another linked mailbox, and nothing updates a job from employer mail. That assistant is logged in `docs/Feedback.md`. Not a task yet.
- **2026-11-07 Default apply-by date:** New job leaves Deadline empty, so no reminder is created. A 7-day default, with the reminder still 3 days before, and a Preferences control for that default, is logged in `docs/Feedback.md`. Not a task yet.
- **2026-11-07 Plan & billing copy:** On a Pro account the renewal explanation is one dense paragraph under the price buttons, and the usage notes sit tight against the bars. Logged in `docs/Feedback.md`. Not a task yet.
- **2026-11-06 Dev snapshots:** `/dev` and `npm run dev:scenario` load `new`, `library`, `job`, `ready`, or `returning` onto `SEED_USER_ID`. `npm run dev:login` prints a magic link and does not send email. `npm run db:seed` is unchanged. How to walk them by hand is in `11-MANUAL-TESTING.md`. `/dev` was opened signed in on 2026-11-07. No snapshot was loaded. The local database was missing `User.billingCurrency`; `npm run db:deploy` applied `20261105063000_billing_currency`.
- **2026-11-05 D-33:** Pro is US$24 or CA$29 a month, and US$59 or CA$75 every 90 days. The founding discount is not offered to anyone. Checkout charges the list price. Job analyses are 30/200 a month, with a daily cap of 10/40. Stripe Prices at these four amounts still have to be created before checkout charges what the page shows. A signed-in purchase was not run.
- **2026-11-02 D-32:** Pro is CA$19/month or CA$45 per 90 days. Founding prices are CA$11.40 and CA$27. The FAQ and JSON-LD say CAD. Stripe Prices still have to be created in CAD before a checkout charges the amount on the page. Superseded by D-33.
- **2026-10-27 TS.4:** One saved analysis reduces analyses left today by 1. A failed analysis does not. An unsaved success is released before a retry, so the retry is not a second charge. A signed-in click-through was not done.
- **2026-10-27 TS.5:** A long paste scrolls inside the text area. New job clears a preserved “Analyzing the posting” screen and does not run analysis again. A signed-in click-through was not done.
- **2026-10-27 TS.3:** The sidebar stays one viewport tall, so the usage line stays at the bottom of the screen while a long posting scrolls. A signed-in click-through was not done.
- **2026-10-27 TS.2:** A board card shows the company, the title, and the next action, plus one line. A Soon or Past deadline wins; otherwise the line is the match score. Priority, submitted, and archived stay. A signed-in click-through was not done.
- **2026-10-27 TQ.13:** Excluded resume items collapse per section. A jump bar reaches Summary, the entry sections, and Skills. Undo waits 8 seconds for a bullet, entry, skill, contact, interview, or job. Account delete is unchanged. A failed tailor or letter shows Retry and does not look finished. A signed-in click-through was not done.
- **2026-10-27 TS.1:** Library density, Documents, version titles, one-page fit, and the template preview stay in the tasks that already shipped. Scraping a posting URL stays in 1.1. A match before tailoring is not a 1.0 feature. TS.2–TS.5 are the remaining notes.
- **2026-10-27 TQ.12:** Copy, PDF, and DOCX wait for a pending save. A failed save is not exported. Leaving a dirty editor warns. The template control updates the preview before the preference is saved. A parity test compares the copy lines with the DOCX text. A signed-in click-through was not done.
- **2026-10-27 TQ.11:** Preview loads the same PDF as the download and does not set exportedAt. A 1-page target tightens compact spacing, then links on one line, then the template minimum font. If it is still over, Preview shows “Over by N lines” and up to three bullets to turn off. A signed-in click-through was not done.
- **2026-10-27 TQ.10:** The returning dashboard is a summary strip and one dated action list. With the seed clock the top action is the interview in 30 hours, linked to that job’s Interviews tab. Getting started stays until onboarding is done. A signed-in click-through was not done.
- **2026-10-27 TQ.9:** Each job has one next step from `nextAction`. Screening follows Applied. Accepted opens the offer only when one is saved. Rejected, Withdrawn, and No response have no button. The same action is on the header, the board card, and the company cell in the list. Documents shows a badge of ready resume and letter versions, hidden at zero. Preview & export opens that resume; a real PDF preview stays on TQ.11. A signed-in click-through was not done.
- **2026-10-26 D-31:** T13.4b is no longer in progress. TQ.9–TQ.13 come first. While those are built, use the app and log changes in `docs/Feedback.md`. Phase S (TS.1, then one task per remaining note) finishes before the production split. The private beta starts after Phase S and T13.4b. `www.rolerefine.ca` stays on the shared database until then.
- **2026-10-26 TQ.8:** The library uses the wide content width. A bullet row is the text, the meter, and the actions on one line (28px on desktop). Under `md`, move and delete are one menu. Weakest bullets open to a shape example; a missing number stays “[a number you have]”. Default summary is 18px semibold. All 20 bullets of a test library fit in one 900px desktop viewport. A physical phone was not used.
- **2026-10-25 TQ.7:** Under `md`, contacts are cards and job filters sit behind Filters. The job header is the title, company, status, and Open Documents. Priority and the posting URL are on Overview. At 375×667 the first screen of /jobs showed a job, and /contacts did not scroll sideways.
- **2026-10-25 TQ.6:** Playwright overflow check passed at 375 and 390 on every signed-in app route. The header is an account icon; the email is inside the menu. Feedback is in that menu on a phone and in the sidebar on a wider screen. A 390×480 browser viewport kept the feedback form on screen. A physical phone with the on-screen keyboard was not used.
- **2026-10-25 TQ.5:** Marking a resume or letter submitted stamps `submittedAt` and freezes that version. The card title is the saved label, or "{Company} — {date}". Create revision copies it into the next version number with no model call. A frozen PDF or DOCX keeps the file timestamp at `submittedAt`.
- **2026-10-25 TQ.4:** G12 drops a summary sentence whose "N years" claim exceeds the whole years from snapshot dates (round down), or whose numbers are not in the library and are not that tenure. All sentences failing falls back to the library default. Eval `2026-10-25T08-18-58-443Z`: average resume reverts 0.00; the Birchlane "three years" / "worked directly with product squads" summary did not recur in `frontend-dev__product`. Six TAILOR bonus credits were granted on the seed account so the 24-pair run could start (plan remaining was 20).
- **2026-10-25 TQ.3:** The meter accepts Completed, Processed, Reconciled, Prepared, and the other operational openers in the eval fixtures. A missing number says “If you have a number for this, add it”; a spelled-out figure says to write it as a digit. 44 bullets (eval fixtures plus the Avery Lang seed) have expected tiers. The seeded thesis bullet is Good. Strong or better stays 3 of 9. WordPress counts as a known tool.
- **2026-10-25 TQ.2:** Deadline reminders read “Deadline in 3 days: {company}” and show the deadline date. Soon stays ordinary text; Overdue and red wait until that date is before today. Insights Applied, Responded, and Interviewed match the funnel (all-time seed view: 7, 5 responded, 4 of 7). The response percent still leaves out the last 7 days. Library completeness is separate from bullet strength. The signed-in library showed 100% complete and 3 of 9 bullets Strong or better.
- **2026-10-25 TQ.1:** The match panel recomputes In this resume / In your library / Needs review / No evidence found as you edit. G9 stores unassessed, older "Not assessed." rows read the same way, and those requirements are left out of new scores. Include turns excluded evidence back on without a new tailor. The stored score does not change while you edit.
- **2026-10-25 Phase Q:** Added after an outside UX review (D-28). T13.4 split: the code and first deploy are done; the production environment work is T13.4b, scheduled after the trust and mobile fixes and before the private beta (T13.5a). T13.5 is now T13.5a (private beta) and T13.5b (public launch). No new features until Phase Q is done.
- **2026-10-23 T13.4:** Code is in: `vercel.json` runs `npm run db:deploy && next build`; Preview does not send mail; Production refuses a test Stripe key, a seed user id, and an http app URL. `vercelProductionIssues()` lists the Production secrets. Production deploy of `3956461` is Ready on `https://www.rolerefine.ca` after removing `SEED_USER_ID`. Team is still Hobby. `DATABASE_URL` and `STRIPE_SECRET_KEY` are still shared across Production/Preview/Development (no `rolerefine-prod` yet). Still needed: `rolerefine-prod`, Vercel Pro, live Stripe + webhook, Resend domain, PostHog prod, auth URLs, a real purchase then refund.
- **2026-10-23 T13.3:** Playwright happy path signs in with an admin magic link (no Resend), pastes the cs-grad fixture, then job → tailor → letter → PDF → Move to Applied. Throwaway user is deleted after. Live Anthropic; skipped if those secrets are unset. Not in CI. ~2 minutes.
- **2026-10-23 T13.2:** Branded 404 and error pages. Security checklist ticked. Ownership audit: queries/actions/routes already scoped; bonus-credit decrement now includes `userId`. Public lead forms share a 10/day IP-hash cap; magic links add 10/day per IP on top of 5/address/hour. Missing IP fails closed in production.
- **2026-10-23 T13.1:** Settings → Data exports `rolerefine-export.json` and deletes the account after typing DELETE (Stripe cancel, then the user row, then the auth user). Accepted offers can collect an unpublished testimonial; Pause opens the billing portal only when a Stripe customer exists. The homepage founder note stays the initial M until `public/founder.jpg` is added. Sign-in links are generated by Supabase and sent with Resend, five per address per hour.
- **2026-10-23 T12.6:** `/privacy` and `/terms` are a plain-language draft (not a legal opinion): no minimum age, no cross-border transfer list, and no fair-dealing clause. Preferences saves timezone, reminder and weekly switches (not sent in 1.0), and marketing consent with the exact wording and timestamp. Welcome sends once on account create from `hello@mail.rolerefine.ca`; the placeholder mailing address is omitted. A real street address or PO box is still required before any commercial email. Export and delete stay on `/about#contact` until T13.1.
- **2026-10-22 T12.5:** Sitemap, robots, canonicals, and a title on every route. `/about` and `/changelog` (one MDX note) are in the footer. Homepage JSON-LD adds SoftwareApplication offers from `plans.ts`. Contact is `/about#contact` (no public mailbox). Privacy and Terms stay “Coming soon” for T12.6. Mobile Lighthouse on a production build: SEO 100, accessibility 100, performance 73, LCP 3.5 s. The demo, Turnstile, and PostHog load later. The rest of the gap is homepage hydration and stays deferred.
- **2026-10-22 T12.4:** `/tools/ats-keyword-checker` runs ANALYZE as `FREE_TOOL` after Turnstile and a 3/day IP-hash cap. Coverage uses the same matcher as the workspace. “Email me this report” upserts a `Lead` (`tool:keyword-checker`) and does not send mail or store the paste. `/tools/bullet-strength` reuses `bulletStrength()` with no AI. Header and footer Free tools go here.
- **2026-10-22 T12.3:** `/pricing` is the full comparison. The monthly/90-day toggle updates the Pro price on the cards and in the table. Rows come from `plans.ts` (1.0 meters and entitlements; prep kits, bullet coach, and target profiles wait for 1.1). Founding copy uses the 40% from `FOUNDING_DISCOUNT_PERCENT` (US$11.40 / US$27). JSON-LD is SoftwareApplication offers plus FAQPage. Header and footer Pricing go here.
- **2026-10-22 T12.2:** Homepage section 6 and `/demo` tailor from nine pre-generated fixtures (cs-grad, bi-analyst, retail-changer × junior-dev, data-analyst, frontend). The page makes no model calls. Hero library, resume, and match scenes share one height so the page below stays put on a phone. Changing the candidate or job clears the screen-reader “ready” announcement.
- **2026-10-22 T12.1:** `/` is the marketing homepage (sections 1–5, 7, 8, 10–14). Waitlist stays at `/waitlist`. Signed-in CTAs go to Dashboard; signed-out go to `/sign-in?next=/library/import`. Product shots are live UI miniatures, not PNG captures. Section 6 (demo) is T12.2; `/pricing` is the homepage preview until T12.3. Founder photo is the initial M until T13.1.
- **2026-10-22 T11.4:** Resume and letter DOCX use the same section order as the PDF. Pro downloads from `/api/resumes/[id]/docx` and `/api/letters/[id]/docx`. Free shows a lock and Upgrade. The Civic Studio resume downloaded as `Avery-Lang-Civic-Studio-Product-Designer.docx`. The seed has no cover letter, so the letter file was checked in unit tests only.
- **2026-10-22 T11.3:** `/api/stripe/webhook` verifies the signature, records `StripeEvent` first, and ignores a replay. Checkout links the customer and subscription and sets founding when that coupon applied. Active or trialing is Pro; anything else is Free. Cancel at period end stays Pro until Stripe is no longer active or trialing. Period end comes from the first subscription item. A past-due or unpaid subscription shows the payment-failed banner. A live upgrade through `stripe listen` was not run in this session.
- **2026-10-22 T11.2:** Monthly and 90-day Checkout, plus Manage subscription once a Stripe customer exists. The founding coupon applies only when the email is a Lead with foundingOffer and the coupon can still be redeemed. Other sessions allow a promotion code. In development, a real `sk_test_` key shows a price preview so one account can open both totals and go back without paying. One test-card payment (4242…) then the portal switches intervals. Placeholder env values that contain `...` are treated as unset. The plan still changes only in the T11.3 webhook. The dev `.env` still has the example Stripe placeholders, so a hosted Checkout page was not opened. The settings page showed Monthly, US$19 and 90 days, US$45.
- **2026-10-22 T11.1:** The usage pill is tailored resumes this UTC month, and it links to `/settings?tab=plan`. Extra credits show on the pill when any remain, and they are not folded into the allowance. Plan & billing shows the plan, the interval and renewal or end date when those are set, and bars for tailored resumes, cover letters, resume imports, and job analyses. Upgrade names the limit, including the Free and Pro allowances for a quota. Checkout and Manage subscription stay on T11.2. Prep kits and bullet coach stay off this screen. The dev account’s Pro view showed 51 of 80 tailored resumes, 12 of 60 letters, 2 of 20 imports, and 24 of 60 analyses today.
- **2026-10-22 T10.2:** Insights is 30 days, 90 days, or all time. 30 days is the page with no query. Tiles, the funnel (share of the previous stage), and stacked weekly bars are on every plan. What’s working is Pro. Free sees a blurred preview, and Upgrade opens the modal. A group under 5 applications stays hidden. The dev account’s all-time view showed Not tailored at 33% based on 6 applications. The activity streak stays on Phase 15.
- **2026-10-22 T10.1:** Insights rates are computed per user from `appliedAt` in range: response uses 7×24 hours, interview counts any interview row, and offer counts status Offer or Accepted or an offer event. Breakdowns under 5 applications are omitted. Weekly bars are Monday-start weeks in the user's timezone, tailored against not. The activity streak stays on Phase 15. The Insights page stays a placeholder until T10.2.
- **2026-10-22 T9.3:** The letter workspace edits greeting, paragraphs, closing, and signature, with source chips and a 1.5s autosave. Copy text and the PDF are greeting, included paragraphs, closing, then signature, named `First-Last-Company-Title-Letter.pdf`. Mark as submitted sets this version and does not change status. DOCX stays locked. The five no-WHY letters from T9.1 (`2026-10-22T07-51-35-901Z`) still had no invented company facts; the prompt was not changed.
- **2026-10-22 T9.2:** Write cover letter is on Documents. The dialog takes tone, length, recipient, why, and an optional READY resume. Focus refs are remapped onto the library snapshot for this letter. Version cards list v#, date, tone, length, template, and ratings. Open still goes to the placeholder. A second write under 5 minutes is refused, and a failed write is not charged. The editor and PDF stay on T9.3.
- **2026-10-22 T9.1:** The letter guard is L1–L4. A paragraph that cited WHY and has no other source stays, with `needsWhy`. Greeting and signature come from the profile and the recipient. The closing keeps the model's words. `npm run evals` writes a letter on even pairs, alternating a WHY note and none. Five no-WHY letters in `2026-10-22T07-51-35-901Z` stayed inside the posting. Average letter reverts 0.75. Resume reverts 0.00. The write action is T9.2.
- **2026-10-22 T8.7:** Dashboard is Today, nudges, pipeline counts, this week, and five recent jobs. Getting started stays until four steps are done, then one success line. A stage count opens `/jobs?stage=` (one column; All stages clears it). The seed replaces that user's jobs with 8 jobs, 4 contacts, 3 interviews, 5 reminders, 1 offer, and 2 READY resumes. The seeded library is 100%, so the health line stays hidden. A wider layout can wait.
- **2026-10-22 T8.6:** One offer per job on `?tab=offer`. The first save writes Offer received and moves Saved, Applied, Screening, or Interviewing to Offer through the pipeline. Respond-by is UTC midnight; the reminder is two calendar days earlier and moves or clears with that date. The offer decision does not change job status. Congratulations shows only when status becomes Accepted, with no fade under reduced motion. Testimonial and pause stay on T13.1.
- **2026-10-21 T8.5:** Reminders stay in the app (bell, Dashboard Today, `?tab=reminders`). They are not device notifications. Snooze is exactly 24 hours from now. A custom reminder is a title (120) and a calendar date at noon in the user's timezone. Dismissed rows stay stored and leave the lists. A deadline or interview date change can replace a snooze on that automatic reminder. Offer reminders stay on T8.6. The rest of the dashboard stays on T8.7.
- **2026-10-21 T8.4:** Contacts are `?tab=contacts` and `/contacts`. A follow-up can name a linked contact (`JobEvent.contactId`, cleared if the contact is deleted). Log outreach is a follow-up for today at noon in the user's timezone. `lastContactedAt` is the latest follow-up for that person. Interviewers stay free text. Seed contacts stay on T8.7.
- **2026-10-21 T8.3:** Interviews are `?tab=interviews`. The first dated interview moves Saved, Applied, or Screening to Interviewing and does not set `appliedAt`. A reminder is due 24 hours before; a thank-you is only when the interview is today in the user's timezone. The first outcome writes one completed event. Changing the date does not add a second scheduled event. Delete leaves the timeline lines and does not move status back. Reminders UI is T8.5. Interviewers stay free text until T8.4.
- **2026-10-21 T8.2:** Timeline is `?tab=timeline`. Manual entries are follow-up, call, email, note, and other; the date is noon in the user's timezone. Hide automatic events is the `events=manual` filter. Details cap is 2,000 characters. A contact on a follow-up waits for T8.4.
- **2026-10-21 T8.1:** The board is the default jobs page; the list is `?view=list`. Card order is a float midpoint in `board-order.ts` (no `fractional-indexing` package). Below `md`, one column and a stage picker; Move to… is the keyboard and phone path. Same-stage drag writes `boardOrder` only. A 30-card drag was not run; the dev account has three jobs.
- **2026-10-21 M3:** Checked by hand. Feedback fixes are on main. Follow-up: the library layout (controls beside the text) was left for later.
- **2026-10-21 T7.2:** Copy text uses the resume on screen. Free locks Modern, Compact, and DOCX. Mark as submitted sets this version and does not change status. The first PDF export asks to move to Applied only while the job is still Saved, and Yes goes through the pipeline. DOCX file generation stays on T11.4.
- **2026-10-21 T7.1:** Classic, Modern, and Compact PDFs download from `/api/resumes/[id]/pdf`. Free falls back to Classic. A seed-sized resume and the saved dev resume fit one Letter page, and copied text stays in section order. `runtime` is not exported because `cacheComponents` rejects it. Copy text, the template switch, and mark as submitted stay in T7.2.
- **2026-10-21 T6.6:** `npm run evals` runs 4 libraries × 6 postings (ANALYZE + TAILOR + guard + score). Cover letters wait for T9.1. The first run cost about $0.48 with average reverts 0.00. Two summaries overstated tenure and "worked directly with product squads"; the prompt was not changed. Calls count against `SEED_USER_ID` quota.
- **2026-10-21 T6.5:** The match score stays the library score from tailoring. Keyword coverage updates as you edit. Add to library is only on a missing requirement, the bullet starts empty, and Tailor again opens Documents. The mobile Export tab waits for T7.1.
- **2026-10-20 T6.4:** The workspace autosaves. Titles, employers, and dates stay on the snapshot. On Documents, Open is the left action and the version title opens the resume. PDF download waits for T7.1.
- **2026-10-20 T6.3:** `tailorResume` saves the next version as PENDING, then READY with a `RESUME_TAILORED` event. A second tailor while one is under 5 minutes old is CONFLICT. A failed model call is FAILED and does not use quota. Documents lists the versions. Open still goes to the workspace placeholder. Cover letters stay on T9. A live model call was not run: the dev database had no users.
- **2026-10-20 T6.2:** `validateTailorOutput` runs G1–G11. `reverts` counts G4 and G5 only. `$50` and `50` differ; `1,000` matches `1000`. A posting with no requirements scores null. Plain text is included content only, in section order, with no RoleRefine branding.
- **2026-10-20 T6.1:** `serializeLibrary(library, takenAt)` is pure. Prompt text uses E/S refs. Email, phone, location, links, and entry URLs stay on the snapshot. A year-only end date sorts as December, a year-only start as January. Newlines in a summary or bullet become one space in the text; the snapshot keeps the original.
- **2026-10-20 T5.4:** The jobs list is the page until the board (T8.1). Filters and sort stay in the URL. Default sort is last activity, newest first. Inline status uses the pipeline. Archive selected leaves status alone. Match score is the best READY tailored resume, or a dash. A deadline within 3 days in the user’s timezone is marked Soon.
- **2026-10-20 T5.3:** Job overview: status goes through `applyStatusChange` (a closed stage asks for an optional reason). Edit details is title, company, location, and URL. The details form saves on blur; changing the deadline moves the open automatic reminder to 3 days before, and clearing it dismisses that reminder. Submitted documents wait for tailored resumes and letters.
- **2026-10-20 T5.2:** `applyStatusChange` is the only status write. `appliedAt`, `firstResponseAt`, and `closedAt` are set once. The same status again adds no reminder and does not change `appliedAt`. The follow-up is due 7×24 hours after the first move to Applied. `submittedResumeId` is the latest exported READY resume, only on that first move. Closed statuses dismiss open reminders. `planColumnMove` is pure; the drag write waits for T8.1.
- **2026-10-20 T5.1:** `createJob` saves the posting first, then analyses it. A failed call leaves the job FAILED with Retry and does not use the daily analysis. Title, company, location, work mode, employment, salary, and reference number are filled only while those fields are still empty. A deadline stores a reminder for 3 days before. Checked three public postings: NearSource (hourly contract), CSIS library technician, and CSIS communications analyst.
- **2026-10-20 T4.3:** Review saves only checked items. Replace deletes entries and skills first. Append skips a skill name already in the library. The sign-in email is never imported. Nothing checked refuses the save. While `onboardingCompletedAt` is null, save goes to Dashboard.
- **2026-10-20 T4.2:** `extractResume` reads a PDF, DOCX, or paste and returns a review payload. Nothing is saved until T4.3. A bad file is `VALIDATION` and does not use quota. Bullets over 400 stay and are flagged `long`. `npm run ai:import -- <path>` is the dev check. Older `.doc` files need to be `.docx` first.
- **2026-10-20 T4.1:** `runStructured` is the only model call and writes an `AiCall` (tokens, `costMicros`) for every attempt, including failures. Quotas are a UTC month except ANALYZE (UTC day). Bonus credits are soonest-expiry first, never-expiring last. `npm run ai:analyze` is the dev check and counts as one daily analysis. Haiku prompts over 100k tokens use the higher price.
- **2026-10-19 T3.6:** Dev seed replaces the SEED_USER_ID library only (profile header, 3 roles, 2 projects, 1 degree, 15 skills, weak through excellent bullets). Email stays the sign-in address. Jobs and the rest wait for T8.7. An account with no entries and no skills shows “Your library is empty” (Import a resume / Add manually). The seed reads env itself; `tsx` runs it. Pooler transaction flakes (P2028) retry once.
- **2026-10-19 T3.5:** Bullet strength is deterministic (verb, metric, 8–32 words, no first person, no filler, skill or known tool). Tiers 0–2 Weak through 6 Excellent; meter fills 1–5 segments; fixes name the next tier. Health is five checks at 20% each. AI reading and analysis stays later: import (T4), posting analysis (T5), tailoring (T6), bullet coach (1.1).
- **2026-10-19 T3.4:** Skills on `/library`: chips grouped by category (no category last). Name max 50, category max 40, blank category stores none. Autocomplete is the user's categories plus Languages, Frameworks, Tools, Cloud, Data, Soft skills; a case-only match keeps the existing spelling. Duplicate names ignoring case return CONFLICT. Delete has no confirm. Move up/down stays inside the category.
- **2026-10-19 T3.3:** Bullets on `/library`: inline edit (Enter/blur saves, Esc cancels, 400 counter), add, delete with no confirm, move up/down, optimistic rollback. Text trimmed and required, max 400. `tags` stays empty. Strength meters are T3.5.
- **2026-10-19 T3.2:** Entry sections on `/library`: add, edit, delete, move up/down. Caps title 120, organization 120, location 80, URL 300 http(s). Dates `YYYY` or `YYYY-MM` (1900–2099); current stores no end date. Bullets stay read-only until T3.3. Summary stays 2,000.
- **2026-10-19 T3.1:** Library profile card + dialog on `/library`. Email is the sign-in address (read-only). Summary cap 2,000 (source text); tailored resume summary stays 800. Links must be http(s), max 5. Settings profile still a placeholder.
- **2026-10-18 T2.2:** Waitlist on `/` + `/waitlist`; Turnstile + CASL consent → `Lead` upsert; PostHog cookieless (`lead_captured` server-side, no email); demo GIF placeholder; share `?ref=waitlist-<shortid>`. Dup emails upsert without error. Prod: www.rolerefine.ca. Add rolerefine.ca to Turnstile allowed hostnames if captcha fails in prod.
- **2026-10-17 T2.1:** Wordmark SVG + React component; pine "R" favicon/apple-icon; shared `brandOgImage` (`next/og`) + opengraph/twitter images; marketing header/footer + `(marketing)` shell. Footer/newsletter/socials omitted until later. **Q-1 clearance (agent web check, not legal advice):** no live DNS for rolerefine.com/.ca/getrolerefine.com (likely free to register — buy them); no obvious CIPO/USPTO hit for exact "RoleRefine"; nearby: Emergent AI **RoleRefiner** (JD tool), a LinkedIn hobby "RoleRefine" JD rewriter, UK **ROLEFINE LIMITED** (unrelated). Social handles deferred until site complete. Official CIPO/USPTO knockout + domain purchase still on you.
- **2026-10-17 T1.3:** App shell (sidebar/mobile sheet, header, usage-pill stub, upgrade store, Feedback → DB); placeholder pages for 1.0 routes + milestones/targets stubs; `instant = false` on app layout + sign-in; `allowedDevOrigins` for 127.0.0.1. Usage pill still hard-coded 0/3 until T11.1.
- **2026-10-17 T1.2:** `requireUser` / `requireAdmin` / `requireUserForAction`; lazy User upsert + Referral from `rr_ft` (incl. `source`); `setTimezone` + `signOut`; `(app)` layout + `/admin` stub; callback also accepts `token_hash`. Shell UI is T1.3.
- **2026-10-17 T1.1:** `@supabase/ssr` + clients; `src/proxy.ts` (getClaims refresh, protected redirects, `rr_ft` first-touch cookie); `/sign-in` (magic link + Google); `/auth/callback`; stub `/dashboard` for accept (replace in T1.3). `requireUser` is T1.2.
- **2026-10-17 T0.4:** Vitest 5 + Playwright smoke; `lib/result.ts` (10 codes) + 16 unit tests; CI workflow lint/typecheck/test (e2e not in CI). `@types/node` ^22 for Vitest peer.
- **2026-10-17 T0.3:** Prisma 7.10 + adapter-pg; `init` + `enable_rls` migrations (25 tables, RLS on). `env.ts` requires DB URLs + `NEXT_PUBLIC_APP_URL`; later-phase secrets optional. Vitest/CI still T0.4.
- **2026-10-17 T0.2:** shadcn (Radix nova) + brand tokens; Inter/Source Serif 4; `/styleguide` gated by `NODE_ENV` until `lib/env.ts` (T0.3). Vitest still T0.4.
- **2026-10-17 T0.1:** Next 16.4 scaffold on Node 22; remote is `MorganLay/rolereview` (`main`). `postinstall` deferred until Prisma (T0.3); Vitest lands in T0.4.
