import { bestTag, type TagResult, type Transaction } from "@/engine/types";
import type { Group } from "@/engine/layer4/evidence";
import type { Verdict } from "@/engine/layer4/verify";

export interface Usage { inputTokens: number; outputTokens: number; searches: number }

export interface Review {
  group: Group;
  state: "waiting" | "checking" | "done" | "failed" | "skipped";
  verdict: Verdict | null;
  error: string | null;
}

export interface Run {
  stage: "counterparties" | "rules" | "agents" | "done";
  progress: { done: number; total: number };
  transactions: Transaction[];
  tags: Record<string, TagResult[]>;
  reviews: Review[];
  usage: { extraction: Usage; agents: Usage };
  warnings: string[];
}

export interface Options { apiKey: string; model: string; agents: boolean; signal: AbortSignal }

const BATCH = 50;
const PARALLEL = 4;
export const MAX_GROUPS = 200;
const noUsage = (): Usage => ({ inputTokens: 0, outputTokens: 0, searches: 0 });

export class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
  /** Key and billing problems affect every later call, so the run stops. */
  get fatal() {
    return this.status === 401 || this.status === 402;
  }
}

/** Runs all four layers, reporting the state after every step. */
export async function runLedger(input: Transaction[], opts: Options, report: (run: Run) => void): Promise<Run> {
  const run: Run = {
    stage: "counterparties", progress: { done: 0, total: 0 },
    transactions: input.map((t) => ({ ...t })), tags: {}, reviews: [],
    usage: { extraction: noUsage(), agents: noUsage() }, warnings: [],
  };
  const emit = () => report({ ...run, progress: { ...run.progress }, reviews: [...run.reviews] });

  await nameCounterparties(run, opts, emit);

  run.stage = "rules";
  run.progress = { done: 0, total: 1 };
  emit();
  const tagged = await post<{ tags: Run["tags"]; groups: Group[] }>("/api/tag", { transactions: run.transactions }, opts);
  run.tags = tagged.tags;

  let budget = MAX_GROUPS;
  run.reviews = tagged.groups.map((group) => ({
    group, verdict: null, error: null,
    state: opts.agents && group.material && budget-- > 0 ? "waiting" : "skipped",
  }));
  if (opts.agents) await verifyGroups(run, opts, emit);

  run.stage = "done";
  emit();
  return run;
}

async function nameCounterparties(run: Run, opts: Options, emit: () => void) {
  // Identical descriptions are asked about once.
  const byDescription = new Map<string, Transaction[]>();
  for (const t of run.transactions) {
    if (t.counterparty) continue;
    byDescription.set(t.description, [...(byDescription.get(t.description) ?? []), t]);
  }
  const entries = [...byDescription].map(([description, rows], i) => ({ id: String(i), description, rows }));
  const batches = chunk(entries, BATCH);
  run.progress = { done: 0, total: batches.length };
  emit();

  let failed = 0;
  await pool(batches, async (batch) => {
    try {
      const reply = await post<{ results: { id: string; counterparty: string | null; channel: string | null }[]; usage: Usage }>(
        "/api/counterparties", { items: batch.map(({ id, description }) => ({ id, description })) }, opts,
      );
      addUsage(run.usage.extraction, reply.usage);
      const rows = new Map(batch.map((b) => [b.id, b.rows]));
      for (const r of reply.results) {
        for (const t of rows.get(r.id) ?? []) Object.assign(t, { counterparty: r.counterparty, channel: r.channel });
      }
    } catch (error) {
      if (isFatal(error)) throw error;
      failed += batch.length;
    }
    run.progress.done++;
    emit();
  });
  if (failed) {
    run.warnings.push(`Counterparties could not be named for ${failed} descriptions, so layers 2 to 4 left those rows out.`);
  }
}

async function verifyGroups(run: Run, opts: Options, emit: () => void) {
  const waiting = run.reviews.filter((r) => r.state === "waiting");
  run.stage = "agents";
  run.progress = { done: 0, total: waiting.length };
  emit();
  await pool(waiting, async (review) => {
    review.state = "checking";
    emit();
    try {
      await verifyOne(run, review, opts);
    } catch (error) {
      if (isFatal(error)) throw error;
      review.state = "failed";
      review.error = error instanceof Error ? error.message : "The check failed.";
    }
    run.progress.done++;
    emit();
  });
}

async function verifyOne(run: Run, review: Review, opts: Options) {
  const { display, currentTag, sample, evidence, transactionIds } = review.group;
  const { verdict, usage } = await post<{ verdict: Verdict; usage: Usage }>(
    "/api/verify",
    { model: opts.model, group: { display, currentTag, sample, evidence, count: transactionIds.length } },
    opts,
  );
  addUsage(run.usage.agents, usage);
  review.verdict = verdict;
  review.state = "done";
  if (!verdict.retag) return;
  for (const id of transactionIds) {
    run.tags[id] = [...(run.tags[id] ?? []), {
      tag: verdict.finalTag, appliedBy: "AGENT_RETAG", confidence: verdict.score / 100, layer: 4, reason: verdict.reasoning,
    }];
  }
}

/** The tag a row ends up with. An agent's change always replaces what the rules said. */
export function finalTag(tags: TagResult[]): TagResult | null {
  return tags.findLast((t) => t.appliedBy === "AGENT_RETAG") ?? bestTag(tags);
}

const isFatal = (e: unknown) =>
  (e instanceof RequestError && e.fatal) || (e instanceof DOMException && e.name === "AbortError");

async function post<T>(url: string, body: unknown, { apiKey, signal }: Options): Promise<T> {
  const response = await fetch(url, {
    method: "POST", signal, body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", "x-anthropic-key": apiKey },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw new RequestError(response.status, data?.error ?? (response.status === 504
      ? "The request took too long." : `The server returned an error (${response.status}).`));
  }
  return data as T;
}

/** Runs jobs a few at a time and stops starting new ones after a fatal error. */
async function pool<T>(items: T[], job: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let stopped = false;
  const worker = async () => {
    while (!stopped && next < items.length) {
      try {
        await job(items[next++]!);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
}

function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

function addUsage(total: Usage, u: Usage) {
  total.inputTokens += u.inputTokens;
  total.outputTokens += u.outputTokens;
  total.searches += u.searches;
}
