import { TAG } from "../types";

export type AgentName = "sale_of_goods" | "loan_inflow" | "transfer" | "other_business_income";

export const AGENTS: Record<AgentName, { tag: string; label: string }> = {
  sale_of_goods: { tag: TAG.saleOfGoods, label: "Income - Sale of Goods" },
  loan_inflow: { tag: TAG.loanInflows, label: "Income - Loan Inflows" },
  transfer: { tag: TAG.transfers, label: "Income - Transfers" },
  other_business_income: { tag: TAG.incomeFallback, label: "Income - OBI" },
};

/** Any income tag without its own specialist goes to the catch-all one. */
export function agentForTag(tag: string): AgentName {
  const hit = (Object.keys(AGENTS) as AgentName[]).find((a) => AGENTS[a].tag === tag);
  return hit ?? "other_business_income";
}

export function parseAgentName(value: unknown): AgentName | null {
  const name = String(value ?? "").trim().toLowerCase();
  return Object.hasOwn(AGENTS, name) ? (name as AgentName) : null;
}

export interface Packet {
  agent: AgentName;
  verdict: "confirm" | "reject" | "uncertain";
  suggested: AgentName;
  confidence: number;
  evidence: string[];
  source: string | null;
  reasoning: string;
}

export interface Ruling {
  final: AgentName;
  confidence: number;
  reasoning: string;
}
