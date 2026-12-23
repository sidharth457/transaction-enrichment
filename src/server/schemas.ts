import { z } from "zod";
import { AGENT_MODELS } from "./anthropic";

export const MAX_TRANSACTIONS = 15_000;
const text = (max: number) => z.string().max(max);

export const transaction = z.object({
  id: text(80).min(1),
  date: text(10).nullable(),
  description: text(1_000),
  amount: z.number().nonnegative().finite(),
  direction: z.enum(["CREDIT", "DEBIT"]),
  counterparty: text(200).nullable().default(null),
  channel: text(60).nullable().default(null),
});

export const tagRequest = z.object({
  transactions: z.array(transaction).min(1).max(MAX_TRANSACTIONS)
    .refine((rows) => new Set(rows.map((r) => r.id)).size === rows.length, "ids must be unique"),
});

export const counterpartyRequest = z.object({
  items: z.array(z.object({ id: text(80).min(1), description: text(1_000) })).min(1).max(50),
});

const count = z.number().int().nonnegative();
const days = z.number().nonnegative().nullable();

export const verifyRequest = z.object({
  model: z.enum(AGENT_MODELS).default("claude-sonnet-5-5"),
  group: z.object({
    display: text(200),
    currentTag: text(60),
    count: count.min(1),
    sample: z.array(z.object({
      description: text(1_000), counterparty: text(200).nullable(), channel: text(60).nullable(),
      amount: z.number().nonnegative(), date: text(10).nullable(),
    })).min(1).max(8),
    evidence: z.object({
      inflowCount: count, inflowTotal: z.number(), inflowMedianGapDays: days, inflowAmountCv: z.number(),
      outflowCount: count, outflowTotal: z.number(), outflowMedianGapDays: days,
      outflowsTaggedMca: count, inflowsWithMatchingOutflow: count, revenueKeyword: z.boolean(),
    }),
  }),
});
