export type Direction = "CREDIT" | "DEBIT";

export interface Transaction {
  id: string;
  /** ISO yyyy-mm-dd, or null when the source date could not be read. */
  date: string | null;
  description: string;
  /** Always positive; `direction` carries the sign. */
  amount: number;
  direction: Direction;
  /** Resolved counterparty. Null means unknown, which keeps the row out of layers 2-4. */
  counterparty: string | null;
  channel: string | null;
}

export type AppliedBy =
  | "KEYWORD"
  | "KEYWORD_FALLBACK"
  | "MCA_DETECTION"
  | "MCA_DETECTION_BOOST"
  | "MCA_DETECTION_INFLOW"
  | "MCA_DETECTION_INFLOW_BOOST"
  | "REVENUE_DETECTION"
  | "AGENT_RETAG";

export interface TagResult {
  tag: string;
  appliedBy: AppliedBy;
  confidence: number;
  layer: 1 | 2 | 3 | 4;
  reason: string;
}

export type TagStore = Map<string, TagResult[]>;

export interface Category {
  code: string;
  name: string;
  class: "INCOME" | "EXPENSE";
  /** Lower number wins when several rules match. */
  priority: number;
}

export interface Rule {
  id: string;
  tag: string;
  pattern: string;
  type: "contains" | "exact" | "regex";
  direction: Direction | "ANY";
  confidence: number;
}

export const TAG = {
  incomeFallback: "INC_OBI",
  expenseFallback: "EXP_BUSINESS_DEBIT_PURCHASES",
  mcaRepayment: "EXP_MCA_REPAYMENT",
  saleOfGoods: "INC_SALE_OF_GOODS",
  loanInflows: "INC_LOAN_INFLOWS",
  transfers: "INC_TRANSFERS",
} as const;

export const isCredit = (t: Transaction) => t.direction === "CREDIT";

export function maxConfidence(tags: TagResult[]): number {
  return tags.reduce((max, t) => Math.max(max, t.confidence), 0);
}

/** Highest confidence wins; on a tie the later layer wins. */
export function bestTag(tags: TagResult[]): TagResult | null {
  let best: TagResult | null = null;
  for (const t of tags) if (!best || t.confidence >= best.confidence) best = t;
  return best;
}
