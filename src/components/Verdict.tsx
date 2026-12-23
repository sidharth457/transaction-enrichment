import { AGENTS, type Packet } from "@/engine/layer4/agents";
import type { Verdict as Result } from "@/engine/layer4/verify";

const SAID = { confirm: "agrees", reject: "disagrees", uncertain: "is unsure" } as const;

/** The agents' conversation about one payer. */
export default function Verdict({ verdict: v, categoryOf }: { verdict: Result; categoryOf: (code: string) => string }) {
  const opinion = (p: Packet, role: string) => (
    <li>
      <strong>{categoryOf(AGENTS[p.agent].tag)} {role} {SAID[p.verdict]}</strong>
      {p.evidence.length > 0 && <ul>{p.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>}
    </li>
  );
  return (
    <div className="verdict">
      <p>{v.reasoning}</p>
      {v.withheld && (
        <p className="bad">The agents suggested {categoryOf(v.finalTag).toLowerCase()}. {v.withheld}, so nothing changed.</p>
      )}
      <ul className="opinions">
        {opinion(v.primary, "specialist")}
        {v.cross && opinion(v.cross, "specialist, asked for a second opinion,")}
        {v.ruling && (
          <li>
            <strong>Adjudicator ruled {categoryOf(AGENTS[v.ruling.final].tag).toLowerCase()}</strong>
            <p>{v.ruling.reasoning}</p>
          </li>
        )}
      </ul>
      <p className="muted">Verification score {v.score.toFixed(0)} of 100</p>
    </div>
  );
}
