import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { AgentCall } from "@/engine/layer4/verify";

export const EXTRACTION_MODEL = "claude-haiku-5-5";
export const AGENT_MODELS = ["claude-sonnet-5-5", "claude-sonnet-5-6", "claude-opus-5-6"] as const;
export type AgentModel = (typeof AGENT_MODELS)[number];

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  searches: number;
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Reads the caller's own key from the request. It is used for this request only, never stored or logged. */
export function clientFor(request: Request): Anthropic {
  const apiKey = request.headers.get("x-anthropic-key")?.trim();
  if (!apiKey) throw new ApiError(401, "Add your Anthropic API key to run this.");
  // Tests point this at a local stand-in; it is unset in production.
  return new Anthropic({ apiKey, authToken: null, baseURL: process.env.ANTHROPIC_TEST_URL ?? "https://api.anthropic.com" });
}

/** Lists models, which costs nothing, to prove the key is live before doing any work. */
export async function requireValidKey(client: Anthropic): Promise<void> {
  await client.models.list({ limit: 1 }, { timeout: 15_000 });
}

/** Text after the last tool block, so notes written between web searches are dropped. */
export function finalText(content: Anthropic.ContentBlock[]): string {
  let text = "";
  for (const block of content) text = block.type === "text" ? text + block.text : "";
  return text;
}

export async function askAgent(
  client: Anthropic, model: AgentModel, call: AgentCall, usage: Usage,
): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: call.user }];
  for (let turn = 0; ; turn++) {
    const reply = await client.messages.create(
      {
        model,
        max_tokens: 8_000,
        system: [{ type: "text", text: call.system, cache_control: { type: "ephemeral" } }],
        messages,
        ...(call.webSearch && {
          tools: [{ type: "web_search_20250305" as const, name: "web_search" as const, max_uses: 2 }],
        }),
      },
      { timeout: 90_000, maxRetries: 1 },
    );
    addUsage(usage, reply.usage);
    // A long search can pause the turn; sending the content back resumes it.
    if (reply.stop_reason !== "pause_turn" || turn >= 2) return finalText(reply.content);
    messages.push({ role: "assistant", content: reply.content });
  }
}

export function addUsage(total: Usage, u: Anthropic.Usage): void {
  total.inputTokens += u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  total.outputTokens += u.output_tokens;
  total.searches += u.server_tool_use?.web_search_requests ?? 0;
}
