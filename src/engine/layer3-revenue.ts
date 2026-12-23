import { counterpartyKey, hasCounterparty, isAnonymousRail } from "./counterparty";
import { TAG, isCredit, maxConfidence, type TagStore, type Transaction } from "./types";

const CONFIDENCE_CAP = 0.85;
const MIN_RECURRING = 3;
const EPSILON = 1e-9;

interface Vote {
  side: "revenue" | "not_revenue" | "neutral";
  weight: number;
  reason: string;
}

/**
 * Layer 3: decides whether uncertain credits are really sales. Only senders seen three or
 * more times qualify, then three detectors vote on the pattern.
 */
export function detectRevenue(transactions: Transaction[], tags: TagStore): void {
  const credits = new Map<string, number[]>();
  const debits = new Map<string, number>();
  for (const t of transactions) {
    if (!hasCounterparty(t)) continue;
    const key = counterpartyKey(t);
    if (isCredit(t)) credits.set(key, [...(credits.get(key) ?? []), t.amount]);
    else debits.set(key, (debits.get(key) ?? 0) + 1);
  }

  for (const t of transactions) {
    if (!isCredit(t) || !hasCounterparty(t)) continue;
    const existing = tags.get(t.id) ?? [];
    if (!existing.length || maxConfidence(existing) >= CONFIDENCE_CAP) continue;
    const key = counterpartyKey(t);
    const amounts = credits.get(key) ?? [];
    if (isAnonymousRail(key) || amounts.length < MIN_RECURRING) continue;

    const votes = [variability(amounts), pairing(debits.get(key) ?? 0), amountShape(t.amount, amounts)];
    const total = (side: Vote["side"]) =>
      votes.filter((v) => v.side === side).reduce((a, v) => a + v.weight, 0);
    const against = total("not_revenue");
    const net = total("revenue") - against;
    if (against >= 1 || net < 0.3 - EPSILON) continue;

    tags.set(t.id, [
      ...existing,
      {
        tag: TAG.saleOfGoods,
        appliedBy: "REVENUE_DETECTION",
        confidence: net >= 1 - EPSILON ? 0.9 : 0.75,
        layer: 3,
        reason: `Reads as revenue (net score ${net.toFixed(2)}): ${votes.map((v) => v.reason).join("; ")}`,
      },
    ]);
  }
}

function variability(amounts: number[]): Vote {
  const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
  const variance = amounts.reduce((a, x) => a + (x - mean) ** 2, 0) / amounts.length;
  const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
  return cv > 0.05
    ? { side: "revenue", weight: 0.85, reason: `recurring sender (${amounts.length}x), varying amounts` }
    : { side: "not_revenue", weight: 0.6, reason: `recurring sender (${amounts.length}x), fixed amounts` };
}

function pairing(debitCount: number): Vote {
  return debitCount > 0
    ? { side: "not_revenue", weight: 0.8, reason: `money also flows back to them (${debitCount} debits)` }
    : { side: "neutral", weight: 0.5, reason: "one-directional flow" };
}

function amountShape(amount: number, amounts: number[]): Vote {
  if (amount < 1) {
    return { side: "not_revenue", weight: 0.7, reason: "micro amount, likely verification or interest" };
  }
  const peerMean = (amounts.reduce((a, b) => a + b, 0) - amount) / (amounts.length - 1);
  const outlier = peerMean > 0 && amount >= peerMean * 3 && amount >= 10_000;
  const round = amount >= 1_000 && amount === Math.round(amount / 100) * 100;
  if (outlier && round) {
    return { side: "not_revenue", weight: 0.55, reason: "outlier round amount, possible owner contribution" };
  }
  if (outlier) {
    return { side: "revenue", weight: 0.4, reason: "outlier amount, likely a large one-off payment" };
  }
  return { side: "revenue", weight: 0.3, reason: "amount in this sender's usual range" };
}
