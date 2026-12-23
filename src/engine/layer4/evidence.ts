import { counterpartyKey, hasCounterparty, isAnonymousRail } from "../counterparty";
import { dayNumber, medianInt } from "../dates";
import { TAG, bestTag, isCredit, type TagResult, type TagStore, type Transaction } from "../types";

/** Credits from one counterparty sharing one current tag. One group gets one verdict. */
export interface Group {
  id: string;
  key: string;
  display: string;
  currentTag: string;
  transactionIds: string[];
  /** First few rows, which is all the agents are shown. */
  sample: Pick<Transaction, "description" | "counterparty" | "channel" | "amount" | "date">[];
  total: number;
  evidence: LedgerEvidence;
  /** False when the group is too small to be worth agent calls. */
  material: boolean;
}

export interface LedgerEvidence {
  inflowCount: number;
  inflowTotal: number;
  inflowMedianGapDays: number | null;
  inflowAmountCv: number;
  outflowCount: number;
  outflowTotal: number;
  outflowMedianGapDays: number | null;
  outflowsTaggedMca: number;
  inflowsWithMatchingOutflow: number;
  revenueKeyword: boolean;
}

export const SAMPLE_SIZE = 8;
const PERCENTILE = 85;
const FLOOR = 10_000;

/** Three tagged repayments, or four debits at a nine-day median gap or quicker. */
export function repaymentSignature(e: LedgerEvidence): boolean {
  return (
    e.outflowsTaggedMca >= 3 ||
    (e.outflowCount >= 4 && e.outflowMedianGapDays !== null && e.outflowMedianGapDays <= 9)
  );
}

/** A keyword match is trusted, except loan inflows, which are always checked. */
export function needsVerification(tags: TagResult[]): boolean {
  if (!tags.length || tags.some((t) => t.tag === TAG.loanInflows)) return true;
  return !tags.some((t) => t.appliedBy === "KEYWORD");
}

/** Builds every verification group with its ledger evidence, largest dollar total first. */
export function buildGroups(transactions: Transaction[], tags: TagStore): Group[] {
  const members = new Map<string, { key: string; tag: string; rows: Transaction[] }>();
  for (const t of transactions) {
    const own = tags.get(t.id) ?? [];
    if (!isCredit(t) || !hasCounterparty(t) || !needsVerification(own)) continue;
    const key = counterpartyKey(t);
    const tag = bestTag(own)?.tag ?? TAG.incomeFallback;
    const id = isAnonymousRail(key) ? `${key}|${tag}|${t.id}` : `${key}|${tag}`;
    const group = members.get(id) ?? { key, tag, rows: [] };
    group.rows.push(t);
    members.set(id, group);
  }

  const debits = transactions.filter((t) => !isCredit(t));
  const byKey = { credit: indexByKey(transactions.filter(isCredit)), debit: indexByKey(debits) };
  const debitDaysByCents = new Map<number, number[]>();
  for (const d of debits) {
    const day = dayNumber(d.date);
    if (day === null) continue;
    debitDaysByCents.set(cents(d), [...(debitDaysByCents.get(cents(d)) ?? []), day]);
  }

  const groups = [...members].map(([id, { key, tag, rows }]): Group => {
    const anonymous = isAnonymousRail(key);
    const inflows = anonymous ? rows : (byKey.credit.get(key) ?? []);
    const outflows = anonymous ? [] : (byKey.debit.get(key) ?? []);
    return {
      id,
      key,
      display: key,
      currentTag: tag,
      transactionIds: rows.map((r) => r.id),
      sample: rows.slice(0, SAMPLE_SIZE).map(({ description, counterparty, channel, amount, date }) => ({
        description, counterparty, channel, amount, date,
      })),
      total: sum(rows),
      material: true,
      evidence: {
        inflowCount: inflows.length,
        inflowTotal: sum(inflows),
        inflowMedianGapDays: medianGap(inflows),
        inflowAmountCv: variation(inflows),
        outflowCount: outflows.length,
        outflowTotal: sum(outflows),
        outflowMedianGapDays: medianGap(outflows),
        outflowsTaggedMca: outflows.filter((t) => tags.get(t.id)?.some((x) => x.tag === TAG.mcaRepayment)).length,
        inflowsWithMatchingOutflow: rows.filter((t) => {
          const day = dayNumber(t.date);
          return day !== null && (debitDaysByCents.get(cents(t)) ?? []).some((d) => Math.abs(d - day) <= 3);
        }).length,
        revenueKeyword: inflows.some((t) =>
          tags.get(t.id)?.some((x) => x.appliedBy === "KEYWORD" && x.tag === TAG.saleOfGoods),
        ),
      },
    };
  });

  const threshold = percentile(groups.map((g) => g.total), PERCENTILE);
  for (const g of groups) {
    g.material =
      g.currentTag === TAG.loanInflows ||
      repaymentSignature(g.evidence) ||
      g.evidence.outflowsTaggedMca > 0 ||
      g.total >= threshold ||
      g.total >= FLOOR;
  }
  return groups.sort((a, b) => b.total - a.total);
}

function indexByKey(rows: Transaction[]): Map<string, Transaction[]> {
  const index = new Map<string, Transaction[]>();
  for (const t of rows) {
    if (!hasCounterparty(t)) continue;
    const key = counterpartyKey(t);
    const list = index.get(key);
    if (list) list.push(t);
    else index.set(key, [t]);
  }
  return index;
}

const cents = (t: Transaction) => Math.round(t.amount * 100);
const sum = (rows: Transaction[]) => rows.reduce((a, t) => a + t.amount, 0);

function variation(rows: Transaction[]): number {
  if (rows.length < 2) return 0;
  const mean = sum(rows) / rows.length;
  if (mean === 0) return 0;
  return Math.sqrt(rows.reduce((a, t) => a + (t.amount - mean) ** 2, 0) / rows.length) / mean;
}

function medianGap(rows: Transaction[]): number | null {
  const days = rows.map((t) => dayNumber(t.date)).filter((d) => d !== null).sort((a, b) => a - b);
  return days.length < 2 ? null : medianInt(days.slice(1).map((d, i) => d - days[i]!));
}

/** Linear interpolation between the closest ranks. */
function percentile(values: number[], pct: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const rank = (pct / 100) * (s.length - 1);
  const lo = Math.floor(rank);
  return s[lo]! + (rank - lo) * (s[Math.ceil(rank)]! - s[lo]!);
}
