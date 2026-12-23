"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { plot, showDate, signed, type Row } from "@/lib/view";

const GUTTER = 34;
const AXIS = 26;
/** Narrowest column, in pixels. Longer ledgers group several days into one. */
const COLUMN = 13;
const FADE = 260;
const DAY = 86_400_000;
type Rgb = [number, number, number];
type Paint = "raw" | "0" | "1" | "2" | "3" | "4";

interface Tween { from: Paint; to: Paint; at: number }

/** The ledger as a picture: one mark per transaction, coloured by the layer that settled it. */
export default function Field({ rows, dimmed, reviewing, onSelect, label, categoryOf }: {
  rows: Row[];
  /** Marks for which this returns true fade back. */
  dimmed?: (row: Row) => boolean;
  reviewing?: Set<string>;
  onSelect?: (id: string) => void;
  label: string;
  categoryOf: (code: string) => string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const tweens = useRef(new Map<string, Tween>());
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [theme, setTheme] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  const transactions = useMemo(() => rows.map((r) => r.t), [rows]);
  const p = useMemo(
    () => (size.w ? plot(transactions, Math.floor((size.w - GUTTER) / COLUMN)) : null),
    [transactions, size.w],
  );
  const geo = useMemo(() => {
    if (!p) return null;
    const cw = (size.w - GUTTER) / p.bins;
    const ch = Math.min(30, (size.h - AXIS - 8) / Math.max(1, p.maxUp + p.maxDown));
    const used = ch * (p.maxUp + p.maxDown);
    return { cw, ch, base: (size.h - AXIS - used) / 2 + ch * p.maxUp };
  }, [p, size]);

  useEffect(() => {
    const el = canvas.current!;
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    const scheme = matchMedia("(prefers-color-scheme: dark)");
    const repaint = () => setTheme((n) => n + 1);
    scheme.addEventListener("change", repaint);
    return () => {
      observer.disconnect();
      scheme.removeEventListener("change", repaint);
    };
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d");
    if (!ctx || !p || !geo) return;
    const ratio = window.devicePixelRatio || 1;
    el.width = size.w * ratio;
    el.height = size.h * ratio;

    const style = getComputedStyle(el);
    const color = (name: string) => toRgb(style.getPropertyValue(name).trim());
    const paints: Record<Paint, Rgb> = {
      raw: color("--mark"), 0: color("--l0"), 1: color("--l1"), 2: color("--l2"), 3: color("--l3"), 4: color("--l4"),
    };
    const ink = style.getPropertyValue("--ink"), muted = style.getPropertyValue("--muted"), line = style.getPropertyValue("--line");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // A mark whose colour changed starts a fade. Layers sweep in one after another, left to right.
    const now = performance.now();
    const changed = p.marks.filter((m) => paintOf(rows[m.index]!) !== (tweens.current.get(rows[m.index]!.t.id)?.to ?? "raw"));
    const sweep = changed.length > p.marks.length / 3;
    for (const m of changed) {
      const row = rows[m.index]!;
      const before = tweens.current.get(row.t.id)?.to ?? "raw";
      const order = row.layer ? row.layer - 1 : 3;
      const at = still ? -1e6 : now + (sweep ? order * 420 + (m.bin / p.bins) * 520 : 0);
      tweens.current.set(row.t.id, { from: before, to: paintOf(row), at });
    }
    // Include fades still running from an earlier update, so new results never freeze them.
    let last = now;
    for (const tween of tweens.current.values()) last = Math.max(last, tween.at + FADE);

    const { cw, ch, base } = geo;
    const gap = Math.min(3, cw * 0.25, ch * 0.25);
    const w = Math.max(1, Math.min(cw - gap, 40)), h = Math.max(0.6, ch - gap);
    let frame = 0;
    const draw = (time: number) => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);
      ctx.font = `13px ${style.fontFamily}`;
      ctx.fillStyle = muted;
      ctx.textBaseline = "alphabetic";
      if (p.maxUp) ctx.fillText("In", 0, base - 8);
      if (p.maxDown) ctx.fillText("Out", 0, base + 18);
      drawMonths(ctx, p, cw, size.w, size.h - 6);

      for (const m of p.marks) {
        const row = rows[m.index]!;
        const { x, y } = place(m, cw, ch, base, w);
        const tween = tweens.current.get(row.t.id);
        const k = tween ? Math.min(1, Math.max(0, (time - tween.at) / FADE)) : 1;
        const from = paints[tween?.from ?? "raw"], to = paints[tween?.to ?? "raw"];
        ctx.globalAlpha = dimmed?.(row) ? 0.14 : 1;
        ctx.fillStyle = `rgb(${from.map((c, i) => Math.round(c + (to[i]! - c) * k)).join(" ")})`;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, Math.min(4, w / 3, h / 3));
        ctx.fill();
        if (m.index === hover || reviewing?.has(row.t.id)) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = ink;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = line;
      ctx.fillRect(GUTTER, base - 0.5, size.w - GUTTER, 1);
      if (time < last) frame = requestAnimationFrame(draw);
    };
    draw(now);
    return () => cancelAnimationFrame(frame);
  }, [rows, p, geo, size, dimmed, reviewing, hover, theme]);

  function find(event: React.PointerEvent | React.MouseEvent): number | null {
    if (!p || !geo) return null;
    const box = canvas.current!.getBoundingClientRect();
    const bin = Math.floor((event.clientX - box.left - GUTTER) / geo.cw);
    const offset = geo.base - (event.clientY - box.top);
    const level = offset >= 0 ? Math.floor(offset / geo.ch) + 1 : Math.floor(offset / geo.ch);
    return p.marks.find((m) => m.bin === bin && m.level === level)?.index ?? null;
  }

  const over = hover === null ? null : rows[hover];
  const mark = hover === null ? null : p?.marks.find((m) => m.index === hover);
  return (
    <div className="field">
      <canvas ref={canvas} role="img" aria-label={label} style={{ cursor: over && onSelect ? "pointer" : undefined }}
        onPointerMove={(e) => setHover(find(e))} onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const hit = find(e);
          if (hit !== null) onSelect?.(rows[hit]!.t.id);
        }} />
      {over && mark && geo && (
        <div className="tip" style={{
          left: Math.min(Math.max(GUTTER + mark.bin * geo.cw, 120), size.w - 120),
          top: geo.base - Math.max(mark.level, 0) * geo.ch - 10,
        }}>
          <strong>{over.t.counterparty ?? over.t.description}</strong>
          <span>{signed(over.t)}, {showDate(over.t.date)}</span>
          {over.tag && <span>{categoryOf(over.tag.tag)}</span>}
        </div>
      )}
    </div>
  );
}

const paintOf = (row: Row): Paint => (row.layer !== null ? (String(row.layer) as Paint) : row.t.counterparty ? "0" : "raw");

function place(m: { bin: number; level: number }, cw: number, ch: number, base: number, w: number) {
  return { x: GUTTER + m.bin * cw + (cw - w) / 2, y: m.level > 0 ? base - m.level * ch : base - (m.level + 1) * ch + 2 };
}

function drawMonths(ctx: CanvasRenderingContext2D, p: { start: number; bins: number; daysPerBin: number }, cw: number, width: number, y: number) {
  const end = p.start + p.bins * p.daysPerBin;
  const first = new Date(p.start * DAY);
  let lastX = -Infinity;
  for (let i = 0; ; i++) {
    const month = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1));
    const day = Math.max(p.start, month.getTime() / DAY);
    if (day >= end) return;
    const x = GUTTER + ((day - p.start) / p.daysPerBin) * cw;
    const text = month.toLocaleDateString("en-US", {
      month: "short", timeZone: "UTC", ...((i === 0 || month.getUTCMonth() === 0) && { year: "numeric" }),
    });
    if (x - lastX < 74 || x + ctx.measureText(text).width > width) continue;
    ctx.fillText(text, x, y);
    lastX = x;
  }
}

function toRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
