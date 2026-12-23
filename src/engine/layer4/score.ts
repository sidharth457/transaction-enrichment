import { TAG } from "../types";
import { repaymentSignature, type LedgerEvidence } from "./evidence";

export type Status = "CONFIRMED" | "REASSIGNED" | "ADJUDICATED" | "UNCERTAIN";
export type Tier = "VERIFIED" | "MODERATE" | "REVIEW";

/** A reassignment below this score is recorded but not applied. */
export const RETAG_MIN_SCORE = 60;

const STABILITY: Record<Status, number> = {
  CONFIRMED: 1, REASSIGNED: 0.7, ADJUDICATED: 0.5, UNCERTAIN: 0.3,
};

/** How strongly the ledger itself backs the final category. */
export function corroboration(tag: string, e: LedgerEvidence, sourceNamed: boolean): number {
  switch (tag) {
    case TAG.saleOfGoods:
      if (e.revenueKeyword) return 1;
      return e.inflowCount >= 3 && e.inflowAmountCv > 0.1 ? 0.75 : 0.4;
    case TAG.loanInflows:
      if (repaymentSignature(e)) return 1;
      return e.inflowCount === 1 ? 0.6 : 0.4;
    case TAG.transfers: {
      const matched = e.inflowsWithMatchingOutflow;
      if (matched > 0 && matched * 2 >= e.inflowCount) return 1;
      return matched >= 1 ? 0.7 : 0.4;
    }
    case TAG.incomeFallback:
      return sourceNamed ? 0.7 : 0.5;
    default:
      return 0.4;
  }
}

/** 0 to 100: half agent confidence, 30% how undisputed the verdict was, 20% ledger support. */
export function verificationScore(confidence: number, status: Status, support: number): number {
  return 100 * (0.5 * confidence + 0.3 * STABILITY[status] + 0.2 * support);
}

export function tierOf(score: number): Tier {
  return score >= 85 ? "VERIFIED" : score >= 60 ? "MODERATE" : "REVIEW";
}
