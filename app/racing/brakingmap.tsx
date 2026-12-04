"use client";
// app/racing/brakingmap.tsx: the Stats tab's braking map. One driver's fastest clean lap drawn on the track:
// green where they're on the throttle, red where they're braking (darker = harder), grey when coasting, with the speed
// going into each braking zone (▲) and at its slowest point (▼). From SimStats' analysis "inputs" (simstats/analysis.py):
// throttle / brake / speed at every 1% of the lap, plus its braking zones.

import { useState, type CSSProperties } from "react";
import s from "./racing.module.css";
import st from "./stats.module.css";
import type { Driver, TrackAnalysis } from "./lib/types";
import { trackInfo } from "./lib/tracks";
import { placeLabels, useOutline } from "./trackdiagram";

type Inputs = NonNullable<TrackAnalysis["drivers"][string]["inputs"]>;

const nick = (d: Driver | undefined) => (d ? d.nickname || d.name : "?");
const fmtLap = (t: number) => {
  const m = Math.floor(t / 60);
  return m ? `${m}:${(t - m * 60).toFixed(3).padStart(6, "0")}` : t.toFixed(3);
};
const mix = (a: number[], b: number[], k: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;

/** The colour of one 1% stretch: braking beats throttle; partial throttle is a paler green. */
function shade(thr: number | null, brk: number | null): string {
  if (brk != null && brk >= 5) return mix([255, 170, 160], [150, 10, 10], Math.min(1, brk / 100));
  if (thr != null && thr >= 5) return mix([70, 90, 70], [55, 200, 80], Math.min(1, thr / 100));
  return "#5a5a56";
}

export function BrakingMap({ a, map, trackName, layout, driverOf }: {
  a: TrackAnalysis; map?: string; trackName: string; layout: string; driverOf: (id: number) => Driver | undefined;
}) {
  const withInputs = Object.entries(a.drivers)
    .filter(([, d]) => d.inputs)
    .map(([id, d]) => ({ id: Number(id), inputs: d.inputs as Inputs }))
    .sort((x, y) => x.inputs.lap_time - y.inputs.lap_time);
  const [pick, setPick] = useState<number | null>(null);
  const [mph, setMph] = useState(true);
  const N = 400;
  const { ref, pts } = useOutline(map, N);
  if (!map || !withInputs.length) return null;
  const cur = withInputs.find((x) => x.id === pick) ?? withInputs[0];
  const d = driverOf(cur.id);
  const inp = cur.inputs;
  const turns = trackInfo(trackName, layout)?.turnList;
  const spd = (kmh: number | null | undefined) => (kmh == null ? "—" : mph ? (kmh / 1.609344).toFixed(0) : String(kmh));

  // labels: ▲ speed going into each braking zone (at the braking point), ▼ slowest point, named by its turn when we
  // know the track's turns; flat-out bends with no braking get a plain number badge
  const turnNear = (f: number) => turns?.reduce<{ n: number; d: number } | null>((best, t) => {
    const d = Math.min(Math.abs(t.at - f), 1 - Math.abs(t.at - f));
    return d <= 0.035 && (!best || d < best.d) ? { n: t.n, d } : best;
  }, null)?.n;
  const named = new Set<number>();
  const items = pts ? inp.zones.flatMap((z, i) => {
    const tn = z.min_pct != null ? turnNear(z.min_pct) : undefined;
    if (tn) named.add(tn);
    return [
      { key: `in${i}`, at: z.start, text: `▲ ${spd(z.entry_kmh)}`, kind: "in" as const },
      ...(z.min_pct != null ? [{ key: `min${i}`, at: z.min_pct, text: `${tn ? `T${tn} ` : ""}▼ ${spd(z.min_kmh)}`, kind: "min" as const }] : []),
    ];
  }) : [];
  const turnItems = pts && turns ? turns.filter((t) => !named.has(t.n)).map((t) => ({ key: `t${t.n}`, at: t.at, text: String(t.n), kind: "turn" as const })) : [];
  const placed = pts ? placeLabels(pts, [...items, ...turnItems].map((x) => ({
    ...x, r: x.kind === "turn" ? 2.7 : 1.6 + x.text.length * 0.8,
  }))) : [];
  let box = "-12 -12 124 124";
  if (pts) {
    const xs = [...pts.map((q) => q[0]), ...placed.map((p) => p.x)], ys = [...pts.map((q) => q[1]), ...placed.map((p) => p.y)];
    const x0 = Math.min(...xs) - 10, y0 = Math.min(...ys) - 6, x1 = Math.max(...xs) + 10, y1 = Math.max(...ys) + 6;
    box = `${x0.toFixed(1)} ${y0.toFixed(1)} ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`;
  }
  const per = N / 100;
  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}><span>Braking map</span><span className={s.small}>fastest clean lap</span></h2>
      <div className={st.vs}>
        <label className={st.driverPick} style={{ "--c": d?.color } as CSSProperties}>
          <i className={st.swatch} />
          <select value={cur.id} onChange={(e) => setPick(Number(e.target.value))} aria-label="Driver">
            {withInputs.map((x) => <option key={x.id} value={x.id}>{nick(driverOf(x.id))}</option>)}
          </select>
          <span className={`${s.num} ${s.muted}`}>{fmtLap(inp.lap_time)}</span>
        </label>
        <span className={`${s.small} ${s.muted}`}>{inp.car}</span>
        <button className={s.bmUnit} onClick={() => setMph(!mph)} title="Switch speed units">{mph ? "mph" : "km/h"}</button>
      </div>
      <svg viewBox={box} className={s.bmSvg} role="img" aria-label={`${nick(d)}'s braking and throttle around the lap`}>
        <path ref={ref} d={map} className={s.bmBase} />
        {pts && inp.throttle.map((thr, i) => {
          const seg = pts.slice(Math.round(i * per), Math.round((i + 1) * per) + 1);
          const dd = seg.map((p, k) => `${k ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}`).join("");
          return <path key={i} d={dd} className={s.bmSeg} style={{ stroke: shade(thr, inp.brake[i]) }} />;
        })}
        {pts && <circle cx={pts[0][0]} cy={pts[0][1]} r={1.6} className={s.bmStart} />}
        {placed.map((p) => {
          if (p.kind === "turn" && !p.ok) return null;   // (no clear spot: the speeds matter more than the number)
          if (p.kind === "turn")
            return (
              <g key={p.key} className={s.tdTurn}>
                <line x1={p.px} y1={p.py} x2={p.x} y2={p.y} className={s.tdLeader} />
                <circle cx={p.x} cy={p.y} r={2.5} />
                <text x={p.x} y={p.y + 0.95} textAnchor="middle" style={{ fontSize: 2.7 }}>{p.text}</text>
              </g>
            );
          const w = p.text.length * 1.55 + 1.8;
          return (
            <g key={p.key} className={p.kind === "in" ? s.bmIn : s.bmMin}>
              <line x1={p.px} y1={p.py} x2={p.x} y2={p.y} className={s.tdLeader} />
              <rect x={p.x - w / 2} y={p.y - 2} width={w} height={4} rx={0.6} />
              <text x={p.x} y={p.y + 0.95} textAnchor="middle">{p.text}</text>
            </g>
          );
        })}
      </svg>
      <div className={`${s.tlKey} ${s.muted}`}>
        <span style={{ "--c": "rgb(55,200,80)" } as CSSProperties}><i />throttle (paler = part throttle)</span>
        <span style={{ "--c": "rgb(190,30,25)" } as CSSProperties}><i />brake (darker = harder)</span>
        <span style={{ "--c": "#5a5a56" } as CSSProperties}><i />coasting</span>
        <span><b className={s.bmKeyIn}>▲</b> speed into the braking zone · <b className={s.bmKeyMin}>▼</b> slowest point, {mph ? "mph" : "km/h"}</span>
      </div>
    </section>
  );
}
