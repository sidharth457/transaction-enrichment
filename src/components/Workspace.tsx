"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { guessMapping, readCsv, toCsv, toTransactions, type Mapping, type Sheet } from "@/lib/csv";
import { runLedger, type Run } from "@/lib/run";
import { LAYERS, count, plainName, toRows, usdWhole, type Row } from "@/lib/view";
import Field from "./Field";
import Results from "./Results";
import Setup, { MODELS, type Settings } from "./Setup";

const noUsage = { inputTokens: 0, outputTokens: 0, searches: 0 };

export default function Workspace({ names }: { names: Record<string, string> }) {
  const [settings, setSettings] = useState<Settings>({ apiKey: "", model: MODELS[0][0], agents: true });
  const [sheet, setSheet] = useState<(Sheet & { name: string }) | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [example, setExample] = useState<Run | null>(null);
  const [exploring, setExploring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch("/example").then((r) => (r.ok ? r.json() : null)).then((data) => {
      if (data) setExample({ ...data, stage: "done", progress: { done: 0, total: 0 }, reviews: [], warnings: [], usage: { extraction: noUsage, agents: noUsage } });
    }).catch(() => {});
  }, []);

  // Leaving mid-run would lose work the visitor is paying for.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [busy]);

  const converted = useMemo(
    () => (sheet && mapping?.description && (mapping.amount || mapping.debit || mapping.credit) ? toTransactions(sheet, mapping) : null),
    [sheet, mapping],
  );
  const active = run ?? (exploring ? example : null);
  const rows = useMemo(() => (active ? toRows(active) : []), [active]);
  const exampleRows = useMemo(() => (example ? toRows(example) : []), [example]);
  const fileRows = useMemo<Row[]>(() => (converted?.transactions ?? []).map((t) => ({ t: { ...t, counterparty: null }, tag: null, layer: null })), [converted]);
  const categoryOf = (code: string) => plainName(code, names[code] ?? code);

  function open(name: string, text: string) {
    const next = readCsv(text);
    if (!next.rows.length) return setError("That file has no rows. Use a CSV with a header row.");
    setError(null);
    setSheet({ ...next, name });
    setMapping(guessMapping(next.headers));
  }

  async function openSample() {
    const response = await fetch("/sample-ledger.csv").catch(() => null);
    if (!response?.ok) return setError("The sample could not be loaded. Reload the page and try again.");
    open("sample-ledger.csv", await response.text());
  }

  async function start() {
    if (!converted || busy) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError(null);
    scrollTo(0, 0);
    try {
      await runLedger(converted.transactions, { ...settings, apiKey: settings.apiKey.trim(), signal: controller.signal }, setRun);
    } catch (e) {
      controller.abort();
      setRun(null);
      setError(e instanceof DOMException && e.name === "AbortError" ? "Stopped. Nothing was saved." : e instanceof Error ? e.message : "The run failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!active) return;
    const csv = toCsv(
      ["Date", "Description", "Amount", "Counterparty", "Channel", "Category", "Category code", "Decided by", "Confidence", "Reason"],
      rows.map(({ t, tag, layer }) => [
        t.date ?? "", t.description, t.direction === "CREDIT" ? t.amount : -t.amount, t.counterparty ?? "", t.channel ?? "",
        names[tag?.tag ?? ""] ?? "", tag?.tag ?? "", layer ? `Layer ${layer}, ${LAYERS.find((l) => l.layer === layer)!.name}` : "Default",
        tag ? Number(tag.confidence.toFixed(2)) : "", tag?.reason ?? "",
      ]),
    );
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "enriched-transactions.csv" }).click();
    URL.revokeObjectURL(url);
  }

  function leave() {
    setRun(null);
    setExploring(false);
    if (run) {
      setSheet(null);
      setMapping(null);
    }
    scrollTo(0, 0);
  }

  if (active) {
    return (
      <>
        <header>
          <span className="brand">Transaction Enrichment</span>
          <div className="buttons">
            {busy ? <button type="button" className="quiet" onClick={() => abort.current?.abort()}>Stop</button> : (
              <>
                <button type="button" className="quiet" onClick={leave}>{exploring ? "Use your own ledger" : "New ledger"}</button>
                <button type="button" className="primary" onClick={download}>Download CSV</button>
              </>
            )}
          </div>
        </header>
        <main>
          <Headline run={active} rows={rows} example={!run} file={run ? sheet?.name : undefined} />
          <Results run={active} rows={rows} running={busy} categoryOf={categoryOf} />
        </main>
      </>
    );
  }

  const preview = fileRows.length ? fileRows : exampleRows;
  return (
    <>
      <header><span className="brand">Transaction Enrichment</span></header>
      <main className="start">
        <section>
          <h1>Know what every transaction is, and why</h1>
          <p className="lede">Rules sort what they recognize. AI agents check the income they are unsure about. You get your ledger back with a category and a reason on every row.</p>
          <Setup sheet={sheet} mapping={mapping} converted={converted} settings={settings} error={error}
            onFile={async (f) => open(f.name, await f.text())} onMapping={setMapping} onSettings={setSettings}
            onClear={() => { setSheet(null); setMapping(null); setError(null); }} onStart={start} onSample={openSample} />
        </section>
        <section className="preview" aria-label={fileRows.length ? "Your ledger" : "Example"}>
          <Field key={fileRows.length ? "file" : "example"} rows={preview} categoryOf={categoryOf}
            label={`${count(preview.length, "transaction")} drawn by date: money in above the line, money out below.`} />
          {fileRows.length ? (
            <p className="caption">Your ledger. Each mark is one transaction, and takes on color once a layer settles it.</p>
          ) : (
            <>
              <ul className="key">
                {LAYERS.filter((l) => exampleRows.some((r) => r.layer === l.layer)).map(({ layer, name }) => (
                  <li key={layer}><span className="swatch" data-layer={layer} />{name}</li>
                ))}
              </ul>
              <p className="caption">
                Three months of a made-up café. Each mark is one transaction, colored by what settled it.{" "}
                <button type="button" className="text" disabled={!example} onClick={() => { setExploring(true); scrollTo(0, 0); }}>Explore this example</button>
              </p>
            </>
          )}
        </section>
      </main>
    </>
  );
}

function Headline({ run, rows, example, file }: { run: Run; rows: Row[]; example: boolean; file?: string }) {
  const recognized = rows.filter((r) => r.layer).length;
  const sum = (d: string) => rows.reduce((a, { t }) => (t.direction === d ? a + t.amount : a), 0);
  const { done, total } = run.progress;
  const title = {
    counterparties: "Finding out who is on each transaction…",
    rules: "Applying the rules…",
    agents: `Agents are checking ${count(total, "payer")}…`,
    done: `${recognized.toLocaleString("en-US")} of ${count(rows.length, "transaction")} recognized`,
  }[run.stage];
  const share = run.stage === "done" ? 1 : total ? done / total : 0;
  return (
    <div className="headline">
      <h1 aria-live="polite">{title}</h1>
      <p className="lede">
        {example ? "An example with made-up data, sorted by the three rule layers. Agent review needs your own key."
          : [file, `${usdWhole(sum("CREDIT"))} in`, `${usdWhole(sum("DEBIT"))} out`].filter(Boolean).join(", ")}
      </p>
      {run.stage !== "done" && (
        <div className="progress" role="progressbar" aria-label="Progress" aria-valuenow={Math.round(share * 100)} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ transform: `scaleX(${Math.max(0.02, share)})` }} />
        </div>
      )}
    </div>
  );
}
