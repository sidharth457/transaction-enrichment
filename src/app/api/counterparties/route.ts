import { clientFor, type Usage } from "@/server/anthropic";
import { extractCounterparties } from "@/server/counterparties";
import { route } from "@/server/route";
import { counterpartyRequest } from "@/server/schemas";

export const maxDuration = 300;

/** Names the counterparty and channel for up to 50 descriptions. */
export const POST = route(counterpartyRequest, async ({ items }, request) => {
  const usage: Usage = { inputTokens: 0, outputTokens: 0, searches: 0 };
  return { results: await extractCounterparties(clientFor(request), items, usage), usage };
});
