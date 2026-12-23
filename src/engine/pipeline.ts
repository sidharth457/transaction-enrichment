import { KeywordLayer } from "./layer1-keywords";
import { detectRepayments } from "./layer2-repayments";
import { detectRevenue } from "./layer3-revenue";
import type { TagStore, Transaction } from "./types";

/** Runs layers 1 to 3 over a whole ledger. Deterministic, no model calls. */
export function runRuleLayers(transactions: Transaction[], keywords: KeywordLayer): TagStore {
  const tags: TagStore = new Map(transactions.map((t) => [t.id, [keywords.tag(t)]]));
  detectRepayments(transactions, tags);
  detectRevenue(transactions, tags);
  return tags;
}
