import { describe, expect, it } from "vitest";
import { guessMapping, parseAmount, parseDate, readCsv, toCsv, toTransactions } from "@/lib/csv";

const convert = (csv: string, change = {}) => {
  const sheet = readCsv(csv);
  return toTransactions(sheet, { ...guessMapping(sheet.headers), ...change });
};

describe("reading files", () => {
  it.each([["$1,234.50", 1234.5], ["(12.00)", -12], ["-$5", -5], ["12.00-", -12], ["9.10 DR", -9.1], ["", null], ["n/a", null]])(
    "amount %s", (raw, value) => expect(parseAmount(raw)).toBe(value));
  it.each([["2026-07-01", "2026-07-01"], ["7/4/26", "2026-07-04"], ["07/04/2026", "2026-07-04"], ["Jul 4, 2026", "2026-07-04"],
    ["4 Jul 2026", "2026-07-04"], ["2026-07-04T10:00:00Z", "2026-07-04"], ["02/30/2026", null], ["", null], ["pending", null]])(
    "date %s", (raw, value) => expect(parseDate(raw)).toBe(value));

  it("reads one signed amount column", () => {
    const { transactions } = convert("Date,Description,Amount,Balance\n7/1/2026,Coffee,-4.50,10\n7/2/2026,Sale,20,30\n");
    expect(transactions.map((t) => [t.direction, t.amount])).toEqual([["DEBIT", 4.5], ["CREDIT", 20]]);
  });
  it("reads separate debit and credit columns", () => {
    const { transactions } = convert("Posting Date,Description,Debit,Credit\n7/1/2026,Coffee,4.50,\n7/2/2026,Sale,,20\n");
    expect(transactions.map((t) => [t.direction, t.amount])).toEqual([["DEBIT", 4.5], ["CREDIT", 20]]);
  });
  it("uses a type column over the sign, and can flip signs", () => {
    expect(convert("Date,Description,Amount,Type\n7/1/2026,Coffee,4.50,DEBIT\n").transactions[0]!.direction).toBe("DEBIT");
    expect(convert("Date,Description,Amount\n7/1/2026,Coffee,4.50\n", { flip: true }).transactions[0]!.direction).toBe("DEBIT");
  });
  it("counts rows it cannot use", () => {
    expect(convert("Date,Description,Amount\n7/1/2026,Balance forward,\nsoon,Sale,5\n")).toMatchObject({ skipped: 1, undated: 1 });
  });
  it("defuses spreadsheet formulas on export", () => {
    expect(toCsv(["a"], [["=HYPERLINK(1)"], ['say "hi"'], [-5]])).toBe('"a"\r\n"\'=HYPERLINK(1)"\r\n"say ""hi"""\r\n"-5"');
  });
});
