import { cleanDescription } from "@/engine/counterparty";
import { dayNumber } from "@/engine/dates";
import type { TagResult, Transaction } from "@/engine/types";
import { finalTag, type Run } from "./run";

/** 0 is the default category; 1 to 4 are the layers. */
export type Layer = 0 | 1 | 2 | 3 | 4;

export interface Row {
  t: Transaction;
  tag: TagResult | null;
  /** Null until the rules have run. */
  layer: Layer | null;
}

export const LAYERS: { layer: Layer; name: string; note: string }[] = [
  { layer: 1, name: "Keyword rules", note: "The description names someone we know" },
  { layer: 2, name: "Repayment patterns", note: "Same payee and amount, daily or weekly" },
  { layer: 3, name: "Revenue detection", note: "Repeat payers that behave like customers" },
  { layer: 4, name: "Agent changes", note: "Moved after AI agents checked the payer" },
  { layer: 0, name: "Not recognized", note: "Keeps the default category" },
];

export function toRows(run: Pick<Run, "transactions" | "tags">): Row[] {
  return run.transactions.map((t) => {
    const tag = finalTag(run.tags[t.id] ?? []);
    return { t, tag, layer: tag && (tag.appliedBy === "KEYWORD_FALLBACK" ? 0 : tag.layer) };
  });
}

export interface Filter { layer: Layer | null; category: string; query: string }

export const NO_FILTER: Filter = { layer: null, category: "", query: "" };

export function matches({ t, tag, layer }: Row, f: Filter): boolean {
  return (f.layer === null || layer === f.layer) &&
    (!f.category || tag?.tag === f.category) &&
    (!f.query || `${t.description} ${t.counterparty ?? ""}`.toLowerCase().includes(f.query.trim().toLowerCase()));
}

export interface Mark { index: number; bin: number; level: number }

export interface Plot {
  marks: Mark[];
  /** Day number of the first column. */
  start: number;
  bins: number;
  daysPerBin: number;
  maxUp: number;
  maxDown: number;
}

/**
 * Places one mark per dated transaction: columns are dates, money in stacks up and money
 * out stacks down. Frequent payees sit nearest the line, so regular payments form bands.
 */
export function plot(transactions: Transaction[], maxBins: number): Plot | null {
  const dated = transactions.flatMap((t, index) => {
    const day = dayNumber(t.date);
    return day === null ? [] : [{ index, day, t, key: cleanDescription(t.description) }];
  });
  if (!dated.length) return null;

  let start = Infinity, end = -Infinity;
  const frequency = new Map<string, number>();
  for (const d of dated) {
    start = Math.min(start, d.day);
    end = Math.max(end, d.day);
    frequency.set(d.key, (frequency.get(d.key) ?? 0) + 1);
  }
  const daysPerBin = Math.max(1, Math.ceil((end - start + 1) / Math.max(1, maxBins)));
  dated.sort((a, b) => frequency.get(b.key)! - frequency.get(a.key)! || a.key.localeCompare(b.key) || a.day - b.day);

  const up = new Map<number, number>(), down = new Map<number, number>();
  const marks = dated.map(({ index, day, t }) => {
    const bin = Math.floor((day - start) / daysPerBin);
    const stack = t.direction === "CREDIT" ? up : down;
    const level = (stack.get(bin) ?? 0) + 1;
    stack.set(bin, level);
    return { index, bin, level: t.direction === "CREDIT" ? level : -level };
  });
  return {
    marks, start, daysPerBin, bins: Math.floor((end - start) / daysPerBin) + 1,
    maxUp: Math.max(0, ...up.values()), maxDown: Math.max(0, ...down.values()),
  };
}

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export const usd = (n: number) => currency.format(n);
export const usdWhole = (n: number) => whole.format(n);
export const signed = (t: Transaction) => `${t.direction === "CREDIT" ? "+" : "\u2212"}${usd(t.amount)}`;
export const showDate = (iso: string | null) => (iso ? date.format(new Date(`${iso}T00:00:00Z`)) : "No date");
export const count = (n: number, noun: string, plural = `${noun}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? noun : plural}`;

const SPELLED: Record<string, string> = {
  INC_OBI: "Other business income", EXP_COGS: "Cost of goods", EXP_MCA_REPAYMENT: "Cash advance repayment",
  EXP_BNPL_FINANCING: "Buy now, pay later", EXP_CREDIT_CARD_PAYMENTS: "Credit card payments", EXP_BUSINESS_CHECKS: "Checks",
  EXP_BUSINESS_DEBIT_PURCHASES: "Debit purchases", EXP_EQUIPMENT_AND_CAPEX: "Equipment", INC_LOAN_INFLOWS: "Loan inflows",
};

/** "Expense - Bank Fees" reads as "Bank fees" on screen; exports keep the full name. */
export function plainName(code: string, name: string): string {
  const s = SPELLED[code] ?? name.replace(/^(Income|Expense) - /, "");
  return s.charAt(0) + s.slice(1).toLowerCase();
}
