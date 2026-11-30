/**
 * Anonymous final texts and a scoring sheet.
 * The packet does not name the pipeline. The key is a separate file.
 * Factual errors are not averaged into the editorial score.
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

export type ArmName = "A" | "B" | "C" | "D";

export type ArmText = {
  arm: ArmName;
  text: string;
};

export type BlindDocument = {
  label: string;
  text: string;
};

export type ComparisonPacket = {
  caseId: string;
  posting: string;
  /** Normalized library text. The same evidence every arm received. */
  evidence: string;
  documents: BlindDocument[];
  firstDraftLabel: string;
  reviewedLabel: string;
};

export type ComparisonKey = {
  caseId: string;
  labels: Record<string, ArmName>;
  firstDraft: "B";
  reviewed: "C";
};

const ARM_ORDER: ArmName[] = ["A", "B", "C", "D"];

export function buildComparisonPacket(input: {
  caseId: string;
  runId: string;
  posting: string;
  evidence: string;
  arms: readonly ArmText[];
}): { packet: ComparisonPacket; key: ComparisonKey } {
  const order = shuffled(input.runId, input.caseId);
  const byArm = new Map(input.arms.map((arm) => [arm.arm, arm.text]));
  const documents = order.map((arm, index) => ({
    label: `Document ${index + 1}`,
    text: byArm.get(arm) ?? "",
  }));
  const labels: Record<string, ArmName> = {};
  documents.forEach((document, index) => {
    const arm = order[index];
    if (arm) labels[document.label] = arm;
  });
  const firstDraftLabel = documents.find((document) => labels[document.label] === "B")?.label ?? "Document 1";
  const reviewedLabel = documents.find((document) => labels[document.label] === "C")?.label ?? "Document 2";
  return {
    packet: {
      caseId: input.caseId,
      posting: input.posting,
      evidence: input.evidence,
      documents,
      firstDraftLabel,
      reviewedLabel,
    },
    key: { caseId: input.caseId, labels, firstDraft: "B", reviewed: "C" },
  };
}

export function packetForReader(packet: ComparisonPacket): string {
  const documents = packet.documents
    .map((document) => `## ${document.label}\n\n${document.text}`)
    .join("\n\n");
  return `# ${packet.caseId}\n\n## Candidate evidence\n\n${packet.evidence}\n\n## Posting\n\n${packet.posting}\n\n${documents}\n`;
}

export function scoringSheet(): string {
  return readFileSync(path.join(process.cwd(), "benchmarks", "editorial", "SCORING.md"), "utf8");
}

function shuffled(runId: string, caseId: string): ArmName[] {
  const digest = createHash("sha256").update(`${runId}:${caseId}`).digest();
  const order = [...ARM_ORDER];
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swap = (digest[index] ?? 0) % (index + 1);
    const current = order[index];
    const other = order[swap];
    if (current === undefined || other === undefined) continue;
    order[index] = other;
    order[swap] = current;
  }
  return order;
}
