"use client";
// app/racing/trackdiagram.tsx: the track drawn from SimStats' own outline (a 0-100 SVG path that starts at the
// start/finish line and runs in the driving direction), with its timing sectors and numbered turns marked.
// A point's place on the path = its share of the lap, the same "lap fraction" SimStats uses for sectors.

import { useEffect, useRef, useState } from "react";
import s from "./racing.module.css";
import type { TurnInfo } from "./lib/tracks";

type Pt = [number, number];

// Sector colors: not the timing colors (purple / green / yellow mean fastest / your best / slower elsewhere).
export const SECTOR_COLORS = ["#4cc9f0", "#ececE6", "#ff9f1c", "#b5e48c", "#f28482", "#a0c4ff"];

/** Points evenly spaced along the outline: pts[i] is i/n of the way round (client-side, from the rendered path). */
export function useOutline(map: string | undefined, n: number) {
  const ref = useRef<SVGPathElement>(null);
  const [pts, setPts] = useState<Pt[] | null>(null);
  useEffect(() => {
    const p = ref.current;
    if (!p || !map) return;
    const len = p.getTotalLength();
    setPts(Array.from({ length: n + 1 }, (_, i) => {
      const q = p.getPointAtLength((len * i) / n);
      return [q.x, q.y];
    }));
  }, [map, n]);
  return { ref, pts };
}

const wrap = (f: number) => ((f % 1) + 1) % 1;
const at = (pts: Pt[], f: number): Pt => pts[Math.round(wrap(f) * (pts.length - 1))];
const unit = ([x, y]: Pt): Pt => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};

function centroid(pts: Pt[]): Pt {
  const n = pts.length - 1;
  let x = 0, y = 0;
  for (let i = 0; i < n; i++) { x += pts[i][0]; y += pts[i][1]; }
  return [x / n, y / n];
}

/** Sideways from the track at f, pointing away from the middle of the circuit. */
function outward(pts: Pt[], f: number, mid: Pt): Pt {
  const a = at(pts, f - 0.006), b = at(pts, f + 0.006), p = at(pts, f);
  let nrm = unit([-(b[1] - a[1]), b[0] - a[0]]);
  if (nrm[0] * (p[0] - mid[0]) + nrm[1] * (p[1] - mid[1]) < 0) nrm = [-nrm[0], -nrm[1]];
  return nrm;
}

/** Away from the corner's own centre (the outside of the bend); falls back to `outward` on near-straights. */
function outsideOfBend(pts: Pt[], f: number, mid: Pt): Pt {
  const a = at(pts, f - 0.015), b = at(pts, f + 0.015), p = at(pts, f);
  const v: Pt = [p[0] - (a[0] + b[0]) / 2, p[1] - (a[1] + b[1]) / 2];
  return Math.hypot(v[0], v[1]) < 0.35 ? outward(pts, f, mid) : unit(v);
}

/** Sector boundary ticks across the track and S1/S2... labels, for any outline drawn in a 0-100 box.
 *  startLine: draw the first boundary (the start/finish line) too; plain: grey labels (when the track is
 *  already colored by something else). */
export function SectorMarks({ pts, bounds, startLine = true, plain = false }: {
  pts: Pt[]; bounds: number[]; startLine?: boolean; plain?: boolean;
}) {
  const mid = centroid(pts);
  return (
    <g>
      {bounds.map((b, k) => {
        if (k === 0 && !startLine) return null;
        const p = at(pts, b), o = outward(pts, b, mid);
        return <line key={`t${k}`} x1={p[0] - o[0] * 4} y1={p[1] - o[1] * 4} x2={p[0] + o[0] * 4} y2={p[1] + o[1] * 4}
          className={k === 0 ? s.tdStart : s.tdTick} />;
      })}
      {bounds.length > 1 && bounds.map((b, k) => {
        const e = k + 1 < bounds.length ? bounds[k + 1] : 1;
        const f = (b + e) / 2, p = at(pts, f), o = outward(pts, f, mid);
        return (
          <text key={`l${k}`} x={p[0] + o[0] * 8} y={p[1] + o[1] * 8 + 1.4} textAnchor="middle" className={s.tdSecLabel}
            style={{ fill: plain ? "var(--muted)" : SECTOR_COLORS[k % SECTOR_COLORS.length] }}>S{k + 1}</text>
        );
      })}
    </g>
  );
}

/** Whether a leader line from the track at lap fraction f out to a label passes over another part of the track. */
function crossesTrack(pts: Pt[], f: number, from: Pt, to: Pt): boolean {
  const n = pts.length - 1, home = Math.round(wrap(f) * n), skip = Math.ceil(n * 0.04);
  for (let k = 1; k <= 12; k++) {
    const t = k / 12, x = from[0] + (to[0] - from[0]) * t, y = from[1] + (to[1] - from[1]) * t;
    for (let i = 0; i < n; i++) {
      const di = Math.abs(i - home), near = Math.min(di, n - di) <= skip;
      if (!near && Math.hypot(x - pts[i][0], y - pts[i][1]) < 3.2) return true;
    }
  }
  return false;
}

/** Where labels go: just off the track at their spot (outside the bend if there's room, else the other side, a little
 *  further out if needed), never on the track or on another label. Each item has a lap fraction and a radius. */
export function placeLabels<T extends { at: number; r: number }>(pts: Pt[], items: T[], mid?: Pt) {
  const m = mid ?? centroid(pts);
  const placed: { x: number; y: number; r: number }[] = [];
  return items.map((it) => {
    const p = at(pts, it.at), o = outsideOfBend(pts, it.at, m);
    const need = 3.4 + it.r;                            // (half the track's drawn width, plus the label)
    let good: Pt | null = null, fallback: [number, number, number] | null = null;
    for (const extra of [0.6, 2.6, 4.6, 6.6, 9, 12, 15]) {   // (close by on either side beats far out on one)
      for (const side of [1, -1]) {
        const dist = need + extra, x = p[0] + side * o[0] * dist, y = p[1] + side * o[1] * dist;
        const dt = Math.min(...pts.map((q) => Math.hypot(x - q[0], y - q[1])));
        const db = Math.min(99, ...placed.map((q) => Math.hypot(x - q.x, y - q.y) - q.r - it.r + 0.6));
        const crosses = crossesTrack(pts, it.at, p, [x, y]);
        if (dt >= need && db >= 0.6 && !crosses && x > -14 && x < 114 && y > -14 && y < 114) { good = [x, y]; break; }
        const score = Math.min(dt / need, (db + 1) / 1.6) - (crosses ? 1 : 0);
        if (!fallback || score > fallback[2]) fallback = [x, y, score];
      }
      if (good) break;
    }
    const [x, y] = good ?? [fallback![0], fallback![1]];
    placed.push({ x, y, r: it.r });
    return { ...it, x, y, px: p[0], py: p[1], ok: good != null };   // (ok false: no clear spot, it overlaps something)
  });
}

/** Where each turn's number badge goes (see placeLabels). */
function placeTurns(pts: Pt[], turns: TurnInfo[], mid: Pt) {
  return placeLabels(pts, turns.map((t) => ({ at: t.at, r: 3.4, t })), mid).map(({ t, x, y, px, py }) => ({ t, p: [px, py] as Pt, x, y }));
}

/** Which turns fall in each sector, e.g. ["T1–T2", "T3–T5", "T6–T10"]. */
export function turnsBySector(bounds: number[], turns: TurnInfo[]): string[] {
  return bounds.map((b, k) => {
    const e = k + 1 < bounds.length ? bounds[k + 1] : 1;
    const inside = turns.filter((t) => t.at >= b && t.at < e).map((t) => t.n);
    if (!inside.length) return "";
    return inside.length === 1 ? `T${inside[0]}` : `T${inside[0]}–T${inside[inside.length - 1]}`;
  });
}

/** The circuit with its sectors in color, sector boundaries, the start/finish line and numbered turns
 *  (red = a turn with its own track-limit rule). */
export function TrackDiagram({ map, bounds, turns, label }: {
  map: string;
  bounds: number[] | null | undefined;
  turns?: TurnInfo[];
  label: string;
}) {
  const N = 400;
  const { ref, pts } = useOutline(map, N);
  const secs = bounds && bounds.length ? bounds : [0];
  const mid = pts ? centroid(pts) : null;
  const badges = pts && mid && turns ? placeTurns(pts, turns, mid) : [];
  // Crop to the drawing (the outline only fills its 0-100 box one way).
  let box = "-12 -12 124 124";
  if (pts) {
    const xs = [...pts.map((q) => q[0]), ...badges.map((b) => b.x)], ys = [...pts.map((q) => q[1]), ...badges.map((b) => b.y)];
    const x0 = Math.min(...xs) - 9, y0 = Math.min(...ys) - 9, x1 = Math.max(...xs) + 9, y1 = Math.max(...ys) + 9;
    box = `${x0.toFixed(1)} ${y0.toFixed(1)} ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`;
  }
  return (
    <svg viewBox={box} className={s.tdSvg} role="img" aria-label={label}>
      <path ref={ref} d={map} className={s.tdBase} />
      {pts && secs.map((b, k) => {
        const e = k + 1 < secs.length ? secs[k + 1] : 1;
        const i0 = Math.round(b * N), i1 = Math.round(e * N);
        const d = pts.slice(i0, i1 + 1).map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("");
        return <path key={k} d={d} className={s.tdSeg} style={{ stroke: SECTOR_COLORS[k % SECTOR_COLORS.length] }} />;
      })}
      {pts && <SectorMarks pts={pts} bounds={secs} />}
      {badges.map(({ t, p, x, y }) => (
        <g key={t.n} className={t.limit ? s.tdTurnLimit : s.tdTurn}>
          <line x1={p[0]} y1={p[1]} x2={x} y2={y} className={s.tdLeader} />
          <circle cx={x} cy={y} r={3.4} />
          <text x={x} y={y + 1.25} textAnchor="middle">{t.n}</text>
        </g>
      ))}
    </svg>
  );
}
