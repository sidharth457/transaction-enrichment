import { verifyGroup } from "@/engine/layer4/verify";
import { askAgent, clientFor, type Usage } from "@/server/anthropic";
import { route } from "@/server/route";
import { verifyRequest } from "@/server/schemas";

export const maxDuration = 300;

/** Layer 4 for one counterparty group: up to three agent calls in sequence. */
export const POST = route(verifyRequest, async ({ group, model }, request) => {
  const client = clientFor(request);
  const usage: Usage = { inputTokens: 0, outputTokens: 0, searches: 0 };
  const verdict = await verifyGroup(group, (call) => askAgent(client, model, call, usage));
  return { verdict, usage };
});
