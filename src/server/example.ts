import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { runRuleLayers } from "@/engine/pipeline";
import { guessMapping, readCsv, toTransactions } from "@/lib/csv";
import { keywords } from "./rules";

/** Counterparties in the made-up sample, written by hand so the example needs no model call. */
const COUNTERPARTIES: [RegExp, string][] = [
  [/COPPERLINE CAPITAL/, "Copperline Capital"], [/BRIGHT QUAY/, "Bright Quay Advance"], [/TOAST/, "Toast"],
  [/LARKSPUR/, "Larkspur Co-Working"], [/FENWICK/, "Fenwick Events"], [/GUSTO/, "Gusto"],
  [/GORDON FOOD/, "Gordon Food Service"], [/ELM STREET/, "Elm Street Properties"], [/COMCAST/, "Comcast Business"],
  [/HARTFORD/, "The Hartford"], [/ROSA DELGADO/, "Rosa Delgado"], [/NORTHBANK/, "Northbank Insurance"],
  [/MARCO/, "Marco Plumbing"], [/SABLE/, "Sable Holdings Group"],
];

/** The sample ledger run through the real layers 1 to 3. */
export function buildExample() {
  const sheet = readCsv(readFileSync(path.join(process.cwd(), "public/sample-ledger.csv"), "utf8"));
  const transactions = toTransactions(sheet, guessMapping(sheet.headers)).transactions.map((t) => ({
    ...t, counterparty: COUNTERPARTIES.find(([re]) => re.test(t.description))?.[1] ?? null,
  }));
  return { transactions, tags: Object.fromEntries(runRuleLayers(transactions, keywords)) };
}
