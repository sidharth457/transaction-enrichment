"use client";

import { useRef, useState } from "react";
import type { Converted, Mapping, Sheet } from "@/lib/csv";
import { count } from "@/lib/view";

export const MAX_ROWS = 15_000;
export const MODELS = [
  ["claude-sonnet-5-5", "Sonnet 5.5, recommended"],
  ["claude-sonnet-5-6", "Sonnet 5.6"],
  ["claude-opus-5-6", "Opus 5.6, costs twice as much"],
] as const;

const COLUMNS: { key: Exclude<keyof Mapping, "flip">; label: string }[] = [
  { key: "date", label: "Date" },
  { key: "description", label: "Description" },
  { key: "amount", label: "Amount" },
  { key: "debit", label: "Money out" },
  { key: "credit", label: "Money in" },
  { key: "type", label: "Debit or credit" },
  { key: "counterparty", label: "Counterparty" },
];

export interface Settings { apiKey: string; model: string; agents: boolean }

/** Three things to do: choose a file, paste a key, press the button. The rest is tucked away. */
export default function Setup({ sheet, mapping, converted, settings, error, onFile, onMapping, onSettings, onClear, onStart, onSample }: {
  sheet: (Sheet & { name: string }) | null;
  mapping: Mapping | null;
  converted: Converted | null;
  settings: Settings;
  error: string | null;
  onFile: (file: File) => void;
  onMapping: (m: Mapping) => void;
  onSettings: (s: Settings) => void;
  onClear: () => void;
  onStart: () => void;
  onSample: () => void;
}) {
  const [over, setOver] = useState(false);
  const [missing, setMissing] = useState<"file" | "key" | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const key = useRef<HTMLInputElement>(null);
  const rows = converted?.transactions.length ?? 0;
  const problem = !sheet ? null
    : !converted ? "Choose the description and amount columns."
      : !rows ? "No row has both a description and an amount. Check the columns."
        : rows > MAX_ROWS ? `That is ${count(rows, "row")}. The limit is ${MAX_ROWS.toLocaleString("en-US")}, so split the file.` : null;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!sheet) {
      setMissing("file");
      return file.current?.focus();
    }
    if (!settings.apiKey.trim()) {
      setMissing("key");
      return key.current?.focus();
    }
    setMissing(null);
    if (!problem) onStart();
  }

  return (
    <form className="setup" onSubmit={submit} noValidate>
      {sheet && mapping ? (
        <div className="loaded">
          <div className="loaded-head">
            <div>
              <strong className="cut">{sheet.name}</strong>
              <span className="muted">{count(rows, "transaction")}</span>
            </div>
            <button type="button" className="text" onClick={onClear}>Change file</button>
          </div>
          {problem && <p className="bad" role="alert">{problem}</p>}
          {!problem && converted!.skipped > 0 && <p className="muted">{count(converted!.skipped, "row")} without an amount or description will be left out.</p>}
          {!problem && converted!.undated > 0 && <p className="muted">{count(converted!.undated, "date")} could not be read. Those rows cannot count toward patterns.</p>}
          <details key={sheet.name} open={problem ? true : undefined}>
            <summary>Columns: {COLUMNS.map((c) => mapping[c.key]).filter(Boolean).join(", ") || "none found"}</summary>
            <div className="columns">
              {COLUMNS.map(({ key: k, label }) => (
                <label key={k}>
                  {label}
                  <select name={k} value={mapping[k]} onChange={(e) => onMapping({ ...mapping, [k]: e.target.value })}>
                    <option value="">Not in file</option>
                    {sheet.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                  </select>
                </label>
              ))}
              {mapping.amount && (
                <label className="check">
                  <input type="checkbox" checked={mapping.flip} onChange={(e) => onMapping({ ...mapping, flip: e.target.checked })} />
                  Positive amounts are money out
                </label>
              )}
            </div>
          </details>
        </div>
      ) : (
        <div>
          <label className="drop" data-over={over || undefined}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
            }}>
            <input ref={file} type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            <strong>{over ? "Drop it here" : "Choose a bank ledger"}</strong>
            <span className="muted">or drag a CSV file here</span>
          </label>
          <p className="hint">
            {missing === "file" && <span className="bad" role="alert">Add a CSV file first. </span>}
            No file handy? <button type="button" className="text" onClick={onSample}>Use the sample ledger</button>
          </p>
        </div>
      )}

      <div>
        <label>
          Anthropic API key
          <input ref={key} name="anthropic-key" type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-…"
            aria-invalid={missing === "key" || undefined} aria-describedby="key-hint"
            value={settings.apiKey} onChange={(e) => { setMissing(null); onSettings({ ...settings, apiKey: e.target.value }); }} />
        </label>
        <p className="hint" id="key-hint">
          {missing === "key" && <span className="bad" role="alert">Paste your key to run this. </span>}
          Used for this run and never stored. Transaction details go to Anthropic, which bills your account.
        </p>
      </div>

      <details>
        <summary>Options: agents {settings.agents ? "on" : "off"}</summary>
        <div className="columns one">
          <label className="check">
            <input type="checkbox" checked={settings.agents} onChange={(e) => onSettings({ ...settings, agents: e.target.checked })} />
            Have AI agents check uncertain income
          </label>
          {settings.agents && (
            <label>
              Agent model
              <select name="model" value={settings.model} onChange={(e) => onSettings({ ...settings, model: e.target.value })}>
                {MODELS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          )}
        </div>
      </details>

      <button className="primary">{rows && !problem ? `Enrich ${count(rows, "transaction")}` : "Enrich transactions"}</button>
      {error && <p className="bad" role="alert">{error}</p>}
    </form>
  );
}
