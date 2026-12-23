import { TAG, isCredit, type Category, type Rule, type TagResult, type Transaction } from "./types";

interface Compiled {
  rule: Rule;
  matches: (upperDescription: string) => boolean;
}

/**
 * Layer 1: the keyword database. Rules are tried in category priority order and the first
 * one that matches the description in the right direction wins.
 */
export class KeywordLayer {
  private readonly compiled: Compiled[];

  constructor(rules: Rule[], categories: Category[]) {
    const priority = new Map(categories.map((c) => [c.code, c.priority]));
    this.compiled = rules
      .filter((r) => r.pattern !== "" && priority.has(r.tag))
      .sort((a, b) => priority.get(a.tag)! - priority.get(b.tag)!)
      .map((rule) => ({ rule, matches: matcher(rule) }));
  }

  tag(t: Transaction): TagResult {
    const description = t.description.toUpperCase().trim();
    const hit = this.compiled.find(
      ({ rule, matches }) =>
        (rule.direction === "ANY" || rule.direction === t.direction) && matches(description),
    );
    if (hit) {
      return {
        tag: hit.rule.tag,
        appliedBy: "KEYWORD",
        confidence: hit.rule.confidence,
        layer: 1,
        reason: `Matched keyword "${hit.rule.pattern.trim()}"`,
      };
    }
    return {
      tag: isCredit(t) ? TAG.incomeFallback : TAG.expenseFallback,
      appliedBy: "KEYWORD_FALLBACK",
      confidence: 0.5,
      layer: 1,
      reason: `No keyword matched, so the default ${isCredit(t) ? "income" : "expense"} category applies`,
    };
  }
}

function matcher(rule: Rule): Compiled["matches"] {
  if (rule.type === "regex") {
    const re = new RegExp(rule.pattern, "i");
    return (d) => re.test(d);
  }
  const pattern = rule.pattern.toUpperCase();
  return rule.type === "exact" ? (d) => d === pattern : (d) => d.includes(pattern);
}
