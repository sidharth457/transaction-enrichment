import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildGroups } from "@/engine/layer4/evidence";
import { corroboration, verificationScore, type Status } from "@/engine/layer4/score";
import { runRuleLayers } from "@/engine/pipeline";
import type { Transaction } from "@/engine/types";
import { keywords } from "@/server/rules";

/**
 * Golden results from the reference engine, on generated ledgers. Point GOLDEN_DIR at a
 * folder of l<N>.json / o<N>.json pairs to compare a larger set.
 */
const dir = process.env.GOLDEN_DIR ?? path.resolve(import.meta.dirname, "golden");
const read = (f: string) => JSON.parse(readFileSync(path.join(dir, f), "utf8"));
const cases = readdirSync(dir).filter((f) => /^l\d+\.json$/.test(f));
const near = (n: unknown) => (typeof n === "number" ? Number(n.toFixed(6)) : n);

describe("matches the reference engine", () => {
  it.each(cases)("%s", (file) => {
    const ledger = read(file) as Transaction[];
    const golden = read(file.replace("l", "o"));
    const tags = runRuleLayers(ledger, keywords);

    const mine = Object.fromEntries(
      [...tags].map(([id, list]) => [id, list.map((t) => [t.tag, t.appliedBy, t.confidence])]),
    );
    expect(mine).toEqual(golden.tags);

    const byIds = (a: { ids: string[] }, b: { ids: string[] }) => a.ids[0]!.localeCompare(b.ids[0]!);
    const groups = buildGroups(ledger, tags).map((g) => ({
      key: g.key,
      tag: g.currentTag,
      ids: g.transactionIds,
      material: g.material,
      ev: [
        g.evidence.inflowCount, g.evidence.inflowTotal, g.evidence.inflowMedianGapDays, g.evidence.inflowAmountCv,
        g.evidence.outflowCount, g.evidence.outflowTotal, g.evidence.outflowMedianGapDays,
        g.evidence.outflowsTaggedMca, g.evidence.inflowsWithMatchingOutflow, g.evidence.revenueKeyword,
      ].map(near),
      scores: ["INC_SALE_OF_GOODS", "INC_LOAN_INFLOWS", "INC_TRANSFERS", "INC_OBI", "INC_CHECK_DEPOSITS"].flatMap((tag) =>
        (["CONFIRMED", "REASSIGNED", "ADJUDICATED", "UNCERTAIN"] as Status[]).map((s) =>
          near(verificationScore(0.8, s, corroboration(tag, g.evidence, s === "CONFIRMED"))),
        ),
      ),
    }));
    const expected = golden.groups.map((g: { ev: unknown[]; scores: number[] }) => ({
      ...g, ev: g.ev.map(near), scores: g.scores.map(near),
    }));
    expect(groups.sort(byIds)).toEqual(expected.sort(byIds));
  });
});
