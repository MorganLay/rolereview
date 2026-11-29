import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { directBaselineInstructions, directBaselineUser } from "../../benchmarks/editorial/direct";
import { reviewerSystem, reviseSystem, writerSystem } from "../../benchmarks/editorial/prompts";
import { buildComparisonPacket, packetForReader, scoringSheet } from "../../benchmarks/editorial/packets";
import { runProductionArm } from "../../benchmarks/editorial/production";
import { allowCall, chargedUsd, tallyAttempts } from "../../benchmarks/editorial/spend";
import type { StageResponse } from "../../benchmarks/editorial/types";

import { jobAnalysis, librarySnapshot, tailorOutput } from "./tailor-fixture";

describe("comparison spend, packets, and production isolation", () => {
  it("finishes when the cap equals the sum of call ceilings", () => {
    const ceilings = [0.11, 0.17, 0.09];
    const cap = ceilings.reduce((sum, value) => sum + value, 0);
    let spent = 0;
    for (const ceiling of ceilings) {
      expect(allowCall(spent, ceiling, cap)).toBe(true);
      spent += ceiling;
    }
    expect(spent).toBeCloseTo(cap);
  });

  it("shows that a flat 0.40 reserve blocks a run whose cap is the real ceiling", () => {
    const ceilings = [0.11, 0.17, 0.09];
    const cap = ceilings.reduce((sum, value) => sum + value, 0);
    let spent = 0;
    let started = 0;
    for (const ceiling of ceilings) {
      if (spent + 0.4 <= cap) {
        started += 1;
        spent += ceiling;
      }
    }
    expect(started).toBe(0);
    expect(allowCall(0, ceilings[0] ?? 0, cap)).toBe(true);
  });

  it("counts retries and failed billable requests", () => {
    const tally = tallyAttempts([
      { label: "C:verify", ok: false, costUsd: 0.02 },
      { label: "C:verify", ok: true, costUsd: 0.03 },
      { label: "A:repair", ok: false, costUsd: 0 },
    ]);
    expect(tally.attempts).toBe(3);
    expect(tally.retries).toBe(1);
    expect(tally.failedBillable).toBe(1);
    expect(tally.spentUsd).toBeCloseTo(0.05);
  });

  it("charges an unknown failure at the reserved ceiling", () => {
    expect(chargedUsd("unknown", 0, 0.17)).toBe(0.17);
    expect(chargedUsd("not-sent", 0, 0.17)).toBe(0);
    expect(chargedUsd("known", 0.04, 0.17)).toBe(0.04);
    const tally = tallyAttempts([{ label: "C:writer", ok: false, costUsd: 0.17, billing: "unknown" }]);
    expect(tally.unknownBilling).toBe(1);
    expect(tally.failedBillable).toBe(1);
  });

  it("hides arm names in the packet and keeps the first-draft key separate", () => {
    const built = buildComparisonPacket({
      caseId: "P001-J001",
      runId: "preview-test",
      posting: "Keep the plant work.",
      evidence: "Normalized library facts for the candidate.",
      arms: [
        { arm: "A", text: "alpha resume" },
        { arm: "B", text: "bravo resume" },
        { arm: "C", text: "charlie resume" },
        { arm: "D", text: "delta resume" },
      ],
    });
    const reader = packetForReader(built.packet);
    expect(reader).toMatch(/alpha resume/);
    expect(reader).toMatch(/bravo resume/);
    expect(reader).toMatch(/## Candidate evidence/);
    expect(reader).toMatch(/Normalized library facts/);
    expect(reader).not.toMatch(/Arm A|first draft/i);
    expect(built.key.labels[built.packet.firstDraftLabel]).toBe("B");
    expect(built.key.labels[built.packet.reviewedLabel]).toBe("C");
    expect(scoringSheet()).toMatch(/## Factual errors/);
    expect(scoringSheet()).toMatch(/## Relevant omissions/);
    expect(scoringSheet()).toMatch(/## Writing quality/);
    expect(scoringSheet()).toMatch(/## Submission effort/);
    expect(scoringSheet()).toMatch(/Miss:/);
    expect(scoringSheet()).toMatch(/False alarm:/);
    expect(scoringSheet()).toMatch(/not a certification/);
  });

  it("keeps the direct baseline instructions and swaps only the evidence", () => {
    const file = readFileSync(
      path.join(process.cwd(), "benchmarks", "prompts", "direct-baseline-v1.md"),
      "utf8",
    );
    expect(directBaselineInstructions()).toBe(file);
    const user = directBaselineUser(librarySnapshot(), "Data center posting");
    expect(user.startsWith("CANDIDATE FACTS:")).toBe(true);
    expect(user).toMatch(/Junior Program Officer/);
    expect(user).not.toMatch(/ORIGINAL RESUME/);
    expect(file).toMatch(/expert resume editor/);
  });

  it("runs production stages without a user record", async () => {
    const seen: string[] = [];
    const result = await runProductionArm({
      snapshot: librarySnapshot(),
      posting: "Analyst posting",
      title: "Analyst",
      company: "Northwind",
      length: "auto",
      fit: async (content) => content,
      call: async (request) => {
        seen.push(request.label);
        if (request.label === "analyze") return reply(jobAnalysis());
        if (request.label === "tailor") return reply(modelTailor());
        return reply(null, false);
      },
    });
    expect(seen[0]).toBe("analyze");
    expect(seen).toContain("tailor");
    expect(result.status).toBe("complete");
    expect(result.text.length).toBeGreaterThan(0);
  });

  it("keeps the diagnostic misses out of the frozen prompts", () => {
    const misses = readFileSync(path.join(process.cwd(), "benchmarks", "editorial", "DIAGNOSTIC-MISSES.md"), "utf8");
    expect(misses).toMatch(/39kton food plant/);
    expect(misses).toMatch(/2015-08/);
    expect(misses).toMatch(/not a prompt/);
    const prompts = `${writerSystem()}\n${reviewerSystem()}\n${reviseSystem()}`;
    expect(prompts).not.toMatch(/39kton/);
    expect(prompts).not.toMatch(/2015-08/);
  });
});

function reply(data: unknown, ok = true): StageResponse {
  return { ok, data, inputTokens: 10, outputTokens: 10, costUsd: 0.01 };
}

function modelTailor() {
  const base = tailorOutput();
  return {
    ...base,
    plan: {
      hiringFor: "Analyst",
      positioning: "Reporting",
      narrative: "Reports",
      priorities: [],
      qualifications: [],
      evidence: [],
      gaps: [],
      closeCall: false,
      headline: "",
    },
    entries: base.entries.map((entry) => ({
      ref: entry.ref,
      bullets: entry.bullets.map((bullet) => ({
        sourceRefs: bullet.sourceRefs,
        text: bullet.text,
        variantId: null,
        choice: "canonical" as const,
        what: "",
        why: "",
        requirementIds: [],
      })),
    })),
  };
}
