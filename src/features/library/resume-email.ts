import { z } from "zod";

/** Address printed on a tailored resume. A blank resume email uses sign-in. */
export function printedResumeEmail(profile: {
  email: string;
  resumeEmail?: string | null;
}): string {
  const printed = profile.resumeEmail?.trim() ?? "";
  return printed.length > 0 ? printed : profile.email;
}

/**
 * What the import field starts with.
 * A valid address on the file is kept. Otherwise a saved resume email.
 * Blank leaves the sign-in address to be printed without copying it.
 */
export function prefillResumeEmail(input: {
  extracted: string | null;
  saved: string | null;
}): string {
  const fromFile = input.extracted?.trim() ?? "";
  if (fromFile.length > 0 && z.email().safeParse(fromFile).success) return fromFile;
  const saved = input.saved?.trim() ?? "";
  if (saved.length > 0 && z.email().safeParse(saved).success) return saved;
  return "";
}
