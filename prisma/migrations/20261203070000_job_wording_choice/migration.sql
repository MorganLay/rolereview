-- Optional per-job wording. Null keeps the automatic tailor choice.
ALTER TABLE "Job" ADD COLUMN "wordingChoice" JSONB;
