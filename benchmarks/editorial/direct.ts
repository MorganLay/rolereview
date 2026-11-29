/**
 * Direct baseline. The instruction file is copied unchanged.
 * The evidence section is the normalized library, the same facts the other arms see.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import type { LibrarySnapshot } from "@/features/library/schemas";
import { libraryPromptText } from "@/features/library/serialize";

let cached: string | null = null;

export function directBaselineInstructions(): string {
  cached ??= readFileSync(
    path.join(process.cwd(), "benchmarks", "prompts", "direct-baseline-v1.md"),
    "utf8",
  );
  return cached;
}

export function directBaselineUser(snapshot: LibrarySnapshot, posting: string): string {
  return `CANDIDATE FACTS:\n${libraryPromptText(snapshot)}\n\nJOB DESCRIPTION:\n${posting}`;
}
