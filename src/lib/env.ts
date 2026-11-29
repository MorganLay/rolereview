import "server-only";

import { z } from "zod";

import { deployEnvIssues, parseVercelEnv } from "@/lib/deploy";

/**
 * Validated environment. Import `env` everywhere — never read `process.env` in app code.
 * Secrets for later phases stay optional so local work doesn't need fake keys.
 * Auth requires NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
 * Placeholder values from `.env.example` (`<...>` or `...`) are treated as unset
 * for optional secrets only. `EMAIL_FROM` may include a display name in angle
 * brackets, so only `...` marks that value unset.
 */
function readOptional(name: string): string | undefined {
  const value = process.env[name];
  if (!value || value.includes("<") || value.includes("...")) return undefined;
  return value;
}

function readEmailFrom(): string | undefined {
  const value = process.env.EMAIL_FROM?.trim();
  if (!value || value.includes("...")) return undefined;
  return value;
}

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),

  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1),

  SUPABASE_SECRET_KEY: z.string().min(1).optional(),

  ANTHROPIC_API_KEY: z.string().min(1).optional(),

  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  STRIPE_PRICE_PRO_MONTHLY: z.string().min(1).optional(),
  STRIPE_PRICE_PRO_QUARTERLY: z.string().min(1).optional(),
  STRIPE_PRICE_PRO_MONTHLY_USD: z.string().min(1).optional(),
  STRIPE_PRICE_PRO_QUARTERLY_USD: z.string().min(1).optional(),
  STRIPE_PRICE_PRO_MONTHLY_CAD: z.string().min(1).optional(),
  STRIPE_PRICE_PRO_QUARTERLY_CAD: z.string().min(1).optional(),
  STRIPE_COUPON_FOUNDING: z.string().min(1).optional(),

  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(1).optional(),
  MAILING_ADDRESS: z.string().min(1).optional(),

  TURNSTILE_SECRET_KEY: z.string().min(1).optional(),
  IP_HASH_SALT: z.string().min(1).optional(),

  CRON_SECRET: z.string().min(1).optional(),

  SEED_USER_ID: z.string().min(1).optional(),

  /** "1" shows Questions for this job. Unset or any other value keeps it off. */
  JOB_QUESTIONS_ENABLED: z.string().optional(),

  /**
   * Which tailor runs. Unset means writer.
   * legacy keeps the previous tailor, repair, composition, and page fit.
   */
  TAILOR_PIPELINE: z.enum(["writer", "legacy"]).optional(),
});

const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_POSTHOG_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_POSTHOG_HOST: z.string().url().optional(),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().min(1).optional(),
});

const schema = serverSchema.merge(clientSchema);

export type Env = z.infer<typeof schema>;

function loadEnv(): Env {
  const parsed = schema.safeParse({
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: parseVercelEnv(process.env.VERCEL_ENV),
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
    SUPABASE_SECRET_KEY: readOptional("SUPABASE_SECRET_KEY"),
    ANTHROPIC_API_KEY: readOptional("ANTHROPIC_API_KEY"),
    STRIPE_SECRET_KEY: readOptional("STRIPE_SECRET_KEY"),
    STRIPE_WEBHOOK_SECRET: readOptional("STRIPE_WEBHOOK_SECRET"),
    STRIPE_PRICE_PRO_MONTHLY: readOptional("STRIPE_PRICE_PRO_MONTHLY"),
    STRIPE_PRICE_PRO_QUARTERLY: readOptional("STRIPE_PRICE_PRO_QUARTERLY"),
    STRIPE_PRICE_PRO_MONTHLY_USD: readOptional("STRIPE_PRICE_PRO_MONTHLY_USD"),
    STRIPE_PRICE_PRO_QUARTERLY_USD: readOptional("STRIPE_PRICE_PRO_QUARTERLY_USD"),
    STRIPE_PRICE_PRO_MONTHLY_CAD: readOptional("STRIPE_PRICE_PRO_MONTHLY_CAD"),
    STRIPE_PRICE_PRO_QUARTERLY_CAD: readOptional("STRIPE_PRICE_PRO_QUARTERLY_CAD"),
    STRIPE_COUPON_FOUNDING: readOptional("STRIPE_COUPON_FOUNDING"),
    RESEND_API_KEY: readOptional("RESEND_API_KEY"),
    EMAIL_FROM: readEmailFrom(),
    MAILING_ADDRESS: readOptional("MAILING_ADDRESS"),
    TURNSTILE_SECRET_KEY: readOptional("TURNSTILE_SECRET_KEY"),
    IP_HASH_SALT: readOptional("IP_HASH_SALT"),
    CRON_SECRET: readOptional("CRON_SECRET"),
    SEED_USER_ID: readOptional("SEED_USER_ID"),
    JOB_QUESTIONS_ENABLED: readOptional("JOB_QUESTIONS_ENABLED"),
    TAILOR_PIPELINE: readOptional("TAILOR_PIPELINE"),
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_POSTHOG_KEY: readOptional("NEXT_PUBLIC_POSTHOG_KEY"),
    NEXT_PUBLIC_POSTHOG_HOST: readOptional("NEXT_PUBLIC_POSTHOG_HOST"),
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: readOptional("NEXT_PUBLIC_TURNSTILE_SITE_KEY"),
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${details}`);
  }

  rejectStaleWriterFlag(readOptional("WRITER_ONLY_TAILOR"));

  const deployIssues = deployEnvIssues({
    vercelEnv: parsed.data.VERCEL_ENV,
    stripeSecretKey: parsed.data.STRIPE_SECRET_KEY,
    appUrl: parsed.data.NEXT_PUBLIC_APP_URL,
    seedUserId: parsed.data.SEED_USER_ID,
  });
  if (deployIssues.length > 0) {
    throw new Error(`Invalid environment: ${deployIssues.join("; ")}`);
  }

  return parsed.data;
}

export const env = loadEnv();

/** Questions for this job stay hidden until this is exactly "1". */
export function jobQuestionsEnabled(): boolean {
  return env.JOB_QUESTIONS_ENABLED === "1";
}

export type TailorPipeline = "writer" | "legacy";

/**
 * `WRITER_ONLY_TAILOR` is retired. A leftover value must not choose a pipeline.
 * Remove it and set `TAILOR_PIPELINE` when the previous tailor is required.
 */
export function rejectStaleWriterFlag(flag: string | undefined): void {
  if (flag === undefined) return;
  throw new Error(
    "Invalid environment: WRITER_ONLY_TAILOR is set. Remove it and set TAILOR_PIPELINE to writer or legacy.",
  );
}

/** Unset selects the writer. `legacy` is the previous tailor. Any other value is invalid. */
export function tailorPipelineFrom(value: string | undefined): TailorPipeline {
  if (value === undefined) return "writer";
  if (value === "writer" || value === "legacy") return value;
  throw new Error("Invalid environment: TAILOR_PIPELINE must be writer or legacy.");
}

/** The pipeline selected for this process. A change applies on the next start. */
export function tailorPipeline(): TailorPipeline {
  return tailorPipelineFrom(env.TAILOR_PIPELINE);
}

/** True when this process tailors with the writer. */
export function writerOnlyTailorEnabled(): boolean {
  return tailorPipeline() === "writer";
}
