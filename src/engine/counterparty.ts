import type { Transaction } from "./types";

const PLACEHOLDERS = new Set(["N/A", "NA", "N.A.", "N.A", "NONE", "NULL", "UNKNOWN"]);

const GENERIC_RAIL_TOKENS = new Set(
  ("DOMESTIC INTERNATIONAL WIRE WIRES TRANSFER TRANSFERS DEPOSIT DEPOSITS WITHDRAWAL INCOMING " +
    "OUTGOING EXTERNAL INTERNAL MERCHANT SCANNED CHECK CHECKS ACH EFT RTP CREDIT CREDITS DEBIT " +
    "ATM POS ONLINE MOBILE ELECTRONIC FUNDS FUND PAYMENT PAYMENTS ACTIVITY BANK BANKING BRANCH " +
    "TELLER COUNTER CASH REMOTE CAPTURE IMAGE LOCKBOX ITEM REF REFERENCE ID NBR NUM NO FEE FEES " +
    "REBATE INTEREST MEMO PENDING POSTED DEP").split(" "),
);

/** True when the row names a real counterparty rather than a blank or placeholder. */
export function hasCounterparty(t: Transaction): boolean {
  const name = t.counterparty?.trim().toUpperCase();
  return !!name && !PLACEHOLDERS.has(name) && /[\p{L}\p{N}]/u.test(name);
}

/** Uppercase, letters only, with every token containing a digit removed. */
export function cleanDescription(description: string): string {
  return description
    .replace(/\b[A-Za-z0-9]*[0-9][A-Za-z0-9]*\b/g, "")
    .toUpperCase()
    .replace(/[^A-Z ]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

/** The key transactions are grouped by: the counterparty, else the cleaned description. */
export function counterpartyKey(t: Transaction): string {
  return hasCounterparty(t) ? t.counterparty!.trim() : cleanDescription(t.description);
}

/** "DOMESTIC WIRE DEPOSIT" names a rail, not a sender, so rows sharing it are not one party. */
export function isAnonymousRail(key: string): boolean {
  return key
    .toUpperCase()
    .split(/\s+/)
    .every((token) => !token || GENERIC_RAIL_TOKENS.has(token));
}

const CHANNEL_LABELS = new Set(
  ("WIRE ZELLE ACH CHECK DEPOSIT ATM ONLINE_TRANSFER INTERNAL_TRANSFER CARD_ONLINE CARD_PRESENT " +
    "CARD BANK_FEE MOBILE_BANKING INTEREST BILL_PAY RTP VENMO PAYPAL STRIPE OTHER " +
    "NO_PAYMENT_CHANNEL").split(" "),
);
const GENERIC_DESCRIPTORS = new Set([
  "merchant deposit", "merchant card settlement", "wire transfer", "atm withdrawal",
  "credit interest", "no counterparty",
]);
const FEE_NAME =
  /^N\/?A$|\bOVERDRAFT\b|\bSERVICE\s+CHARGE\b|\bANALYSIS\s+SERVICE\b|\bRETURNED?\s+ITEM\b|\bSTOP\s+PAY(?:MENT)?\b|\bNSF\b|\bINSUFFICIENT\s+FUNDS\b|^FEE\b|\b(?:WIRE|ATM|FOREIGN(?:\s+TRANSACTION)?|MONTHLY|LATE|RETURNED|MAINTENANCE|OVERDRAFT|EXCESS\s+ACTIVITY|PAPER\s+STATEMENT)\s+FEE\b/i;

/** Labels such as "Bank Fee" or "Zelle" describe how money moved, never who it moved to. */
export function isGenericName(name: string): boolean {
  const n = name.trim();
  return (
    CHANNEL_LABELS.has(n.toUpperCase().replaceAll(" ", "_")) ||
    FEE_NAME.test(n) ||
    GENERIC_DESCRIPTORS.has(n.toLowerCase())
  );
}
