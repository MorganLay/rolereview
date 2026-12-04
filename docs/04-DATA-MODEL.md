# 04 — Data Model

> The real schema is `prisma/schema.prisma` (26 tables, validated). This doc explains it, maps every tracking need to a field, defines the **JSON column shapes**, and specifies the **automatic side effects** that keep tracking data accurate without extra typing.
>
> Tables marked `R1.1` exist from the first migration. `WordingVariant` was added in `20261109074623_wording_variants`.

## Entity map

```
User ─┬─ Library:   Entry ── Bullet ── WordingVariant,  Skill,  TargetProfile(R1.1)
      ├─ Hunt:        Job ─┬─ JobEvent (timeline)
      │                      ├─ Interview ── Reminder
      │                      ├─ JobContact ── Contact
      │                      ├─ Reminder
      │                      ├─ Offer (0..1)
      │                      ├─ TailoredResume (versions) ← resume
      │                      ├─ CoverLetter (versions)  ← letter
      │                      └─ PrepKit (R1.1)          ← interview prep
      ├─ Metering:    AiCall, BonusCredit
      ├─ Momentum:    UserMilestone (R1.1; streaks derived)
      └─ Growth:      Referral (R1.1), Feedback, Testimonial
Not user-owned: StripeEvent, Lead, FreeToolRun, EmailLog
```

All user-owned rows carry `userId` and cascade-delete with the user (feedback and testimonials are kept anonymised: `SetNull`).

## Tracking coverage — "can I track X?"

| You want to track… | Where it lives |
|---|---|
| Every job you're considering | `Job` (title, company, location, url, rawText) |
| Where you found it | `Job.source` (+ `sourceDetail`) |
| Requisition / competition number (GC Jobs etc.) | `Job.referenceNumber` |
| Remote/hybrid/onsite, full-time/contract/co-op | `Job.workMode`, `Job.employmentType` |
| Posted salary range | `Job.salaryMin/Max/Currency/Period` |
| How excited you are about it | `Job.priority` (1–5) |
| Application deadline | `Job.deadline` (+ auto reminder). A new job with no date uses `User.applyByLeadDays` (default 7, null means none) counted from today in `User.timezone`. |
| Stage in the pipeline, board position | `Job.status`, `Job.boardOrder` |
| When you applied / first heard back / closed | `Job.appliedAt`, `firstResponseAt`, `closedAt` (set automatically) |
| Why it closed | `Job.closeReason` |
| Which resume and cover letter you actually sent | `Job.submittedResumeId`, `submittedCoverLetterId` |
| Full history (status changes, follow-ups, calls, emails, notes) | `JobEvent` timeline |
| Interview rounds, type, time, link, interviewers, prep, reflection, outcome | `Interview` |
| People: recruiters, hiring managers, referrers, interviewers | `Contact` + `JobContact.role` |
| Last time you reached out to someone | `Contact.lastContactedAt` |
| Follow-ups, thank-you notes, deadlines, interview day | `Reminder` (manual + automatic) |
| Offer details and your decision | `Offer` |
| Tailored resume versions, match score, keyword fit, quality rating | `TailoredResume` |
| Cover letter versions | `CoverLetter` |
| Interview prep questions and your notes | `PrepKit` |
| Your experience library | `Entry`, `Bullet`, `Skill` |
| Approved wording for a bullet, headline, or summary | `WordingVariant` (canonical text stays on `Bullet.text`, `User.headline`, `User.summary`) |
| Targeting presets | `TargetProfile` |
| AI usage, cost, quota | `AiCall`, `BonusCredit` |
| Milestones, weekly momentum streak | `UserMilestone`; streak derived from `JobEvent` + `TailoredResume` |
| Referrals | `Referral` |
| Where users came from | `User.signupSource/Referrer/utm*`, `Lead.utm*` |
| Marketing consent (CASL) | `User.marketingConsentAt/Text`, `Lead.marketingConsentAt/consentText` |
| Product feedback, testimonials | `Feedback`, `Testimonial` |
| Emails sent (no duplicates) | `EmailLog` |

## Key decisions

| Decision | Reason |
|---|---|
| `User.id` = Supabase auth user id | One identity; row created lazily by `requireUser()`. |
| Profile on `User` | One profile per user. |
| Resume dates are `"YYYY-MM"` / `"YYYY"` strings | Month precision; no fake days or timezones. |
| Generic `Entry` with `kind` | All sections share a shape: one editor, one query. |
| Archive is a timestamp, not a status | Keeps the final stage (e.g., REJECTED) for analytics while hiding the card. |
| `appliedAt`, `firstResponseAt`, `closedAt` on `Job` (plus the timeline) | Analytics queries stay simple and fast; the timeline keeps the full story. |
| `submittedResumeId` / `submittedCoverLetterId` | Lets the Insights answer "do tailored applications get more interviews?" |
| `TailoredResume.submittedAt` / `CoverLetter.submittedAt` | Set the first time that version is marked submitted. Content, template, and options stay frozen. A later mark does not change the stamp. |
| `TailoredResume.label` / `CoverLetter.label` | Optional version name, at most 80 characters. Blank shows "{Company} — {date}" from `createdAt` in the user's timezone. |
| `TailoredResume.librarySnapshot` | Source traceability survives later library edits. |
| `aiOutput` (immutable) vs `content` (editable) | Compare AI output to user edits for evals and prompt tuning. |
| Quotas counted from `AiCall`; an in-flight call holds a slot; a failure or a hold older than eight minutes is released | No counter drift; failures are free; full audit trail. |
| Milestone definitions live in code; streaks are computed | No balance tuning in the DB; nothing to farm. |
| No uploaded files stored | Privacy and simplicity. |
| `Lead` separate from `User` | Waitlist and free-tool emails exist before accounts do. |

## Automatic side effects (implement in the owning action; tested)

These keep the tracking data accurate without the user doing extra work. Put them in `features/jobs/pipeline.ts` (`applyStatusChange()`), called by every action that changes status (board drag, dropdown, list).

| Trigger | Side effects |
|---|---|
| Job created | `JobEvent(CREATED)`; if `deadline` → `Reminder(DEADLINE, dueAt = deadline − 3 days, title “Deadline in 3 days: {company}”)`. A blank deadline is filled from `User.applyByLeadDays` before that reminder is written. A date the person entered is kept. Null lead days leave the deadline empty and write no reminder. |
| Deadline edited | If the date changes, move each open auto `Reminder(DEADLINE)` to the new `deadline − 3 days` and refresh the title from the current company, or create that reminder when none is open. Clearing the deadline dismisses those open reminders. Completed or already dismissed reminders stay. |
| Company edited | Each open auto `Reminder(DEADLINE)` title becomes “Deadline in 3 days: {company}”. Analysis does the same when it fills the company. |
| Status → `APPLIED` (first time) | set `appliedAt`; `JobEvent(APPLIED)`; `Reminder(FOLLOW_UP, +7 days, autoCreated)`; if no `submittedResumeId` and a READY tailored resume exists → set it to the latest exported tailor and set that resume's `submittedAt` if it is still empty (user can change which version is the pointer; a stamped version stays frozen) |
| Mark resume or letter as submitted | set `Job.submittedResumeId` or `submittedCoverLetterId`; set that version's `submittedAt` if it is still empty. Does not change job status. |
| Create revision | copy the submitted version's content, snapshot, AI output, match report, options, and template into the next version number. No model call, no quota, no timeline event. The copy is editable and is not submitted. |
| Status leaves `APPLIED` to SCREENING / INTERVIEWING / OFFER / REJECTED (first time) | set `firstResponseAt`; `JobEvent(RESPONSE_RECEIVED)`; complete any open auto FOLLOW_UP reminder |
| Status → ACCEPTED / REJECTED / WITHDRAWN / NO_RESPONSE | set `closedAt`; dismiss open reminders for the job |
| Any status change | `JobEvent(STATUS_CHANGED, fromStatus, toStatus)` |
| Status → `ACCEPTED` | A short congratulations dialog on the job page, the jobs list, and the board, only when the status changes to Accepted. It fades in over 200ms. `prefers-reduced-motion` shows it without that fade. The dialog offers an optional consented testimonial (hidden once this account has one; not published until approved) and, when a Stripe customer exists, “Pause your search?” which opens the billing portal. |
| Interview created with `scheduledAt`, or later given a `scheduledAt` when it has never had one | `JobEvent(INTERVIEW_SCHEDULED)` once; `Reminder(INTERVIEW, scheduledAt − 24h)`. 24h is exactly 24×60×60×1000 ms, including across a daylight-saving change. If an open automatic interview reminder exists, its due time moves; otherwise one is created. Clearing the date dismisses that open reminder and leaves the timeline event. A later date does not write a second scheduled event. If the status is `SAVED`, `APPLIED`, or `SCREENING` → move to `INTERVIEWING` (via `applyStatusChange`) on that first date only. `INTERVIEWING`, `OFFER`, `ACCEPTED`, and the closed statuses stay. |
| Interview outcome leaves `PENDING` the first time | `JobEvent(INTERVIEW_COMPLETED)` once. A later outcome change, including back to Pending and out again, does not write another event. `Reminder(THANK_YOU, now + 2h)` when `scheduledAt` falls on today in the user's timezone. No date, or a date on another local day, skips the thank-you. |
| Interview deleted | Reminders for that interview are removed. Timeline events stay, with `interviewId` cleared. Status stays. |
| Offer created | `JobEvent(OFFER_RECEIVED)` once. If the status is `SAVED`, `APPLIED`, `SCREENING`, or `INTERVIEWING`, move to `OFFER` via `applyStatusChange`. `OFFER`, `ACCEPTED`, and the closed statuses stay. If `respondBy` is set, `Reminder(OFFER_RESPONSE)` due at that UTC midnight minus 2 calendar days. A later save does not write another offer event. The decision does not change status. |
| Offer respond-by edited | If the date changes, move each open automatic `Reminder(OFFER_RESPONSE)` to the new due time, or create one when none is open. That can replace a snooze. Clearing `respondBy` dismisses those open reminders. Completed or already dismissed reminders stay. |
| TailoredResume / CoverLetter READY | `JobEvent(RESUME_TAILORED / LETTER_WRITTEN)` |
| Manual "Log follow-up" | `JobEvent(FOLLOW_UP_SENT)`, with optional `contactId` when that person is already linked to the job. `Contact.lastContactedAt` becomes the latest follow-up `occurredAt` for that contact, or null when none remain. Call, email, note, and other do not store a contact. Log outreach on the job writes a follow-up dated today at noon in the user's timezone. |
| APPLIED with no change for 30 days | Dashboard shows a "No response?" nudge (computed in the query, nothing stored until the user acts) |

Status ordering for "less than" comparisons: SAVED < APPLIED < SCREENING < INTERVIEWING < OFFER < ACCEPTED (closed statuses are not ordered).

### Interview fields

Caps for the Interviews tab. Blank text stores null. `scheduledAt` is a UTC instant entered as a wall-clock date and time in `User.timezone` (shown beside the field). A spring-forward gap is rejected. A repeated fall-back hour uses the earlier instant. An interview with no date stores null and does not move the status.

| Field | Max | Blank saves as |
|---|---|---|
| `round` | whole number 1–20 | required; the form suggests the next round |
| `kind` | `InterviewKind` | required |
| `scheduledAt` | real local date and time, years 1900–2099 | null |
| `durationMinutes` | whole number 1–480 | null |
| `locationOrLink` | 500 | null. `http` or `https` renders as a link; anything else is text |
| `interviewers` | 300 | null. Free text. People are tracked as contacts on the job |
| `prepNotes` | 5,000 | null |
| `reflection` | 5,000 | null |
| `outcome` | `InterviewOutcome` | `PENDING` |

Outcome and reflection show in the dialog once `scheduledAt` is in the past, and they stay visible when an outcome other than Pending or a reflection is already saved. The prep-kit button is 1.1. Open and completed reminders for the job are listed on the Reminders tab.

### Contact fields

Caps for a contact. Blank text stores null. One role per job (`JobContact.role`), default Other. The same person can be linked to several jobs. Deleting a contact removes those links. A follow-up may name one linked contact (`JobEvent.contactId`); deleting the contact clears that link and leaves the timeline row.

| Field | Max | Blank saves as |
|---|---|---|
| `name` | 120 | required |
| `title` | 120 | null |
| `company` | 120 | null |
| `email` | 200 | null. Must be an email address when set |
| `phone` | 40 | null |
| `linkedinUrl` | 300 | null. `http` or `https` only |
| `notes` | 5,000 | null |
| `role` | `ContactRole` | Other when a new contact is created on a job |

`lastContactedAt` is not edited by hand. It is the latest `occurredAt` among follow-ups that name this contact.

### Reminder fields

A reminder is stored on the account and shown in the app (bell, Dashboard Today, and the job Reminders tab). It does not schedule a device notification. The daily email is 1.1. Open means `completedAt` and `dismissedAt` are both null. Due today or overdue means `dueAt` is before the start of the next calendar day in `User.timezone`. Snooze sets `dueAt` to exactly 24×60×60×1000 ms after now and leaves the reminder open. Done sets `completedAt`. Dismiss sets `dismissedAt`. A dismissed reminder stays stored and leaves the lists. A row that is already done or dismissed cannot be changed.

An automatic deadline reminder is titled “Deadline in 3 days: {company}”, cut at 120 characters. The lists show the job’s deadline date, not `dueAt`. The Overdue label, and any red deadline on the board or list, applies only when that deadline date is before today in the user’s timezone. The reminder can still appear in Today three days earlier. Soon stays ordinary text.

| Field | Max | Blank saves as |
|---|---|---|
| `title` | 120 | required |
| `dueAt` | a real instant | required. A custom reminder is noon on the chosen calendar date in `User.timezone` |
| `kind` | `ReminderKind` | `CUSTOM` when added by hand. Automatic kinds are written by the pipeline |
| `completedAt` | | null until marked done |
| `dismissedAt` | | null until dismissed. Closing a job dismisses open reminders |
| `autoCreated` | | false for a custom reminder |

### Offer fields

Caps for the Offer tab. One offer per job. Blank text stores null. There is no delete. `startDate` and `respondBy` are calendar dates (`YYYY-MM-DD`, years 1900–2099) stored as UTC midnight, the same way as a deadline. The decision does not change the job status.

| Field | Max | Blank saves as |
|---|---|---|
| `baseSalary` | whole number 0 through 2,147,483,647 | null |
| `currency` | 3 letters, stored uppercase | null |
| `payPeriod` | `HOUR` or `YEAR` | null |
| `bonus` | 120 | null |
| `equity` | 120 | null |
| `benefits` | 5,000 | null |
| `startDate` | a real calendar date, 1900–2099 | null |
| `respondBy` | a real calendar date, 1900–2099 | null. An open automatic reminder is due 2 calendar days earlier |
| `decision` | `OfferDecision` | `PENDING` |
| `notes` | 5,000 | null |

### Job detail fields

Caps for the job page. Blank text stores null. Archive is `archivedAt`, not a status.

| Field | Max | Blank saves as |
|---|---|---|
| `title` | 120 | required |
| `company` | 120 | required |
| `location` | 80 | null |
| `url` | 2,000 | null; `http` or `https` only |
| `sourceDetail` | 120 | null |
| `referenceNumber` | 80 | null |
| `notes` | 5,000 | null |
| `closeReason` | 500 | null; stored only when the status select moves into Accepted, Rejected, Withdrawn, or No response |

`wordingChoice` is null when tailor chooses the wording. A saved object is `{ headlineId, summaryId, bullets: [{ bulletId, variantId }] }`. Each id is an approved variant owned by the same user. The headline variant is a library default. A summary or bullet variant may belong to this job. A choice does not change the library text and is not copied to another job.

Salary amounts are whole numbers from 0 through 2,147,483,647. When both are set, the minimum is at most the maximum. Currency is three letters, stored uppercase. Priority is 1–5 or null. Analysis still pre-fills empty classification columns; a value the user has set stays.

## JSON column shapes

Zod schemas live in the files listed; infer TS types with `z.infer`. **Parse on every read** from the DB so bad rows fail loudly. `EntryKindEnum = z.enum(["EXPERIENCE","PROJECT","EDUCATION","CERTIFICATION","VOLUNTEER","OTHER"])`.

### `User.links` → `features/library/schemas.ts`

```ts
export const ProfileLink = z.object({ label: z.string().trim().min(1).max(40), url: z.string().url().max(300) });
export const ProfileLinks = z.array(ProfileLink).max(5);
```

URLs are trimmed and must be `http` or `https`.

Profile text on `User` (the library profile dialog). `email` is the sign-in address. Auth keeps it current. The profile dialog and import do not write it. `resumeEmail` is the address printed on a tailored resume. A snapshot stores that printed address on `profile.email`: the resume email when one is set, otherwise the sign-in address at tailor time. An older snapshot keeps the address it was saved with.

| Field | Max | Blank saves as |
|---|---|---|
| `fullName` | 80 | null |
| `headline` | 120 | null |
| `resumeEmail` | 254 | null. Must be an email address when set. Null prints the sign-in address |
| `phone` | 40 | null |
| `location` | 80 | null |
| `summary` | 2,000 | null |

`summary` is the default professional summary — source text, not the line that prints on a tailored resume. `ResumeContent.summary` stays capped at 800 characters; tailoring condenses this field onto the page.

### `Entry` → `features/library/schemas.ts`

One shape for every section (`EntryKindEnum`). Caps are validation only; the columns stay plain text.

| Field | Max | Blank saves as |
|---|---|---|
| `title` | 120 | required |
| `organization` | 120 | null |
| `location` | 80 | null |
| `url` | 300 | null; `http` or `https` only |
| `startDate`, `endDate` | — | null, `YYYY`, or `YYYY-MM` (years 1900–2099) |
| `isCurrent` | — | when true, `endDate` is stored null |

A missing month does not invent one: `2019` and `2019-06` in the same year are a valid range. If both dates include a month, the end must be on or after the start. The column is a string, so a later day (`YYYY-MM-DD`) is a validation change, not a migration. New entries append to the end of their section (`sortOrder`); move up/down rewrites that section’s order.

### `Bullet` → `features/library/schemas.ts`

| Field | Max | Blank saves as |
|---|---|---|
| `text` | 400 | required; trimmed. Empty or whitespace is rejected |
| `tags` | — | not edited on the library page; stays `[]` |

New bullets append to the entry (`sortOrder`). Move up/down rewrites that entry’s order. Delete does not ask for confirmation. The text is stored as written: quotes, angle brackets, and SQL-shaped phrases stay in the string. Zod checks the shape before the write, and Prisma sends the value as a parameter. React escapes it when the page renders.

### `Job.analysis` → `features/jobs/schemas.ts`

```ts
export const Requirement = z.object({
  id: z.string(),                                         // "r1"… assigned in code
  text: z.string(),
  kind: z.enum(["skill", "experience", "education", "certification", "other"]),
  importance: z.enum(["must", "nice"]),
});
export const JobAnalysis = z.object({
  title: z.string(), company: z.string(), location: z.string().nullable(),
  seniority: z.enum(["intern", "entry", "mid", "senior", "lead", "unknown"]),
  workMode: z.enum(["ONSITE", "HYBRID", "REMOTE", "UNKNOWN"]),
  employmentType: z.enum(["FULL_TIME","PART_TIME","CONTRACT","TEMPORARY","INTERNSHIP","CO_OP","OTHER"]).nullable(),
  salary: z.object({ min: z.number().nullable(), max: z.number().nullable(),
                     currency: z.string().nullable(), period: z.enum(["HOUR","YEAR"]).nullable() }).nullable(),
  referenceNumber: z.string().nullable(),
  summary: z.string(),
  requirements: z.array(Requirement),
  keywords: z.array(z.string()),
});
```
Analysis pre-fills empty `title`, `company`, `location`, `url`, `workMode`, `employmentType`, `salary*`, and `referenceNumber`. A value the user has set stays. A blank URL is filled from a link in the posting. An optional model value outside the schema is emptied, and the rest of the analysis is kept. `salary.currency` is a 3-letter code or null. A stated amount with no named currency is CAD when the role is in Canada. See `docs/05-AI.md` → ANALYZE.

### `TailoredResume.options` / `CoverLetter.options` → `features/tailor/schemas.ts`, `features/letters/schemas.ts`

```ts
export const TailorOptions = z.object({
  length: z.union([z.literal("auto"), z.literal(1), z.literal(2)]).default("auto"),
  emphasis: z.string().trim().max(200).optional(),
  targetProfileId: z.string().uuid().optional(),               // R1.1
  pipeline: z.enum(["writer", "legacy"]).optional(),           // which generator wrote this version
  wordingWhy: z.string().max(240).optional(),                 // one sentence for how wording was chosen
});
export const CoverLetterOptions = z.object({
  tone: z.enum(["professional", "warm", "enthusiastic"]).default("professional"),
  length: z.enum(["short", "standard"]).default("standard"), // ~180 / ~300 words
  recipientName: z.string().max(80).optional(),          // "Dear Ms. Chen"; default "Dear Hiring Manager"
  whyCompany: z.string().max(600).optional(),            // user's own reasons; the ONLY source for company motivation
  resumeId: z.string().uuid().optional(),                 // align with this resume version
});
```

### `*.librarySnapshot` (LibrarySnapshot) → `features/library/schemas.ts`

```ts
export const LibrarySnapshot = z.object({
  takenAt: z.string(),
  profile: z.object({ fullName: z.string().nullable(), headline: z.string().nullable(), email: z.string(),
                      phone: z.string().nullable(), location: z.string().nullable(),
                      links: ProfileLinks, summary: z.string().nullable() }),
  entries: z.array(z.object({
    ref: z.string(), id: z.string(), kind: EntryKindEnum,                 // "E1"
    title: z.string(), organization: z.string().nullable(), location: z.string().nullable(),
    startDate: z.string().nullable(), endDate: z.string().nullable(), isCurrent: z.boolean(),
    url: z.string().nullable(),
    bullets: z.array(z.object({ ref: z.string(), id: z.string(), text: z.string() })),  // "E1.B2", stable id
  })),
  skills: z.array(z.object({ ref: z.string(), id: z.string(), name: z.string(), category: z.string().nullable() })), // "S4"
});
```

### `TailoredResume.content` (ResumeContent) → `features/tailor/schemas.ts`

```ts
export const ContentBullet = z.object({
  id: z.string(), text: z.string().max(400), included: z.boolean(),
  sourceRefs: z.array(z.string()), reverted: z.boolean().default(false), edited: z.boolean().default(false),
  originalText: z.string().max(400).nullable().default(null),
  suggestion: z.string().max(400).nullable().default(null),
  suggestionNote: z.string().max(200).nullable().default(null),
  changeWhat: z.string().max(200).nullable().default(null), // what the rewrite changed; null on older resumes
  requirementIds: z.array(z.string()).default([]),         // requirement ids that motivated the change
  sourceIds: z.array(z.string()).optional(), // stable Bullet ids; a label such as E1.B1 is not an id
  userExcluded: z.boolean().optional(), // user turned this bullet off; writer regeneration keeps it off
});
export const ContentEntry = z.object({
  ref: z.string(),             // library ref. Optional display* fields override the snapshot heading for this version only.
  kind: EntryKindEnum, included: z.boolean(), bullets: z.array(ContentBullet),
  entryId: z.string().optional(), // stable Entry id
  userExcluded: z.boolean().optional(), // user turned this entry off; writer regeneration keeps it off
  displayTitle: z.string().max(120).nullable().optional(),
  displayOrganization: z.string().max(120).nullable().optional(),
  displayStart: z.string().max(10).nullable().optional(),
  displayEnd: z.string().max(10).nullable().optional(),
  displayCurrent: z.boolean().optional(),
  evidenceEntryRefs: z.array(z.string()).max(8).optional(), // other library entries cited by this row
});
export const ResumeContent = z.object({
  schemaVersion: z.literal(1),
  summary: z.object({ text: z.string().max(800), included: z.boolean() }),
  entries: z.array(ContentEntry),
  skills: z.array(z.object({ category: z.string().nullable(), names: z.array(z.string()) })),
  sectionOrder: z.array(EntryKindEnum).optional(),             // omitted on resumes saved before composition
  contacts: z.array(z.object({
    label: z.string().max(40), url: z.string().max(300),
    kind: z.enum(["github", "linkedin", "portfolio", "other"]),
    reason: z.string().max(80),
  })).max(8).optional(),
  review: z.array(z.object({
    code: z.enum(["CURRENT_ROLE_OMITTED", "DUPLICATE_CONSOLIDATED", "ORDER_ADJUSTED", "SECTION_ORDER", "BULLET_PREFERENCE", "CONTACT_SELECTED", "CONTACT_EXCLUDED", "ENTRY_INCLUDED", "ENTRY_EXCLUDED", "SKILL_EVIDENCE", "PRESENTATION"]),
    severity: z.enum(["warning", "note"]),
    ref: z.string().max(80),
    reason: z.string().max(80),
  })).max(80).optional(),
  headline: z.string().max(120).nullable().optional(), // omitted on older resumes, which show the profile headline
  pageLimit: z.union([z.literal(1), z.literal(2)]).optional(), // resolved ceiling. Automatic stores the length it kept.
});
```
`plan` is present when the tailor returned a strategy. It holds hiringFor, positioning, narrative, priorities, qualification weights, evidence rows (`ref`, `use`, `bullets`, `because`), gaps, and closeCall. Older resumes omit it. The overview names included entries marked `lead`. It does not show the narrative.

Render order follows `sectionOrder` when the resume has one: Experience, then Projects, then Education, Certifications, Volunteer, and Other, unless the strongest hands-on project clearly outranks the strongest included role, in which case Projects come first. Employment inside Experience stays chronological. Older resumes omit `sectionOrder` and use that default order. Header links follow `contacts` when the resume has them (GitHub, LinkedIn, portfolio, and the same verified set). Older resumes omit `contacts` and show every profile link. `review` records why an entry, skill, or link was included, excluded, or reordered. A current role that was not selected is a warning there, and the entry stays available to turn on. G12 may drop summary sentences whose tenure or numbers are not supported, or replace the summary with the library default.

### `TailoredResume.matchReport` (MatchReport)

```ts
export const RequirementVerdict = z.object({
  requirementId: z.string(), verdict: z.enum(["met", "partial", "missing", "unassessed"]),
  evidenceRefs: z.array(z.string()), note: z.string().max(200),
});
export const MatchReport = z.object({
  verdicts: z.array(RequirementVerdict),
  score: z.number().int().min(0).max(100).nullable(), // null when the posting has no requirements
});
```

Restoring a combined bullet replaces that line with one bullet per cited source, in library order, each using that source's wording. Those sources may belong to another library record when both records are the same role. A save accepts that split. Any other added or removed bullet is rejected.

`unassessed` means the model returned no verdict for that requirement. A row saved earlier may say `missing` with the note "Not assessed." Readers treat that note as `unassessed`. The match panel does not display this verdict directly. It recomputes Met / Not on this resume / Needs review / Not demonstrated from the resume on screen (`05-AI.md` → Requirement states). Met means the requirement is shown in this resume. Not on this resume means the library has evidence the resume left out. Not demonstrated means the library does not support it, and the panel does not offer a rewrite for that gap.

`score` is null when the posting has no requirements, and when every requirement is unassessed. An unassessed requirement is left out of the score. A null score shows as an em dash on the jobs list. The number stays the one stored at tailoring time.

### `CoverLetter.content` (CoverLetterContent) → `features/letters/schemas.ts`

```ts
export const LetterParagraph = z.object({
  id: z.string(), text: z.string().max(1200), included: z.boolean(),
  sourceRefs: z.array(z.string()),       // library refs and/or "POSTING" / "WHY" (user's notes)
  reverted: z.boolean().default(false), edited: z.boolean().default(false),
  needsWhy: z.boolean().default(false),  // WHY was the only source and no WHY note was given
});
export const CoverLetterContent = z.object({
  schemaVersion: z.literal(1),
  greeting: z.string().max(120),          // "Dear Hiring Manager,"
  paragraphs: z.array(LetterParagraph),   // 3–5 is the prompt target, not a hard cap
  closing: z.string().max(60),            // "Sincerely,"
  signature: z.string().max(80),          // from profile fullName
  requirementIdsAddressed: z.array(z.string()), // L4, real requirement ids only
});
```

When `needsWhy` is true, the workspace says "Add your own reasons to strengthen this" (the editor is T9.3). `requirementIdsAddressed` is the filtered list from the guard.

### `PrepKit.content` (PrepKitContent) → `features/prep/schemas.ts` (R1.1)

```ts
export const PrepQuestion = z.object({
  id: z.string(),
  category: z.enum(["behavioural", "technical", "role", "motivation", "company"]),
  question: z.string(),
  whyAsked: z.string(),                   // links to requirement ids where relevant
  requirementIds: z.array(z.string()),
  star: z.object({ situation: z.string(), task: z.string(), action: z.string(), result: z.string() }).nullable(),
  sourceRefs: z.array(z.string()),
  userNotes: z.string().max(2000).default(""),
  practiced: z.boolean().default(false),
});
export const PrepKitContent = z.object({ schemaVersion: z.literal(1), questions: z.array(PrepQuestion) });
```

## Quotas & bonus credits (`features/billing/quota.ts`, `features/billing/hold.ts`)

A metered call takes its slot before the model runs. `runStructured` inserts an `AiCall` with `success` false and `heldUntil` eight minutes ahead, inside a transaction that locks the user row (`SELECT … FOR UPDATE`) only for the count and the insert. The lock is not held while Claude runs. `countsTowardQuota: false` (a repair or revision) does not take a slot. It is stored with `usedBonusCredit` true and does not decrement a bonus credit.

`checkQuota` uses the same rules, so the screen and the reserve agree. The reserve is the one that decides. Two requests that both pass the early check still cannot both take the last slot.

```
period(kind) = UTC calendar month
open hold    = success false AND heldUntil > now
used         = count(AiCall where userId, kind, usedBonusCredit = false, createdAt in period,
                     AND (success = true OR open hold))
A repair or revision is stored with `usedBonusCredit` true, so it is outside `used`.
allowance    = PLANS[user.plan].limits[kind]
bonus        = sum(BonusCredit.remaining where userId, kind, (expiresAt null or > now))
dailyCap     = optional abuse ceiling. ANALYZE counts every successful call in the UTC day,
               plus every open hold that day, including calls that used a bonus credit.
               Bonus credits do not raise it.

canUse  = under the daily cap, and (used < allowance  OR  bonus > 0)
on reserve, before the model call:
  if used < allowance → AiCall(usedBonusCredit = false, heldUntil = now + 8 minutes)
  else → decrement the oldest-expiring BonusCredit with remaining > 0, AiCall(usedBonusCredit = true, heldUntil = now + 8 minutes)
on settle:
  success → success true, heldUntil null. The bonus decrement stays.
  failure → success false, heldUntil null, and a bonus point is put back.
```

An open hold counts until it settles or until `heldUntil`. The next reserve for that person and kind releases a hold whose time has passed (`errorCode` `EXPIRED`) and puts a bonus point back. A settle that arrives after that does nothing: a late success does not charge a slot that was already given back, and a bonus point is not restored twice. A call that finishes after eight minutes can therefore be a free generation. The Claude client waits 120 seconds and retries twice, so a live call finishes inside the window. A process that dies keeps the slot until the deadline.

Soonest `expiresAt` first. `expiresAt` null (no expiry) is last. The same expiry uses the oldest `createdAt`. `expiresAt` equal to now is already expired. Restoring a point uses that same order, and only a credit that has been partly used can take a point back.

The anonymous keyword checker uses the same shape on `FreeToolRun`. The transaction takes `pg_advisory_xact_lock(hashtext(ipHash))`, counts rows for that hash, and inserts `success` false before the model call. The daily limit is three, including failures. A crash still consumes the attempt. There is no refund.

`User.billingCurrency` is `USD` or `CAD`, copied from the current Stripe Price. A legacy Price does not set it. Checkout does not use a legacy Price.

## Analytics definitions (Insights; computed by queries, nothing stored)

| Metric | Definition |
|---|---|
| Applied | jobs with `appliedAt` in range |
| Response rate | applied jobs that reached a response, among those applied at least 7×24 hours ago ÷ those jobs. A response is `firstResponseAt`, an interview, or an offer — the same membership as funnel Responded. The count shown beside the rate is every Responded job in range, including ones still inside the 7 days |
| Interview rate | applied jobs that reached an interview or an offer ÷ applied jobs. Same membership as funnel Interviewed |
| Offer rate | applied jobs that reached OFFER or ACCEPTED (event or status) ÷ applied |
| Median days to response | median(`firstResponseAt − appliedAt`) |
| By source | the above grouped by `source` |
| By match score band | the above grouped by the submitted resume's `matchScore` band (<50, 50–74, 75+) |
| Tailored vs not | grouped by `submittedResumeId` null vs not |
| Weekly activity / streak | per ISO week (user timezone): count of meaningful actions = jobs applied with a submitted resume + FOLLOW_UP_SENT events + interviews logged + prep kits practised. Streak = consecutive weeks with ≥ 1. |
| Funnel | Saved → Applied → Responded → Interviewed → Offer, each as a share of the previous stage. Applied, Responded, Interviewed, and Offer use the same counts as the tiles |

Hide a breakdown until it has at least 5 jobs per group, and label small samples ("based on 7 applications").

T10.1 computes every row except the funnel and the activity streak. Archived jobs stay in the counts. A range of 30 or 90 days is that many calendar days in `User.timezone`, from local midnight through now. All time has no start and still stops at now. Response rate uses 7×24 hours: a job applied exactly 7 days ago still counts, and a newer application counts as Applied and, if it already reached a response, in the Responded count, but not in the response-rate percent. Interview rate counts an interview with no date, and an offer with no interview row. Offer rate counts status Offer or Accepted, a status event into either, or an offer-received event. Median days includes every applied job in range that has `firstResponseAt`, including ones too new for the response rate. An even count averages the two middle values. No eligible jobs leaves a rate empty rather than zero. Match bands are the submitted resume's score: under 50, 50–74, and 75 or higher. No score, or no submitted resume, is left out of the bands. A missing source is its own group. A breakdown group under 5 applications is omitted. The application count on each shown group is the "based on 7 applications" label. Weekly bars count applications per Monday-start week in the user's timezone, split by whether a resume was submitted. The activity streak, including prep kits, is Release 1.1 (`momentum/streak.ts`).

T10.2 draws the funnel for that same window. A job with `appliedAt` in the window is counted from Saved on. A job with no `appliedAt` is Saved only when `createdAt` is in the window; once `appliedAt` is set, `createdAt` does not place it. A later stage is included in every earlier stage, so an offer with no interview still counts as interviewed and responded, and an interview with no `firstResponseAt` still counts as responded. Those are the same counts as the Applied, Responded, Interviewed, and Offers tiles. Interview rate divides that Interviewed count by Applied. Response rate uses that Responded membership and then leaves out applications newer than 7×24 hours; the count under the percent is still the full Responded count. A How we count note on the page explains the window. The page defaults to 30 days. Free accounts see a blurred layout preview of What's working and do not receive the breakdown figures. What's working uses the same Interviewed membership.

## Weak queries → indexes

| Query | Index |
|---|---|
| Library by kind/order | `Entry(userId, kind, sortOrder)`, `Bullet(entryId, sortOrder)` |
| Board columns | `Job(userId, status, boardOrder)` |
| List view / archive filter | `Job(userId, archivedAt, updatedAt)` |
| Insights by applied date | `Job(userId, appliedAt)` |
| Timeline | `JobEvent(jobId, occurredAt)` |
| Today's reminders | `Reminder(userId, completedAt, dueAt)` |
| Upcoming interviews | `Interview(userId, scheduledAt)` |
| Quota counts | `AiCall(userId, kind, heldUntil)` and `AiCall(userId, kind, success, createdAt)` |
| Bonus credit lookup | `BonusCredit(userId, kind, remaining)` |
| Free-tool / public-form rate limit | `FreeToolRun(ipHash, tool, createdAt)` (`KEYWORD_CHECKER`, `PUBLIC_LEAD`, `MAGIC_LINK`) |
| Email de-duplication | `EmailLog(recipientKey, template, refKey)` unique |

## Job questions

`JobQuestionSet` is one cached set per job (`jobId` unique). `EMPTY` is a cache and the page shows nothing. `FAILED` is not a cache; Try again generates again. `GENERATING` is the in-flight lock. `libraryRevision` is a hash of entry, bullet, and skill ids so Refresh questions appears when the library changed and nothing has been answered.

`JobQuestion` is one hypothesis. `topicKey` is unique per job. A yes stores the person's words in `detail`. A not-yet stores no words and is remembered on `AnswerTopic` (`declined` true, unique per user and topic). Skip deletes that topic only when this job created it. `draftText` is a proposal until the person accepts it.

`EvidenceOrigin` records a saved line: `source` `"answer"`, the question, the answer, the topic, the kind, and the job. One of `bulletId`, `skillId`, or `entryId` is set. Certification answers use `entryId` only, so a role can still have several bullet origins.

## Migrations

1. `init`: `npx prisma migrate dev --name init` (creates the original 25 tables).
2. `enable_rls`: `npx prisma migrate dev --create-only --name enable_rls`, paste the SQL below, then `npx prisma migrate dev`:
   ```sql
   DO $$
   DECLARE t text;
   BEGIN
     FOREACH t IN ARRAY ARRAY[
       'User','Entry','Bullet','Skill','TargetProfile','Job','JobEvent','Interview','Contact',
       'JobContact','Reminder','Offer','TailoredResume','CoverLetter','PrepKit','AiCall','BonusCredit',
       'StripeEvent','UserMilestone','Referral','Lead','FreeToolRun','Feedback',
       'Testimonial','EmailLog'
     ] LOOP
       EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
     END LOOP;
   END $$;
   -- No policies on purpose: the Supabase Data API (public key) can read nothing.
   -- Prisma connects as the postgres role, which bypasses RLS.
   ```
   **Every table added later needs the same line in its migration.**
3. `20261109074623_wording_variants`: `WordingVariant`, its enums, indexes, and row level security. Canonical bullet, headline, and summary text stay on their existing columns. `jobId` marks wording for one posting. `isDefault` is the reusable headline or summary. `sourceRefs` stores stable library ids.
4. `20261116044053_job_questions`: `JobQuestionSet`, `JobQuestion`, `AnswerTopic`, `EvidenceOrigin`, and `AiCallKind.JOB_QUESTIONS` (not a metered kind). Each new table has `userId` and cascades with the user. `AnswerTopic.jobId` and `EvidenceOrigin.jobId` use `SetNull` so a deleted job does not forget a no or the question text. Row level security is enabled with no policies, the same as every earlier table: the Supabase Data API can read nothing, and Prisma connects as the postgres role, which bypasses RLS.
5. `20261118190000_ai_call_hold`: `AiCall.heldUntil` and its index. An open hold is a slot taken before the model call. Null once the call settles or the next reserve releases it.
6. Never edit an applied migration.
7. Changing a JSON shape: bump `schemaVersion` and handle old versions on parse, or write a data migration script.

## Seed data (`prisma/seed.ts`, dev only)

Sign in once locally, put your Supabase user id in `SEED_USER_ID`, then the seed creates for that user: a realistic fake library (3 roles, 2 projects, 1 degree, 15 skills, a mix of weak and strong bullets), 8 jobs across all statuses with timeline events, 3 interviews, 4 contacts, 5 reminders (2 due today), 1 offer, and 2 READY tailored resumes built from a stored fixture (no AI calls). This lets you build every screen, including the Insights, without spending money.

T3.6 seeds the library: profile header, entries, bullets, and skills. T8.7 adds the hunt on the same re-run. Re-running replaces that user's entries, bullets, skills, profile header fields, jobs, events, interviews, contacts, reminders, offers, and tailored resumes. Email stays the sign-in address. `onboardingCompletedAt` is left as it is. The 8 jobs are Saved, two Applied (one still Applied after 31 days, one sent this week), Screening, Interviewing, Offer, Accepted, and Rejected. Dates are computed from the seed run in `User.timezone`: two open reminders due today, one interview within 48 hours, one deadline and one offer respond-by inside 3 days, and one application plus one response in the current Monday-start week. The two READY resumes are assembled from the seeded library. No model call.

`npm run dev:scenario -- <name>` and `/dev` (local, seed account only) load one named snapshot onto that same user. `new` clears the library, the hunt, and `onboardingCompletedAt`. `library` is the seeded library and no jobs. `job` adds one Saved job with a ready analysis and no resume. `ready` adds one READY resume that has not been exported. `returning` is this full hunt and sets `onboardingCompletedAt` seven days in the past, so the success line does not show. The other four leave onboarding open. `npm run db:seed` does not use these snapshots. `npm run dev:login` prints a magic-link URL for that account and does not send email.
