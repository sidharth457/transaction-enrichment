import { describe, expect, it } from "vitest";
import type { Transaction } from "@/engine/types";
import { NO_FILTER, matches, plainName, plot, toRows } from "@/lib/view";

const tx = (id: string, date: string | null, direction: "CREDIT" | "DEBIT", description = "TOAST DEP"): Transaction =>
  ({ id, date, description, amount: 5, direction, counterparty: null, channel: null });

describe("ledger picture", () => {
  it("stacks money in up and money out down, per day", () => {
    const p = plot([tx("a", "2026-01-01", "CREDIT"), tx("b", "2026-01-01", "CREDIT"), tx("c", "2026-01-03", "DEBIT")], 100)!;
    expect(p.marks.map((m) => [m.index, m.bin, m.level])).toEqual([[0, 0, 1], [1, 0, 2], [2, 2, -1]]);
    expect(p).toMatchObject({ bins: 3, daysPerBin: 1, maxUp: 2, maxDown: 1 });
  });
  it("groups days when there is no room, and never overflows", () => {
    const p = plot([tx("a", "2026-01-01", "CREDIT"), tx("b", "2026-12-31", "CREDIT")], 100)!;
    expect(p.daysPerBin).toBe(4);
    expect(p.bins).toBeLessThanOrEqual(100);
    expect(Math.max(...p.marks.map((m) => m.bin))).toBeLessThan(p.bins);
  });
  it("leaves out undated rows", () => {
    expect(plot([tx("a", null, "CREDIT")], 50)).toBeNull();
    expect(plot([tx("a", null, "CREDIT"), tx("b", "2026-01-01", "DEBIT")], 50)!.marks).toHaveLength(1);
  });
  it("puts the most frequent payee nearest the line", () => {
    const p = plot([tx("rare", "2026-01-01", "DEBIT", "RARE"), tx("x", "2026-01-01", "DEBIT", "RENT"), tx("y", "2026-01-02", "DEBIT", "RENT")], 50)!;
    expect(p.marks.find((m) => m.index === 1)!.level).toBe(-1);
    expect(p.marks.find((m) => m.index === 0)!.level).toBe(-2);
  });
});

describe("rows", () => {
  it("separates unrecognized rows from layer 1, and filters", () => {
    const tag = (appliedBy: "KEYWORD" | "KEYWORD_FALLBACK") => [{ tag: "INC_OBI", appliedBy, confidence: 0.5, layer: 1 as const, reason: "" }];
    const rows = toRows({ transactions: [tx("a", null, "CREDIT"), tx("b", null, "CREDIT"), tx("c", null, "CREDIT")], tags: { a: tag("KEYWORD"), b: tag("KEYWORD_FALLBACK") } });
    expect(rows.map((r) => r.layer)).toEqual([1, 0, null]);
    expect(rows.filter((r) => matches(r, { ...NO_FILTER, layer: 0 }))).toHaveLength(1);
    expect(rows.filter((r) => matches(r, { ...NO_FILTER, query: " toast " }))).toHaveLength(3);
  });
  it("writes category names plainly", () => {
    expect(plainName("EXP_BANK_FEES", "Expense - Bank Fees")).toBe("Bank fees");
    expect(plainName("INC_OBI", "Income - OBI")).toBe("Other business income");
  });
});
