# 03 — Architecture

> **How** it's built: stack, folder layout, patterns every feature follows, auth, payments, email, jobs, security, deployment. Cursor rules in `.cursor/rules/` enforce these patterns.

## Why a fresh repo (not refactoring aijobforgev2)

| v2 problem | Why it forces a rewrite |
|---|---|
| `Document` stores a resume as one text blob or uploaded file | Tailoring needs structured, addressable items. The schema changes completely. |
| Homemade JWT auth; `/api/generate` trusts `userId` from the body; no route protection | Replacing auth touches every route. |
| Uploads written to local `uploads/` folder | Doesn't work on serverless. |
| Puppeteer for PDFs | Heavy and slow on serverless. |
| Next 14 | Next 16 changed async request APIs and replaced `middleware.ts` with `proxy.ts`. |
| Only cover letters existed | The core feature didn't exist. |

**Port from v2/v1:** the job-analysis idea (`aijobforgev2/src/app/api/generate/route.ts`), application statuses, `mammoth` DOCX extraction, `JobApplication` tracker ideas, v1's landing page section structure (`AiRoleRefinev1/frontend-remix/app/components/Homepage/*`), and v1's test resumes as the first eval fixtures.

## Stack

Pin major versions. Versions checked on npm in October 2026.

| Concern | Choice | Version | Release |
|---|---|---|---|
| Framework | Next.js App Router, TypeScript strict | 16.x | 1.0 |
| UI | React 19, Tailwind CSS 4, shadcn/ui, lucide icons | — | 1.0 |
| Auth | Supabase Auth via `@supabase/ssr` (magic link + Google) | 0.12.x | 1.0 |
| Database | Supabase Postgres + **Prisma 7** (`prisma-client` generator, `@prisma/adapter-pg`) | ^7 | 1.0 |
| Validation | Zod | 4.x | 1.0 |
| AI | `@anthropic-ai/sdk` (structured outputs, native PDF input) | 0.13x | 1.0 |
| Payments | Stripe (Checkout, Customer Portal, webhooks, coupons) | 23.x | 1.0 |
| PDF export | `@react-pdf/renderer` | 4.x | 1.0 |
| DOCX export | `docx` | 9.x | 1.0 |
| DOCX import | `mammoth` | 1.x | 1.0 |
| Board drag & drop | `@dnd-kit/core` + `@dnd-kit/sortable`; fractional `boardOrder` via `features/jobs/board-order.ts` | — | 1.0 |
| Charts (Insights, admin) | Recharts (shadcn chart wrappers) | — | 1.0 |
| Email | Resend + React Email templates | — | 1.0 (welcome), 1.1 (rest) |
| Product analytics | PostHog (`posthog-js`, `posthog-node`), cookieless mode | — | 1.0 |
| Bot protection | Cloudflare Turnstile (free tools, waitlist form) | — | 1.0 |
| Scheduled jobs | Vercel Cron → `/api/cron/*` route handlers | — | 1.1 |
| Content | MDX (`@next/mdx`) for changelog (1.0) and guides (1.1) | — | 1.0 |
| OG images | `next/og` `ImageResponse` | — | 1.0 |
| IDs | `nanoid` for content item ids and referral codes | — | 1.0 |
| Tests | Vitest 5, Playwright 1.6x | — | 1.0 |
| Hosting | Vercel (**Hobby is non-commercial; switch to Pro before charging**) | — | 1.0 |

Deliberately not used: Clerk, Redis/queues, file storage, tRPC/React Query, a CMS.

## Folder structure

```
rolerefine/
├── AGENTS.md  ·  .cursor/rules/*.mdc  ·  docs/  ·  .env.example
├── prisma/{schema.prisma, migrations/, seed.ts}   ·  prisma.config.ts
├── content/{changelog/*.mdx, guides/*.mdx}
├── src/
│   ├── proxy.ts                         # Supabase session refresh + signed-out redirects + first-touch UTM/ref cookies
│   ├── app/
│   │   ├── (marketing)/                 # Static where possible
│   │   │   ├── layout.tsx               # Marketing header/footer
│   │   │   ├── page.tsx                 # Homepage (09-MARKETING.md)
│   │   │   ├── pricing/ demo/ about/ changelog/ privacy/ terms/ waitlist/
│   │   │   ├── tools/ats-keyword-checker/  tools/bullet-strength/
│   │   │   └── guides/[slug]/  for/[audience]/  compare/[slug]/          # 1.1
│   │   ├── (auth)/sign-in/page.tsx
│   │   ├── auth/callback/route.ts
│   │   ├── (app)/                       # layout.tsx → requireUser(); app shell
│   │   │   ├── dashboard/  library/  library/import/  library/targets/
│   │   │   ├── jobs/  jobs/new/  jobs/[jobId]/
│   │   │   ├── jobs/[jobId]/resumes/[resumeId]/  jobs/[jobId]/letters/[letterId]/
│   │   │   ├── jobs/[jobId]/prep/[prepKitId]/        # 1.1
│   │   │   ├── contacts/  insights/  milestones/  settings/  admin/  dev/
│   │   ├── api/
│   │   │   ├── stripe/webhook/route.ts
│   │   │   ├── tailored resumes/[resumeId]/{pdf,docx}/route.ts
│   │   │   ├── letters/[letterId]/{pdf,docx}/route.ts
│   │   │   ├── account/export/route.ts  # JSON data export
│   │   │   └── cron/{reminders,weekly-digest,renewal-heads-up}/route.ts   # 1.1
│   │   ├── sitemap.ts  robots.ts  opengraph-image.tsx
│   ├── features/                        # One folder per domain; UI + logic together
│   │   ├── library/   actions, queries, schemas, serialize, strength, verbs, health, components/
│   │   ├── import/      actions, schemas, extract, components/
│   │   ├── jobs/      actions, queries, schemas, pipeline (applyStatusChange), board-order, components/
│   │   ├── tracking/    interviews, contacts, reminders, offers, events: actions, queries, schemas, components/
│   │   ├── tailor/       actions, queries, schemas, validate, assemble, score, keywords, plainText, components/
│   │   ├── letters/     actions, queries, schemas, validate, assemble, components/
│   │   ├── prep/        (1.1)
│   │   ├── coach/       (1.1)
│   │   ├── target profiles/    (1.1)
│   │   ├── insights/    queries (metrics), components/ (charts)
│   │   ├── momentum/    streak.ts (derived weekly streak), milestones.ts (definitions), award.ts, components/   (1.1)
│   │   ├── billing/     plans.ts, quota.ts, entitlements.ts, actions, queries, components/
│   │   ├── growth/      referrals, leads, feedback, testimonials
│   │   ├── account/     actions (export, delete, preferences)
│   │   ├── dashboard/   queries, components/
│   │   ├── dev/         local snapshots for SEED_USER_ID (access, actions)
│   │   ├── admin/       queries, components/   (1.1)
│   │   └── marketing/   demo/ (fixtures + demo-mode components), tools/ (keyword-checker, bullet-strength), components/
│   ├── lib/
│   │   ├── db.ts  auth.ts  env.ts  result.ts  stripe.ts  analytics.ts (server capture)  turnstile.ts  iphash.ts
│   │   ├── supabase/{server,client,proxy}.ts
│   │   ├── ai/{client,models,pricing,run}.ts + prompts/{import,analyze,tailor,letter,prep,coach}.ts
│   │   ├── pdf/{fonts/, templates/{classic,modern,compact}.tsx, letter.tsx, render.ts}
│   │   ├── docx/{resume.ts, letter.ts}
│   │   └── email/{send.ts, templates/*.tsx}
│   ├── components/{ui/, shell/, marketing/}
│   ├── copy/strings.ts
│   └── generated/prisma/                # gitignored
├── tests/{unit/, e2e/}
└── evals/{fixtures/, run.ts, NOTES.md}
```

Rule of thumb: used by one feature → lives in that feature folder.

## Core patterns

### 1. Reads: server components + `queries.ts`
```ts
// src/features/jobs/queries.ts
import "server-only";
export async function getJob(userId: string, jobId: string) {
  return db.job.findFirst({ where: { id: jobId, userId } });   // ALWAYS scope by userId
}
```
```tsx
export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;           // Next 16: params is async
  const user = await requireUser();
  const job = await getJob(user.id, jobId);
  if (!job) notFound();
}
```

### 2. Writes: server actions in `actions.ts`
```ts
"use server";
export async function updateJobStatus(input: unknown): Promise<ActionResult<{ id: string }>> {
  const user = await requireUser();
  const parsed = updateJobStatusSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION", parsed.error.flatten().fieldErrors);
  const res = await applyStatusChange(user.id, parsed.data.jobId, parsed.data.status); // scoped + side effects
  if (!res) return fail("NOT_FOUND");
  revalidatePath(`/jobs/${parsed.data.jobId}`);
  return ok({ id: parsed.data.jobId });
}
```
- Server actions are public endpoints: `requireUser()` → Zod parse → ownership in `where` → side effects → `revalidatePath`.
- `ActionResult<T>` = `{ ok: true, data } | { ok: false, error: { code, fields? } }`.
- Error codes (closed set, `lib/result.ts`): `VALIDATION`, `NOT_FOUND`, `UNAUTHENTICATED`, `QUOTA_EXCEEDED`, `PRO_REQUIRED`, `AI_FAILED`, `CONFLICT`, `RATE_LIMITED`, `CAPTCHA_FAILED`, `INTERNAL`.

### 3. Route handlers: only where an action can't work
Stripe webhook (raw body) · file downloads (PDF, DOCX, JSON export) · auth callback · cron jobs · OG images/sitemap/robots. Everything else is a server action.

### 4. AI calls: always `runStructured()` (see `05-AI.md`)

### 5. Pipeline side effects: always `applyStatusChange()`
Any change to `Job.status` (board drag, dropdown, list, offer creation, interview creation) goes through `features/jobs/pipeline.ts`, which applies the side effects in `04-DATA-MODEL.md` in one transaction. Never `db.job.update({ data: { status } })` directly.

### 6. Entitlements: `features/billing/entitlements.ts`
`can(user, "docx" | "template:modern" | "template:compact" | "insights:whats-working" | "targets:unlimited")` reads `plans.ts`. Pro-only server actions and routes return `PRO_REQUIRED`; the UI shows a lock and opens the Upgrade modal.

### 7. Long AI operations
`export const maxDuration = 120` on pages whose actions tailor, write letters, or import. Generated rows are created `PENDING` before the AI call → `READY`/`FAILED` after. A PENDING row older than 5 minutes is treated as FAILED in queries. The UI polls (`router.refresh()` every 3 s) while PENDING.

### 8. Board ordering
`boardOrder` is a float. Moving a card between neighbours A and B sets `(A + B) / 2` (or ±1 at the ends); when the gap gets below 1e-6, renumber that column in a transaction. Unit-tested in `board-order.ts`.

## Auth design
- Supabase Auth session cookie; `src/proxy.ts` refreshes it and redirects signed-out users from app routes (`/dashboard`, `/library`, `/jobs`, `/contacts`, `/insights`, `/milestones`, `/settings`, `/admin`) to `/sign-in?next=…`. It also stores first-touch `source`, `utm_*`, `ref`, and referrer in a 30-day cookie (`rr_ft`). `/sign-in` asks `requestMagicLink` to generate the link with the admin API and send it through Resend (five per email per hour, and 10 per IP-hash per day). Google stays a browser OAuth redirect. `/auth/callback` exchanges a PKCE `code` or verifies a `token_hash` + `type`.
- **`requireUser()` is the security boundary**, called in the `(app)` layout, every server action, and every route handler except the webhook and cron (cron uses `CRON_SECRET`).
- `requireUser()` (wrapped in React `cache()`): `supabase.auth.getUser()` (never trust `getSession()` on the server) → upsert `User` (on create: `referralCode = nanoid(8)`, attribution from the cookie, and a `Referral` row if a valid `ref` exists) → return `{ id, email, plan, role }`. Signed-out: `redirect("/sign-in")` in pages; `fail("UNAUTHENTICATED")` in actions.
- `requireAdmin()` = `requireUser()` + `role === "ADMIN"`, otherwise `notFound()`.
- **All app data through Prisma.** Supabase JS is for auth only.
- **RLS enabled with no policies on every table** (see `04-DATA-MODEL.md` → Migrations).

## Data flow: tailor (critical path)
```
tailorResume({ jobId, length, emphasis, targetProfileId? })
  1 requireUser  2 Zod  3 load job (scoped, analysis READY)  4 load library (non-empty)
  5 quota = checkQuota(user, "TAILOR") → QUOTA_EXCEEDED       6 PENDING tailored resume for job < 5 min → CONFLICT
  7 create TailoredResume PENDING (version n+1, options, librarySnapshot)
  8 serializeLibrary → text + refMap   9 runStructured(TAILOR) reserves one slot, then calls the model
  When `TAILOR_PIPELINE` is unset or `writer`, step 9 is the writer only. Steps 10 and 11 are skipped. Deterministic checks name the line and stay on the resume. Edits and explicit exclusions follow library bullet ids. `TAILOR_PIPELINE=legacy` keeps the previous path below. The value is read at process start, so changing it needs a restart locally and a redeploy on Vercel. `WRITER_ONLY_TAILOR` is not a selector. If it is still set, the process does not start. Otherwise:
 10 validateTailorOutput (one repair pass may follow; the repair does not take a second slot)  11 composeResume  12 assembleResumeContent  13 scoreMatch
 14 update TailoredResume READY + JobEvent(RESUME_TAILORED) (+ milestone check in 1.1)   15 revalidate, return { resumeId }
 on error after 7: TailoredResume FAILED (error code), return AI_FAILED
```
Cover letters follow the same shape (`features/letters/actions.ts`).

## Payments design
- `plans.ts`: limits per AI kind (with period and an optional daily abuse cap), entitlements, and the current Stripe price ids for USD and CAD, monthly and 90-day. Legacy price ids stay mapped for existing subscriptions and are not used at checkout.
- **Currency:** a saved cookie wins. Otherwise Canada is CAD and every other country is USD. `setPlanCurrency` stores the choice. Checkout uses the currency on that request. An active Pro subscription displays the currency stored from its Stripe Price.
- **Checkout:** `createCheckoutSession({ interval, currency })` → reuse or create a Stripe Customer (saved on `stripeCustomerId`) → `mode: "subscription"`, the price for that interval and currency, `client_reference_id = user.id`, and `metadata.userId`, `metadata.interval`, and `metadata.currency` on the session and the subscription. The founding coupon is not applied, including from the development price preview. A `Lead.foundingOffer` flag does not change the price. The session is hosted Checkout (`ui_mode: hosted_page`). Promotion codes are off. Stripe Tax is on, and the billing address is saved when Stripe collects one. An open subscription is sent to the portal instead of a second checkout. Success → `/settings?upgraded=1`. Cancel → `/settings?tab=plan`. In development, with a test secret key, Plan & billing can preview the other price for the same account. That flag is ignored in production and with a live key.
- **Portal:** `createPortalSession()` for plan switches, payment methods, and cancellation (set the portal to cancel at period end).
- **Webhook** (`/api/stripe/webhook`): verify the signature on the raw body; insert `StripeEvent` first (duplicate → 200); handle `checkout.session.completed` (link the customer/subscription, set `foundingMember` if the founding coupon applied, `checkout_completed` with the interval and currency), `customer.subscription.created|updated|deleted` (plan = PRO if `active`/`trialing`, else FREE; set `billingInterval` from the price id; set `billingCurrency` from a current price id; `subscriptionStatus`; `currentPeriodEnd` from the first subscription item; `cancelAtPeriodEnd`), `invoice.payment_failed` (in-app banner while status is `past_due` or `unpaid`). Cancel at period end stays PRO until the subscription is no longer `active`/`trialing`. In 1.1, referral conversion → reward.
- The plan changes **only** in the webhook.
- **Refunds** (14-day guarantee) are issued manually from the Stripe dashboard in 1.0.

## Exports
- **PDF:** `GET /api/resumes/[resumeId]/pdf` and `/api/letters/[letterId]/pdf`: `requireUser()` → load scoped → entitlement check for the template (fallback to Classic) → `renderToBuffer` → `attachment` download; set `exportedAt`. These routes run on the Node.js runtime. Do not export `runtime` while `cacheComponents` is enabled; Next rejects that segment config. The default runtime is already Node.
- **DOCX** (Pro): same routes with `/docx`, built with `docx` from the same section order as PDF/plain text. Single column, Arial, no tables. Unentitled requests return `PRO_REQUIRED`.
- **ATS rules for all resume templates:** single column; standard headings; no tables/text boxes for content; real text; embedded OFL fonts (Inter, Source Sans 3); no icons replacing words. Compact = tighter spacing and smaller type for 1-page fits. When `TailorOptions.length` is 1 and the regular layout spills past one Letter page, the PDF tightens in order: compact spacing (the tight density’s padding and gaps, with the regular type size and stacked links), then those links on one line, then the template’s minimum type size (the tighter density). The first step that fits is kept. If none fit, the minimum step is kept and Preview counts the text lines that fall after page 1. Lines are not removed.
- **Data export:** `GET /api/account/export` returns `rolerefine-export.json`: the account and every user-owned row. Feedback and testimonials are included. They stay, with `userId` cleared, when the account is deleted. Leads, free-tool runs, Stripe events, and the email log are not in the file.

## Email (Resend)
- `lib/email/send.ts`: `sendEmail({ to, template, refKey, recipientKey, marketingConsentAt })` checks `EmailLog` (`recipientKey`, `template`, `refKey`) and skips a duplicate, then sends with a Resend idempotency key and inserts `EmailLog`. Templates live in `lib/email/templates/`.
- Welcome (`template` `welcome`, `refKey` `signup`, `recipientKey` = user id) is sent after a new user row is created. A failed or unconfigured send does not block sign-up and does not write `EmailLog`. Missing `RESEND_API_KEY` or `EMAIL_FROM` logs the user id and skips. Vercel Preview (`VERCEL_ENV=preview`) does not send welcome or magic-link mail.
- Magic link (`template` `magic-link`) is a new `EmailLog` row on every successful send (`refKey` is a new id, `recipientKey` is a hash of the address). The link is `/auth/callback?token_hash&type&next`. A failed send writes nothing. Five sends per address per hour, or 10 from one IP-hash in a UTC day, return `RATE_LIMITED`. `EMAIL_FROM` may be `Name <address>` and is still loaded. Preview returns `INTERNAL` without generating a link.
- Every email has one call to action, a preferences link, and “RoleRefine · Ottawa, Ontario, Canada”. A street address or PO box from `MAILING_ADDRESS` is added when that value is real. The example line in `.env.example` is treated as unset.
- Marketing templates require `marketingConsentAt` and a real mailing address, and refuse otherwise.
- **1.0:** welcome email and the sign-in magic link. **1.1:** reminders digest, weekly digest, renewal heads-up, offer congratulations, quota reached, product updates.

## Scheduled jobs (1.1, Vercel Cron)
| Route | Schedule | Job |
|---|---|---|
| `/api/cron/reminders` | hourly | For users whose local time is 08:00 and who have due reminders and `emailRemindersEnabled` → one digest email (`refKey = date`) |
| `/api/cron/weekly-digest` | hourly on Mondays | Users at 08:00 local with `weeklyDigestEnabled` → Insights summary (`refKey = ISO week`) |
| `/api/cron/renewal-heads-up` | daily | 90-day subscribers renewing in 3 days → heads-up (`refKey = currentPeriodEnd`) |
All cron handlers require `Authorization: Bearer ${CRON_SECRET}` and are idempotent through `EmailLog`.

## Free tools & waitlist
- Server actions with: Turnstile verification (`lib/turnstile.ts`) → IP hash `sha256(ip + IP_HASH_SALT + yyyy-mm-dd)` (`lib/iphash.ts`) → `FreeToolRun` count (≤ 3/day for the keyword checker) → run → insert `FreeToolRun`.
- Waitlist, newsletter, and “email me this report”: Turnstile + Zod email + consent → IP-hash cap (≤ 10/day shared, `FreeTool.PUBLIC_LEAD`) → upsert `Lead`.
- Magic link: five sends per address per hour (`EmailLog`) and ≤ 10/day per IP-hash (`FreeTool.MAGIC_LINK`). Missing client IP fails closed in production and uses loopback locally.

## Analytics
- `posthog-js` initialised client-side in cookieless (memory) persistence mode; `posthog-node` (`lib/analytics.ts`) for server events (`checkout_completed`, `forge_completed`). Identify users by `user.id` only, never by email. **No user content in event properties.**

## Environment variables (`.env.example`)

| Name | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | Prisma runtime | Supabase pooled (port 6543) |
| `DIRECT_URL` | `prisma.config.ts` | Supabase direct/session (port 5432) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase clients | Public key (older projects: "anon") |
| `SUPABASE_SECRET_KEY` | `deleteAccount`, magic-link generation | Server only |
| `ANTHROPIC_API_KEY` | `lib/ai/client.ts` | |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe | Test keys locally and on Preview (`sk_test_` or `rk_test_`). Live keys (`sk_live_` or `rk_live_`) only on Production. `stripe listen` locally |
| `STRIPE_PRICE_PRO_MONTHLY_USD`, `STRIPE_PRICE_PRO_QUARTERLY_USD`, `STRIPE_PRICE_PRO_MONTHLY_CAD`, `STRIPE_PRICE_PRO_QUARTERLY_CAD` | `plans.ts` | Current checkout Prices: US$24, US$59, CA$29, CA$75. Live ids on Production |
| `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_QUARTERLY` | webhook | Legacy Prices. Not used for new checkout |
| `STRIPE_COUPON_FOUNDING` | webhook | Not applied to new checkouts. Still recognized if an existing subscription used it |
| `RESEND_API_KEY`, `EMAIL_FROM` | `lib/email` | e.g. `RoleRefine <hello@mail.rolerefine.ca>` (verify the domain in Resend) |
| `MAILING_ADDRESS` | email footer | CASL requirement |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | analytics | Production PostHog project on Production |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | free tools, waitlist | |
| `IP_HASH_SALT` | `lib/iphash.ts` | Random 32+ chars; a different salt on Production |
| `CRON_SECRET` | cron routes | 1.1 |
| `NEXT_PUBLIC_APP_URL` | redirects, emails, OG | `https://www.rolerefine.ca` on Production |
| `SEED_USER_ID` | `prisma/seed.ts`, `scripts/dev-scenario.ts`, `scripts/dev-login.ts`, `/dev` | Dev only; must be unset on Production |
| `VERCEL_ENV` | `lib/deploy.ts`, `lib/env.ts` | Set by Vercel (`production` / `preview` / `development`). Do not set in `.env` |

`src/lib/env.ts` validates these with Zod (1.1-only ones optional until used). On Vercel Production it refuses a test Stripe key, a seed user id, and an http app URL. `vercelProductionIssues()` lists the secrets Production should have; they stay optional at boot so a missing live key does not take down marketing pages.

## Security & privacy checklist
- [x] Every query/mutation scoped by `userId`; every status change through `applyStatusChange`.
- [x] RLS enabled (no policies) on all 25 tables; new tables get it in their migration.
- [x] `"server-only"` in `lib/db.ts`, `lib/ai/*`, `lib/stripe.ts`, `lib/email/*` (send/magic-link/decide), every `queries.ts`. Email templates stay importable by React Email preview.
- [x] Explicit analytics events carry ids, enums, and counts. PostHog autocapture is the library default and is not turned off, so a click can include on-screen text. AI logs record kind, ids, token counts, and duration, not the prompt. Error boundaries log `digest` only.
- [x] Uploads: MIME + magic bytes (`%PDF`, `PK`), ≤ 5 MB, in memory only.
- [x] Free tools and waitlist: Turnstile + IP-hash rate limits; pasted text never stored. Keyword checker 3/day; public lead forms 10/day shared; magic link 5/address/hour and 10/IP/day.
- [x] Webhook signature verified; plan only changed by the webhook; cron routes require `CRON_SECRET` (1.1).
- [x] Marketing email only with stored CASL consent; unsubscribe + mailing address in every email. A real street address is still required before commercial email.
- [x] `deleteAccount`: cancel Stripe → delete User (cascade) → delete the Supabase auth user → sign out. Data export available. The auth secret is required before anything is deleted. A missing Stripe subscription is treated as already cancelled. Any other Stripe failure leaves the account in place.
- [x] Privacy policy at `/privacy` (November 11, 2026) describes the live data flows. It is not a legal opinion. A public privacy mailbox and a CASL mailing address are still unset.
- [x] Admin routes behind `requireAdmin()`.
- [x] `.gitignore`: `.env*` (not `.env.example`), `src/generated/`, `evals/out/`, `*.pdf`/`*.docx` outside `evals/fixtures/`.
- [x] `error.tsx` / `not-found.tsx` / `global-error.tsx`: branded copy, no error message leaked, not-owned resources are 404.

## Environments & deployment
| Env | Database | Stripe | Email | Notes |
|---|---|---|---|---|
| Local | Supabase `rolerefine-dev` | Test + `stripe listen` | Resend test / log to console | `npm run dev` |
| Preview | `rolerefine-dev` | Test | Disabled | Vercel per PR |
| Production | `rolerefine-prod` | Live | Resend (verified domain) | Vercel on `main` |

- `vercel.json` build command: `npm run db:deploy && next build` (applies Prisma migrations, then `next build`). Cron entries in 1.1.
- Vercel Production (`main` → `https://www.rolerefine.ca`): Supabase project `rolerefine-prod`. The production database address resolves to AWS ca-central-1 (Montreal), checked November 11, 2026. Vercel serverless region is `iad1` (Washington, D.C.). Pooled `DATABASE_URL` (port 6543) and session `DIRECT_URL` (port 5432). Stripe live mode; webhook `https://www.rolerefine.ca/api/stripe/webhook` for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`. The founding coupon is not applied to new checkouts. Two live Prices, each with USD and CAD: US$24 or CA$29 a month, and US$59 or CA$75 every 90 days. Checkout sends the selected currency. Resend on verified `mail.rolerefine.ca`, `EMAIL_FROM` `RoleRefine <hello@mail.rolerefine.ca>`. Auth Site URL `https://www.rolerefine.ca`; redirect allow list `https://www.rolerefine.ca/auth/callback` and `https://rolerefine.ca/auth/callback`. Google authorized origin `https://www.rolerefine.ca` and the Supabase callback. PostHog production project, cookieless. `SEED_USER_ID` unset. Hobby is non-commercial — switch the Vercel project to Pro before a live charge.
- Vercel Preview: `rolerefine-dev` and Stripe test keys. Email is not sent. A live Stripe secret is refused.
- CI: lint, typecheck, and unit tests on every PR. A second job runs the public browser smoke (`npm run e2e:smoke`) against `next build` and `next start`, with placeholder env and no database. It covers the homepage, pricing, demo, about, privacy, terms, sign-in, the branded 404, and the signed-out redirect from `/dashboard`. `npm run e2e` still runs the rest locally. The signed-in specs need `SUPABASE_SECRET_KEY` and `DIRECT_URL`. The happy path (sign in → import fixture → job → tailored resume → letter → export PDF → board Move to Applied) also needs `ANTHROPIC_API_KEY`; it creates a throwaway user in `rolerefine-dev` and deletes that user after. Four live model calls; about 2 minutes. Those specs skip when the secrets are unset, and they are not in CI.
- Fixed costs at launch ≈ Vercel Pro $20 + Supabase Pro $25 + domain; Resend and PostHog free tiers.

## npm scripts
```json
{
  "dev": "next dev", "build": "next build", "start": "next start",
  "lint": "eslint .", "typecheck": "tsc --noEmit",
  "test": "vitest run", "test:watch": "vitest", "e2e": "playwright test", "e2e:smoke": "playwright test tests/e2e/smoke.spec.ts",
  "db:migrate": "prisma migrate dev", "db:deploy": "prisma migrate deploy",
  "db:studio": "prisma studio", "db:generate": "prisma generate", "db:seed": "prisma db seed",
  "dev:login": "tsx scripts/dev-login.ts", "dev:scenario": "tsx scripts/dev-scenario.ts",
  "evals": "tsx --conditions=react-server evals/run.ts", "email:dev": "email dev --dir src/lib/email/templates",
  "postinstall": "prisma generate"
}
```
