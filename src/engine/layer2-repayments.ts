import { counterpartyKey, hasCounterparty, isAnonymousRail } from "./counterparty";
import { businessDaysBetween, dayNumber, medianInt } from "./dates";
import { TAG, isCredit, maxConfidence, type TagStore, type Transaction } from "./types";

const MIN_PATTERN_SIZE = 3;
const CONFIDENCE_CAP = 0.8;

/**
 * Layer 2: finds advance repayments by their rhythm. Same counterparty, same amount to the
 * cent, taken daily or weekly. The counterparty is then a funder, so credits from it are
 * tagged as the advance itself.
 */
export function detectRepayments(transactions: Transaction[], tags: TagStore): void {
  const groups = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (isCredit(t) || !hasCounterparty(t)) continue;
    const key = counterpartyKey(t);
    if (isAnonymousRail(key) || maxConfidence(tags.get(t.id) ?? []) > CONFIDENCE_CAP) continue;
    const groupKey = `${key}|${Math.round(t.amount * 100)}`;
    groups.set(groupKey, [...(groups.get(groupKey) ?? []), t]);
  }

  for (const group of groups.values()) {
    const pattern = findPattern(group);
    if (!pattern) continue;
    const { members, frequency, regularity, confidence } = pattern;

    for (const t of members) {
      const existing = tags.get(t.id) ?? [];
      const already = existing.some((x) => x.tag === TAG.mcaRepayment);
      add(tags, t.id, {
        tag: TAG.mcaRepayment,
        appliedBy: already ? "MCA_DETECTION_BOOST" : "MCA_DETECTION",
        confidence,
        layer: 2,
        reason: `Recurring ${frequency.toLowerCase()} debit pattern (${members.length} payments, regularity ${regularity.toFixed(2)})`,
      });
    }
    tagFunderCredits(transactions, tags, counterpartyKey(members[0]!), frequency, members.length, confidence);
  }
}

function tagFunderCredits(
  transactions: Transaction[], tags: TagStore, funder: string,
  frequency: string, size: number, confidence: number,
): void {
  for (const t of transactions) {
    if (!isCredit(t) || !hasCounterparty(t) || counterpartyKey(t) !== funder) continue;
    const existing = tags.get(t.id) ?? [];
    if (existing.some((x) => x.layer === 2)) continue;
    const already = existing.some((x) => x.tag === TAG.loanInflows);
    if (!already && maxConfidence(existing) > CONFIDENCE_CAP) continue;
    add(tags, t.id, {
      tag: TAG.loanInflows,
      appliedBy: already ? "MCA_DETECTION_INFLOW_BOOST" : "MCA_DETECTION_INFLOW",
      confidence,
      layer: 2,
      reason: `Inflow from "${funder}", which receives a recurring ${frequency.toLowerCase()} repayment pattern (${size} payments)`,
    });
  }
}

function findPattern(group: Transaction[]) {
  if (group.length < MIN_PATTERN_SIZE) return null;
  const members = group
    .map((t) => ({ t, day: dayNumber(t.date) }))
    .filter((x): x is { t: Transaction; day: number } => x.day !== null)
    .sort((a, b) => a.day - b.day);
  if (members.length < MIN_PATTERN_SIZE) return null;

  const gaps = members.slice(1).map((m, i) => businessDaysBetween(members[i]!.day, m.day));
  const frequency = classify(medianInt(gaps));
  if (!frequency) return null;
  const regularity = regularityOf(gaps);
  const confidence = confidenceOf(frequency, regularity, members.length);
  return confidence > 0 ? { members: members.map((m) => m.t), frequency, regularity, confidence } : null;
}

type Frequency = "DAILY" | "WEEKLY";

/** Slower rhythms (bi-weekly, monthly) look like ordinary bills, so they never qualify. */
function classify(gap: number): Frequency | null {
  if (gap === 1) return "DAILY";
  if (gap >= 4 && gap <= 6) return "WEEKLY";
  return null;
}

function regularityOf(gaps: number[]): number {
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  if (mean === 0) return 0;
  const variance = gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length;
  return 1 / (1 + Math.sqrt(variance) / mean);
}

function confidenceOf(frequency: Frequency, regularity: number, count: number): number {
  if (frequency === "DAILY") {
    if (regularity > 0.7 && count > 10) return 0.9;
    if (regularity > 0.5 && count >= 5) return 0.8;
  } else if (regularity > 0.7 && count >= 5) {
    return 0.75;
  }
  return 0;
}

function add(tags: TagStore, id: string, tag: Parameters<TagStore["set"]>[1][number]): void {
  tags.set(id, [...(tags.get(id) ?? []), tag]);
}
