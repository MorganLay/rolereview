import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { HELD_OUT_CASES } from "../../benchmarks/editorial/cases";
import { writerSystem } from "../../benchmarks/editorial/prompts";
import {
  REGRESSION_CASES,
  SYNTHETIC_CASES,
  assertNewResultDirectory,
  balancedOrders,
  regressionPacket,
  regressionSource,
  runRegressionCase,
  writerArmRequest,
} from "../../benchmarks/editorial/regression";
import { stageCeiling } from "../../benchmarks/editorial/regression-plan";
import { SYSTEM as TAILOR_SYSTEM } from "@/lib/ai/prompts/tailor";
import { tailorPipeline } from "@/lib/env";
import type { StageResponse } from "../../benchmarks/editorial/types";

import { jobAnalysis, librarySnapshot, tailorOutput } from "./tailor-fixture";

describe("writer regression harness", () => {
  it("uses one existing pairing for each sourced candidate and leaves the synthetic cases out", () => {
    expect(REGRESSION_CASES).toHaveLength(20);
    expect(new Set(REGRESSION_CASES.map((id) => id.slice(0, 4))).size).toBe(20);
    expect(REGRESSION_CASES[0]).toBe("P001-J001");
    expect(REGRESSION_CASES[19]).toBe("P020-J044");
    expect(REGRESSION_CASES.filter((id) => regressionSource(id) === "diagnostic")).toHaveLength(10);
    expect(REGRESSION_CASES.filter((id) => regressionSource(id) === "earlier-editorial")).toHaveLength(10);
    expect(REGRESSION_CASES.some((id) => (HELD_OUT_CASES as readonly string[]).includes(id))).toBe(true);
    for (const id of SYNTHETIC_CASES) expect(REGRESSION_CASES).not.toContain(id);
  });

  it("assigns half the documents each way", () => {
    const orders = balancedOrders("freeze", REGRESSION_CASES);
    const first = [...orders.values()].filter((order) => order[0] === "production").length;
    expect(first).toBe(10);
  });

  it("gives both arms the same posting and analysis and does not call a reviewer", async () => {
    expect(tailorPipeline()).toBe("writer");
    const snapshot = librarySnapshot();
    const seen: { arm: string; label: string; user: string; system: string }[] = [];
    const result = await runRegressionCase({
      snapshot,
      posting: "Analyst posting for the shared reading",
      title: "Stored title",
      company: "Stored company",
      fit: async (content) => content,
      measure: async () => ({ textAgrees: true, missingLines: [] }),
      call: async (request) => {
        seen.push({ arm: request.arm, label: request.label, user: request.user, system: request.system });
        if (request.label === "analyze") return reply(jobAnalysis());
        if (request.label === "tailor") return reply(modelTailor());
        if (request.label === "writer") {
          return reply({ headline: "Analyst", summary: "Reports.", sections: [], skillRefs: [] });
        }
        return reply(null, false);
      },
    });
    const analyze = seen.filter((call) => call.label === "analyze");
    expect(analyze).toHaveLength(1);
    expect(analyze[0]?.arm).toBe("shared");
    expect(seen.some((call) => call.label === "reviewer")).toBe(false);
    const tailor = seen.find((call) => call.label === "tailor");
    const writer = seen.find((call) => call.label === "writer");
    expect(tailor?.system).toBe(TAILOR_SYSTEM);
    expect(tailor?.user).toContain("Title: Stored title");
    expect(writer?.system).toBe(writerSystem());
    expect(writer?.user).toBe(writerArmRequest(snapshot, "Analyst posting for the shared reading").user);
    expect(writer?.user).toContain("Analyst posting for the shared reading");
    expect(writer?.user).not.toContain("saved-wording");
    expect(result.analysisOk).toBe(true);
    expect(result.productionStatus).toBe("complete");
    expect(result.writerStatus).toBe("complete");
    expect(result.writerReason).toMatch(/No previous resume/);
  });

  it("keeps arm names out of the packet", () => {
    const built = regressionPacket({
      caseId: "P001-J001",
      posting: "Keep the plant work.",
      evidence: "Normalized library facts.",
      order: ["writer", "production"],
      production: "alpha resume",
      writer: "bravo resume",
    });
    expect(built.reader).toMatch(/## Document 1/);
    expect(built.reader).toMatch(/## Document 2/);
    expect(built.reader).not.toMatch(/production|writer|Arm /);
    expect(built.key.documents["Document 1"]).toBe("writer");
    expect(built.key.documents["Document 2"]).toBe("production");
  });

  it("refuses to overwrite a result folder", () => {
    const root = mkdtempSync(path.join(tmpdir(), "writer-regression-"));
    const directory = path.join(root, "writer-regression-2026-11-28T00-00-00-000Z");
    mkdirSync(directory);
    expect(() => assertNewResultDirectory(directory)).toThrow(/overwrite/);
    expect(() => assertNewResultDirectory(path.join(root, "editorial-held-out-old"))).toThrow(/outside/);
  });

  it("reserves the full output cap, including padded input", () => {
    const ceiling = stageCeiling(1000, 4000, "sonnet");
    expect(ceiling).toBeCloseTo((5000 * 2 + 16000 * 10) / 1_000_000);
  });
});

function reply(data: unknown, ok = true): StageResponse {
  return { ok, data, inputTokens: ok ? 10 : 1, outputTokens: ok ? 10 : 0, costUsd: 0.01, billing: "known" };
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
