import { AGENTS, agentForTag, type AgentName, type Packet, type Ruling } from "./agents";
import type { Group } from "./evidence";
import { parsePacket, parseRuling } from "./parse";
import { adjudicatorSystem, adjudicatorUser, caseContent, crossExamNote, specialistSystem } from "./prompts";
import { RETAG_MIN_SCORE, corroboration, tierOf, verificationScore, type Status, type Tier } from "./score";

export interface AgentCall {
  system: string;
  user: string;
  webSearch: boolean;
}

/** Sends one prompt and returns the model's final text. */
export type Ask = (call: AgentCall) => Promise<string>;

export interface Verdict {
  status: Status;
  finalTag: string;
  confidence: number;
  score: number;
  tier: Tier;
  /** True when the tag changes. */
  retag: boolean;
  withheld: string | null;
  reasoning: string;
  primary: Packet;
  cross: Packet | null;
  ruling: Ruling | null;
}

export type GroupCase = Pick<Group, "display" | "currentTag" | "sample" | "evidence"> & { count: number };

/**
 * Layer 4 ladder. The current tag's specialist checks the group. If it rejects, the
 * specialist it points to examines the group independently. If they disagree, an
 * adjudicator rules.
 */
export async function verifyGroup(group: GroupCase, ask: Ask): Promise<Verdict> {
  const current = agentForTag(group.currentTag);
  const examine = async (agent: AgentName, user: string) =>
    parsePacket(await ask({ system: specialistSystem(agent), user, webSearch: true }), agent);

  const content = caseContent(group, current);
  const primary = await examine(current, content);
  const base = { primary, cross: null, ruling: null };
  if (primary.verdict !== "reject") {
    return finish(group, {
      ...base,
      status: primary.verdict === "confirm" ? "CONFIRMED" : "UNCERTAIN",
      finalTag: group.currentTag,
      confidence: primary.confidence,
      reasoning: primary.reasoning,
    }, primary.source !== null);
  }

  const target = primary.suggested;
  const cross = await examine(target, `${content}\n\n${crossExamNote(current, target)}`);
  if (cross.verdict === "confirm") {
    return finish(group, {
      ...base, cross,
      status: "REASSIGNED",
      finalTag: AGENTS[target].tag,
      confidence: (primary.confidence + cross.confidence) / 2,
      reasoning: cross.reasoning,
    }, cross.source !== null);
  }

  const ruling = parseRuling(
    await ask({
      system: adjudicatorSystem(current, target),
      user: adjudicatorUser(content, primary, cross),
      webSearch: false,
    }),
  );
  if (!ruling) {
    return finish(group, {
      ...base, cross,
      status: "UNCERTAIN",
      finalTag: group.currentTag,
      confidence: primary.confidence,
      reasoning: "The adjudicator's ruling could not be read.",
    }, false);
  }
  return finish(group, {
    primary, cross, ruling,
    status: "ADJUDICATED",
    // A ruling for the current specialist keeps the group's own, more specific tag.
    finalTag: ruling.final === current ? group.currentTag : AGENTS[ruling.final].tag,
    confidence: ruling.confidence,
    reasoning: ruling.reasoning,
  }, ruling.final === "other_business_income" && (primary.source ?? cross.source) !== null);
}

function finish(
  group: GroupCase,
  v: Omit<Verdict, "score" | "tier" | "retag" | "withheld">,
  sourceNamed: boolean,
): Verdict {
  const score = verificationScore(v.confidence, v.status, corroboration(v.finalTag, group.evidence, sourceNamed));
  const proposes = v.finalTag !== group.currentTag;
  const retag = proposes && score >= RETAG_MIN_SCORE;
  return {
    ...v, score, tier: tierOf(score), retag,
    withheld: proposes && !retag
      ? `Score ${score.toFixed(0)} is below the ${RETAG_MIN_SCORE} needed to change a tag` : null,
  };
}
