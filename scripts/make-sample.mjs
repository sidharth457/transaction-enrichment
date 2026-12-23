// Writes public/sample-ledger.csv: a made-up cafe's three months of banking.
import { writeFileSync } from "node:fs";

let seed = 42;
const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const between = (a, b) => Math.round((a + random() * (b - a)) * 100) / 100;
const start = Date.UTC(2026, 6, 1);
const day = (n) => new Date(start + n * 864e5);
const weekend = (n) => [0, 6].includes(day(n).getUTCDay());
const rows = [];
const add = (n, description, amount) => rows.push({ n, description, amount });

add(3, "WIRE TYPE:WIRE IN ORIG:COPPERLINE CAPITAL PARTNERS REF 0041", 45000);
for (let n = 6; n < 90; n++) if (!weekend(n)) add(n, "ACH DEBIT COPPERLINE CAPITAL PARTNERS DAILY REMIT", -486.25);
add(20, "FEDWIRE CREDIT B/O: BRIGHT QUAY ADVANCE LLC", 18000);
for (let n = 27; n < 90; n += 7) add(n, "ACH DEBIT BRIGHT QUAY ADVANCE LLC WKLY", -1150);
for (let n = 1; n < 90; n++) if (!weekend(n)) add(n, `TOAST DEP ${2000 + n} DES:DEPOSIT`, between(620, 2100));
for (let n = 4; n < 90; n += 9) add(n, "ACH CREDIT LARKSPUR CO-WORKING CATERING INV", between(700, 2600));
for (let n = 8; n < 90; n += 14) add(n, "ACH CREDIT FENWICK EVENTS LLC", between(1500, 5200));
for (let n = 0; n < 90; n += 14) add(n + 1, "GUSTO PAYROLL 8842", -between(6200, 7400));
for (let n = 2; n < 90; n += 7) add(n, "GORDON FOOD SERVICE AR PAYMENT", -between(900, 1700));
for (let n = 0; n < 90; n += 30) {
  add(n + 1, "ACH DEBIT ELM STREET PROPERTIES OFFICE LEASE", -4200);
  add(n + 11, "COMCAST BUSINESS AUTOPAY", -189.99);
  add(n + 15, "THE HARTFORD INS PREM", -412.5);
  add(n + 28, "MONTHLY SERVICE CHARGE", -25);
  add(n + 29, "INTEREST PAYMENT", between(0.4, 2.2));
}
add(33, "ACH CREDIT ROSA DELGADO", 10000);
add(35, "ACH DEBIT ROSA DELGADO", -10000);
add(47, "ACH CREDIT NORTHBANK INSURANCE CLAIM 55102", 13480.22);
add(52, "ZELLE PAYMENT TO MARCO PLUMBING", -640);
add(61, "CHECK 1047", -875);
add(70, "WIRE TYPE:WIRE IN ORIG:SABLE HOLDINGS GROUP", 25000);

rows.sort((a, b) => a.n - b.n);
const csv = ["Date,Description,Amount", ...rows.map((r) =>
  `${day(r.n).toISOString().slice(0, 10)},"${r.description}",${r.amount.toFixed(2)}`)];
writeFileSync("public/sample-ledger.csv", csv.join("\n") + "\n");
console.log(`${rows.length} rows`);
