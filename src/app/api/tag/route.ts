import { buildGroups } from "@/engine/layer4/evidence";
import { runRuleLayers } from "@/engine/pipeline";
import { clientFor, requireValidKey } from "@/server/anthropic";
import { route } from "@/server/route";
import { keywords } from "@/server/rules";
import { tagRequest } from "@/server/schemas";

export const maxDuration = 60;

/** Layers 1 to 3 over the whole ledger, plus the groups layer 4 should verify. */
export const POST = route(tagRequest, async ({ transactions }, request) => {
  await requireValidKey(clientFor(request));
  const tags = runRuleLayers(transactions, keywords);
  return { tags: Object.fromEntries(tags), groups: buildGroups(transactions, tags) };
});
