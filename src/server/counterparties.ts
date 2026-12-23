import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { isGenericName } from "@/engine/counterparty";
import { EXTRACTION_MODEL, addUsage, finalText, type Usage } from "./anthropic";
import { COUNTERPARTY_PROMPT } from "./counterparty-prompt";

export interface Extracted {
  id: string;
  counterparty: string | null;
  channel: string | null;
}

type Item = { id: string; description: string };

/** Names the counterparty in each description. Rows the model skips are asked for once more. */
export async function extractCounterparties(client: Anthropic, items: Item[], usage: Usage): Promise<Extracted[]> {
  const found = new Map((await ask(client, items, usage)).map((r) => [r.id, r]));
  const missing = items.filter((i) => !found.has(i.id));
  if (missing.length) for (const r of await ask(client, missing, usage)) found.set(r.id, r);
  return items.map((i) => found.get(i.id) ?? { id: i.id, counterparty: null, channel: null });
}

async function ask(client: Anthropic, items: Item[], usage: Usage): Promise<Extracted[]> {
  const reply = await client.messages.create(
    {
      model: EXTRACTION_MODEL,
      max_tokens: 16_000,
      output_config: { effort: "low" },
      system: [{ type: "text", text: COUNTERPARTY_PROMPT, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: JSON.stringify(items) }],
    },
    { timeout: 120_000 },
  );
  addUsage(usage, reply.usage);
  return parseExtraction(finalText(reply.content), new Set(items.map((i) => i.id)));
}

/** Keeps only ids we asked about, and drops names that are really payment channels. */
export function parseExtraction(text: string, asked: Set<string>): Extracted[] {
  let rows: unknown;
  try {
    rows = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row: Record<string, unknown> | null): Extracted[] => {
    const id = String(row?.id ?? "");
    if (!asked.has(id)) return [];
    const name = clean(row?.company_name);
    const channel = clean(row?.payment_channel);
    return [{
      id,
      counterparty: name && !isGenericName(name) ? name.slice(0, 200) : null,
      channel: channel === "No Payment Channel" ? null : (channel?.slice(0, 60) ?? null),
    }];
  });
}

function clean(value: unknown): string | null {
  const s = typeof value === "string" ? value.trim() : "";
  return s && !["null", "n/a"].includes(s.toLowerCase()) ? s : null;
}
