import { describe, expect, it } from "vitest";
import { extractObject, parsePacket } from "@/engine/layer4/parse";
import { verifyGroup, type AgentCall, type GroupCase } from "@/engine/layer4/verify";

const group: GroupCase = {
  display: "Sable Holdings", currentTag: "INC_OBI", count: 1,
  sample: [{ description: "WIRE IN SABLE HOLDINGS", counterparty: "Sable Holdings", channel: "Wire", amount: 25_000, date: "2026-07-01" }],
  evidence: {
    inflowCount: 1, inflowTotal: 25_000, inflowMedianGapDays: null, inflowAmountCv: 0, outflowCount: 5, outflowTotal: 5_000,
    outflowMedianGapDays: 7, outflowsTaggedMca: 5, inflowsWithMatchingOutflow: 0, revenueKeyword: false,
  },
};
const packet = (verdict: string, suggested_category: string, confidence = 0.9, extra = {}) =>
  JSON.stringify({ verdict, suggested_category, confidence, evidence: ["fact"], source: null, reasoning: "because", ...extra });

async function run(replies: string[], g = group) {
  const calls: AgentCall[] = [];
  const verdict = await verifyGroup(g, async (call) => {
    calls.push(call);
    return replies[calls.length - 1]!;
  });
  return { verdict, calls };
}

describe("agent ladder", () => {
  it("stops after one call when the specialist confirms", async () => {
    const { verdict, calls } = await run([packet("confirm", "other_business_income", 0.9, { source: "bank interest" })]);
    expect(verdict).toMatchObject({ status: "CONFIRMED", finalTag: "INC_OBI", retag: false, withheld: null });
    expect(verdict.score).toBeCloseTo(100 * (0.45 + 0.3 + 0.14));
    expect(calls).toHaveLength(1);
    expect(calls[0]!.system).toContain("OTHER BUSINESS INCOME");
    expect(calls[0]!.user).toContain("REPAYMENT SIGNATURE");
    expect(calls[0]!.user).toContain("FINANCING CONTEXT");
  });

  it("retags when the second specialist agrees", async () => {
    const { verdict, calls } = await run([packet("reject", "loan_inflow", 0.8), packet("confirm", "loan_inflow", 1)]);
    expect(verdict).toMatchObject({ status: "REASSIGNED", finalTag: "INC_LOAN_INFLOWS", retag: true, confidence: 0.9 });
    expect(calls[1]!.user).toContain("CROSS-EXAMINATION");
    expect(calls.map((c) => c.webSearch)).toEqual([true, true]);
  });

  it("asks the adjudicator, without web search, when they disagree", async () => {
    const { verdict, calls } = await run([
      packet("reject", "loan_inflow"), packet("reject", "transfer"),
      '{"final_category":"transfer","confidence":0.4,"reasoning":"weak"}',
    ]);
    expect(calls[2]).toMatchObject({ webSearch: false });
    expect(calls[2]!.system).toContain("The Income - OBI specialist (owner of the current tag) rejected the tag and suggested Income - Loan Inflows");
    expect(calls[2]!.system).not.toContain("%s");
    expect(verdict).toMatchObject({ status: "ADJUDICATED", finalTag: "INC_TRANSFERS", retag: false });
    expect(verdict.withheld).toContain("below the 60");
  });

  it("keeps a specific income tag when the ruling lands back on its specialist", async () => {
    const { verdict } = await run(
      [packet("reject", "transfer"), packet("uncertain", "transfer"), '{"final_category":"other_business_income","confidence":1}'],
      { ...group, currentTag: "INC_CHECK_DEPOSITS" },
    );
    expect(verdict).toMatchObject({ finalTag: "INC_CHECK_DEPOSITS", retag: false, withheld: null });
  });

  it("changes nothing when a reply is unusable", async () => {
    expect((await run(["I cannot say."])).verdict).toMatchObject({ status: "UNCERTAIN", retag: false, finalTag: "INC_OBI" });
    const bad = await run([packet("reject", "loan_inflow"), packet("reject", "transfer"), "no ruling"]);
    expect(bad.verdict).toMatchObject({ status: "UNCERTAIN", retag: false });
  });
});

describe("reply parsing", () => {
  it("downgrades a rejection that names no other category", () => {
    expect(parsePacket(packet("reject", "transfer"), "transfer").verdict).toBe("uncertain");
    expect(parsePacket(packet("reject", "groceries"), "transfer").verdict).toBe("uncertain");
  });
  it("clamps confidence and caps evidence", () => {
    const p = parsePacket(packet("confirm", "transfer", 7, { evidence: Array(9).fill("x") }), "transfer");
    expect(p.confidence).toBe(1);
    expect(p.evidence).toHaveLength(5);
  });
  it.each([
    ['Sure: {"a":1} hope that helps', { a: 1 }],
    ['{"a":"<cite index=\'1\'>x</cite>"}', { a: "x" }],
    ['{"a":["x"],"b":"cut off}', { a: ["x"], b: "cut off" }],
    ['{"a":"line\nbreak",}', { a: "line break" }],
  ])("reads %s", (text, value) => expect(extractObject(text)).toEqual(value));
});
