import { parseAgentName, type AgentName, type Packet, type Ruling } from "./agents";

const clamp = (n: number) => Math.max(0, Math.min(1, n));

function confidenceOf(value: unknown): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) ? clamp(n) : 0.5;
}

/** Never throws: a reply that cannot be used becomes an uncertain packet. */
export function parsePacket(text: string, agent: AgentName): Packet {
  const raw = extractObject(text);
  if (!raw) {
    return {
      agent, verdict: "uncertain", suggested: agent, confidence: 0, evidence: [], source: null,
      reasoning: "The specialist's reply could not be read.",
    };
  }
  const said = String(raw.verdict ?? "").trim().toLowerCase();
  const target = parseAgentName(raw.suggested_category);
  // A rejection only counts when it names a different category to move to.
  const rejects = said === "reject" && target !== null && target !== agent;
  const source = typeof raw.source === "string" && raw.source.trim() && raw.source.trim().toLowerCase() !== "null"
    ? raw.source.trim() : null;
  return {
    agent,
    verdict: said === "confirm" ? "confirm" : rejects ? "reject" : "uncertain",
    suggested: rejects ? target : agent,
    confidence: confidenceOf(raw.confidence),
    evidence: Array.isArray(raw.evidence) ? raw.evidence.filter((x) => x != null).map(String).slice(0, 5) : [],
    source,
    reasoning: String(raw.reasoning ?? ""),
  };
}

export function parseRuling(text: string): Ruling | null {
  const raw = extractObject(text);
  const final = parseAgentName(raw?.final_category);
  return raw && final
    ? { final, confidence: confidenceOf(raw.confidence), reasoning: String(raw.reasoning ?? "") }
    : null;
}

/** Pulls the JSON object out of a reply, closing anything the model left open. */
export function extractObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/<\/?cite\b[^>]*>/g, "");
  const start = cleaned.indexOf("{");
  if (start < 0) return null;
  const end = cleaned.lastIndexOf("}");
  return (end > start ? read(cleaned.slice(start, end + 1)) : null) ?? read(repair(cleaned.slice(start)));
}

function read(json: string | null): Record<string, unknown> | null {
  if (!json) return null;
  for (const candidate of [json, json.replace(/[\u0000-\u001f]+/g, " ").replace(/,\s*([}\]])/g, "$1")]) {
    try {
      const value: unknown = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // Try the next, more lenient form.
    }
  }
  return null;
}

function repair(json: string): string | null {
  const open: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{" || c === "[") open.push(c);
    else if (c === "}" || c === "]") {
      open.pop();
      if (!open.length) return json.slice(0, i + 1);
    }
  }
  if (!open.length) return null;
  let out = json.trimEnd();
  if (inString) {
    if (escaped) out = out.slice(0, -1);
    out = out.replace(/[}\]\s]+$/, "") + '"';
  } else {
    out = out.replace(/,$/, "");
  }
  return out + open.reverse().map((c) => (c === "{" ? "}" : "]")).join("");
}
