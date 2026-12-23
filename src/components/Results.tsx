"use client";

import { useCallback, useDeferredValue, useMemo, useState } from "react";
import type { Review, Run } from "@/lib/run";
import { LAYERS, NO_FILTER, count, matches, showDate, signed, usd, usdWhole, type Filter, type Row } from "@/lib/view";
import Detail from "./Detail";
import Field from "./Field";
import Verdict from "./Verdict";

const PAGE = 50;

export default function Results({ run, rows, running, categoryOf }: {
  run: Run; rows: Row[]; running: boolean; categoryOf: (code: string) => string;
}) {
  const [filter, setFilter] = useState<Filter>(NO_FILTER);
  const [tab, setTab] = useState<"transactions" | "agents">("transactions");
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const applied = useDeferredValue(filter);
  const filtering = applied !== NO_FILTER && (applied.layer !== null || !!applied.category || !!applied.query);

  const change = (next: Partial<Filter>) => {
    setFilter({ ...filter, ...next });
    setLimit(PAGE);
    setTab("transactions");
  };
  const dimmed = useCallback((row: Row) => filtering && !matches(row, applied), [filtering, applied]);
  const shown = useMemo(() => (filtering ? rows.filter((r) => matches(r, applied)) : rows), [rows, applied, filtering]);
  const reviewing = useMemo(
    () => new Set(run.reviews.filter((r) => r.state === "checking").flatMap((r) => r.group.transactionIds)),
    [run.reviews],
  );
  const reviews = run.reviews.filter((r) => r.state !== "skipped");
  const settled = rows.some((r) => r.layer !== null);
  const selected = open ? rows.find((r) => r.t.id === open) : undefined;

  return (
    <>
      <Field rows={rows} dimmed={dimmed} reviewing={reviewing} onSelect={settled ? setOpen : undefined} categoryOf={categoryOf}
        label={`${count(rows.length, "transaction")} by date, colored by the layer that settled each one. The same data is in the table below.`} />

      <div className="legend" role="group" aria-label="Filter by layer">
        {LAYERS.map(({ layer, name, note }) => (
          <button type="button" key={layer} disabled={!settled} aria-pressed={filter.layer === layer}
            onClick={() => change({ layer: filter.layer === layer ? null : layer })}>
            <span className="swatch" data-layer={layer} />
            <span className="legend-name">{name}</span>
            <span className="figure">{settled ? rows.filter((r) => r.layer === layer).length.toLocaleString("en-US") : ""}</span>
            <span className="note">{note}</span>
          </button>
        ))}
      </div>
      {run.warnings.map((w) => <p className="bad" key={w}>{w}</p>)}

      {settled && (
        <div className="work">
          <Categories rows={rows} current={filter.category} categoryOf={categoryOf} onPick={(category) => change({ category })} />
          <section className="ledger">
            <div className="bar">
              <div className="tabs" role="group" aria-label="View">
                <button type="button" aria-pressed={tab === "transactions"} onClick={() => setTab("transactions")}>Transactions</button>
                {reviews.length > 0 && (
                  <button type="button" aria-pressed={tab === "agents"} onClick={() => setTab("agents")}>
                    Agent review <span className="badge">{reviews.length}</span>
                  </button>
                )}
              </div>
              {tab === "transactions" && (
                <input type="search" name="q" autoComplete="off" aria-label="Search transactions" placeholder="Search description or payer…"
                  value={filter.query} onChange={(e) => change({ query: e.target.value })} />
              )}
            </div>

            {tab === "agents" ? <Reviews reviews={reviews} run={run} categoryOf={categoryOf} /> : (
              <>
                {filtering && (
                  <p className="showing" aria-live="polite">
                    {count(shown.length, "transaction")}, {usd(shown.reduce((a, r) => a + r.t.amount, 0))}
                    {applied.category && ` in ${categoryOf(applied.category).toLowerCase()}`}
                    {applied.layer !== null && `, ${LAYERS.find((l) => l.layer === applied.layer)!.name.toLowerCase()}`}
                    <button type="button" className="text" onClick={() => { setFilter(NO_FILTER); setLimit(PAGE); }}>Clear filters</button>
                  </p>
                )}
                <Table rows={shown.slice(0, limit)} categoryOf={categoryOf} onOpen={setOpen} />
                {!shown.length && <p className="empty">Nothing matches. Try a shorter search or clear the filters.</p>}
                {shown.length > limit && (
                  <button type="button" className="quiet more" onClick={() => setLimit(limit + 200)}>
                    Show more, {(shown.length - limit).toLocaleString("en-US")} left
                  </button>
                )}
              </>
            )}
          </section>
        </div>
      )}
      {selected && (
        <Detail key={selected.t.id} row={selected} run={run} categoryOf={categoryOf} onClose={() => setOpen(null)}
          onPayer={(query) => { setFilter({ ...NO_FILTER, query }); setLimit(PAGE); setTab("transactions"); }} />
      )}
      {running && <span className="sr" aria-live="polite">{run.stage === "agents" ? "Agents are working" : "Working"}</span>}
    </>
  );
}

function Table({ rows, categoryOf, onOpen }: { rows: Row[]; categoryOf: (code: string) => string; onOpen: (id: string) => void }) {
  if (!rows.length) return null;
  return (
    <table>
      <thead><tr><th>Transaction</th><th>Category</th><th className="num">Amount</th></tr></thead>
      <tbody>
        {rows.map(({ t, tag, layer }) => (
          <tr key={t.id} onClick={() => onOpen(t.id)}>
            <td>
              <button type="button" className="row" onClick={(e) => { e.stopPropagation(); onOpen(t.id); }}>
                {t.counterparty ?? t.description}
              </button>
              <span className="sub">{showDate(t.date)}{t.counterparty && <span className="desc" translate="no">{t.description}</span>}</span>
            </td>
            <td><span className="cat"><span className="swatch" data-layer={layer ?? 0} />{tag && categoryOf(tag.tag)}</span></td>
            <td className="num">{signed(t)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Categories({ rows, current, categoryOf, onPick }: {
  rows: Row[]; current: string; categoryOf: (code: string) => string; onPick: (code: string) => void;
}) {
  const sides = useMemo(() => (["CREDIT", "DEBIT"] as const).map((direction) => {
    const sums = new Map<string, number>();
    for (const { t, tag } of rows) {
      if (tag && t.direction === direction) sums.set(tag.tag, (sums.get(tag.tag) ?? 0) + t.amount);
    }
    const list = [...sums].sort((a, b) => b[1] - a[1]);
    return { direction, list, total: list.reduce((a, [, n]) => a + n, 0) };
  }), [rows]);
  const max = Math.max(1, ...sides.flatMap((s) => s.list.map(([, n]) => n)));

  return (
    <aside className="categories" aria-label="Categories">
      <select className="picker" aria-label="Category" value={current} onChange={(e) => onPick(e.target.value)}>
        <option value="">All categories</option>
        {sides.map((s) => (
          <optgroup key={s.direction} label={s.direction === "CREDIT" ? "Money in" : "Money out"}>
            {s.list.map(([code, n]) => <option key={code} value={code}>{categoryOf(code)}, {usdWhole(n)}</option>)}
          </optgroup>
        ))}
      </select>
      {sides.filter((s) => s.list.length).map(({ direction, list, total }) => (
        <div key={direction} className="side">
          <h2>{direction === "CREDIT" ? "Money in" : "Money out"} <span>{usdWhole(total)}</span></h2>
          {list.map(([code, n]) => (
            <button type="button" key={code} aria-pressed={current === code} onClick={() => onPick(current === code ? "" : code)}>
              <span>{categoryOf(code)}</span><span className="num">{usdWhole(n)}</span>
              <span className="track"><span style={{ width: `${Math.max(1, (n / max) * 100)}%` }} /></span>
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}

const STATE = { waiting: "Waiting", checking: "Checking…", failed: "Could not check", done: "", skipped: "" } as const;
const TIER = { VERIFIED: "Verified", MODERATE: "Likely", REVIEW: "Needs your review" } as const;

function Reviews({ reviews, run, categoryOf }: { reviews: Review[]; run: Run; categoryOf: (code: string) => string }) {
  const { inputTokens, outputTokens, searches } = run.usage.agents;
  const skipped = run.reviews.length - reviews.length;
  return (
    <div className="reviews">
      {reviews.map(({ group, verdict: v, state, error }) => (
        <details key={group.id} data-state={state}>
          <summary>
            <span className="payer"><strong>{group.display}</strong><span className="muted">{count(group.transactionIds.length, "payment")}, {usd(group.total)}</span></span>
            <span className="outcome">
              {v?.retag ? <><s>{categoryOf(group.currentTag)}</s><strong>{categoryOf(v.finalTag)}</strong></> : categoryOf(group.currentTag)}
            </span>
            <span className={v?.tier === "REVIEW" || state === "failed" ? "state bad" : "state"}>{v ? TIER[v.tier] : STATE[state]}</span>
          </summary>
          <div className="case">
            {error && <p className="bad">{error} The category from the rules stays.</p>}
            {v ? <Verdict verdict={v} categoryOf={categoryOf} /> : !error && <p className="muted">The verdict will appear here.</p>}
          </div>
        </details>
      ))}
      <p className="muted hint">
        {skipped > 0 && `${count(skipped, "smaller payer")} not checked, to save cost. `}
        {inputTokens > 0 && `Used ${(inputTokens + outputTokens).toLocaleString("en-US")} tokens and ${count(searches, "web search", "web searches")}.`}
      </p>
    </div>
  );
}
