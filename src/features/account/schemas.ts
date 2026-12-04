import { z } from "zod";

import { APPLY_BY_LEAD_MAX } from "@/features/jobs/dates";

import { isIanaTimeZone } from "./preferences";

/** IANA timezone id from the browser (e.g. America/Toronto). */
export const timezoneSchema = z.string().trim().refine(isIanaTimeZone, "Invalid timezone");

export const setTimezoneSchema = z.object({
  timezone: timezoneSchema,
});

export const preferencesSchema = z.object({
  timezone: timezoneSchema,
  applyByLeadDays: z.number().int().min(1).max(APPLY_BY_LEAD_MAX).nullable(),
  emailRemindersEnabled: z.boolean(),
  weeklyDigestEnabled: z.boolean(),
  marketingConsent: z.boolean(),
});

/** The delete field must be this word, with this casing, and nothing else. */
export const DELETE_CONFIRMATION = "DELETE";

export const deleteAccountSchema = z.object({
  confirmation: z.literal(DELETE_CONFIRMATION),
});
