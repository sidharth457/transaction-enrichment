import "server-only";
import categories from "@/data/categories.json";
import rules from "@/data/rules.json";
import { KeywordLayer } from "@/engine/layer1-keywords";
import type { Category, Rule } from "@/engine/types";

/** The rule database stays on the server; the browser only sees the rule that matched a row. */
export const keywords = new KeywordLayer(rules as Rule[], categories as Category[]);
