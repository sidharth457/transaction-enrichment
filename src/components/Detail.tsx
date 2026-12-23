"use client";

import { useEffect, useRef } from "react";
import type { Run } from "@/lib/run";
import { LAYERS, count, showDate, signed, type Row } from "@/lib/view";
import Verdict from "./Verdict";

/** Side panel for one transaction: what each layer said, in order. */
export default function Detail({ row, run, categoryOf, onClose, onPayer }: {
  row: Row; run: Run; categoryOf: (code: string) => string; onClose: () => void; onPayer: (name: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const { t, tag } = row;
  const review = run.reviews.find((r) => r.verdict && r.group.transactionIds.includes(t.id));
  const same = t.counterparty ? run.transactions.filter((x) => x.counterparty === t.counterparty).length : 0;

  return (
    <dialog ref={dialog} className="detail" aria-labelledby="detail-title" onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="detail-body">
        <div className="detail-head">
          <h2 id="detail-title">{t.counterparty ?? "Unnamed payer"}</h2>
          <button type="button" className="quiet" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <p className="amount">{signed(t)}</p>
        <p className="muted">{showDate(t.date)}{t.channel && `, ${t.channel}`}</p>
        <p className="raw" translate="no">{t.description}</p>
        {same > 1 && (
          <button type="button" className="text" onClick={() => { dialog.current?.close(); onPayer(t.counterparty!); }}>
            Show all {count(same, "transaction")} with {t.counterparty}
          </button>
        )}

        <h3>How it was decided</h3>
        <ol className="steps">
          {(run.tags[t.id] ?? []).map((step, i) => (
            <li key={i} data-final={step === tag || undefined}>
              <span className="swatch" data-layer={step.appliedBy === "KEYWORD_FALLBACK" ? 0 : step.layer} />
              <div>
                <strong>{categoryOf(step.tag)}</strong>{step === tag && <span className="chosen">Final</span>}
                <p>{step.reason}</p>
                <p className="muted">{LAYERS.find((l) => l.layer === step.layer)!.name}, {Math.round(step.confidence * 100)}% confidence</p>
              </div>
            </li>
          ))}
        </ol>
        {review?.verdict && (
          <>
            <h3>What the agents found</h3>
            <Verdict verdict={review.verdict} categoryOf={categoryOf} />
          </>
        )}
      </div>
    </dialog>
  );
}
