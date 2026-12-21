"use client";

// Past competitions (top of the Stats tab): a card per finished competition, and its report at /racing/stats/<id>: the
// result, awards, and what the laps say about learning a track (how fast the time came, whether more practice
// paid off, how the hot laps went against practice). Everything here is computed by SimStats (compstats.py) from
// the competition's tagged practice and hot laps; this file only draws it.

import { useState, type CSSProperties } from "react";
import s from "./racing.module.css";
import st from "./stats.module.css";
import h from "./history.module.css";
import type { CompDriverStats, Competition, CompetitionStats, Driver } from "./lib/types";
import { Avatar, CarLabel, DriverName, nick } from "./visuals";

const fmtLap = (t: number | null | undefined) => {
  if (t == null) return "—";
  const m = Math.floor(t / 60);
  return m ? `${m}:${(t - m * 60).toFixed(3).padStart(6, "0")}` : t.toFixed(3);
};
const sec = (v: number | null | undefined, sign = false) =>
  v == null ? "—" : `${sign && v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(3)}s`;
const fmtDate = (ts: number | null) =>
  ts == null ? "" : new Date(ts * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

export const isPast = (c: Competition) => c.phase === "finished";

// -- the list ----------------------------------------------------------------------------------

export function PastCompetitions({ comps, stats, drivers, onOpen }: {
  comps: Competition[]; stats: Record<string, CompetitionStats> | undefined; drivers: Driver[]; onOpen: (id: number) => void;
}) {
  const past = comps.filter(isPast).sort((a, b) => (b.attack_end ?? 0) - (a.attack_end ?? 0));
  if (!past.length) return null;
  const byId = (id: number | undefined) => drivers.find((d) => d.id === id);
  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}><span>Past competitions</span><span className={s.small}>results &amp; stats</span></h2>
      <div className={h.pastList}>
        {past.map((c) => {
          const win = c.standings.find((r) => r.pos === 1);
          const d = byId(win?.driver_id);
          const ready = !!stats?.[String(c.id)];
          return (
            <button key={c.id} className={h.pastCard} onClick={() => onOpen(c.id)} disabled={!ready}
              style={{ "--c": d?.color ?? "var(--line)" } as CSSProperties}>
              <span className={h.pastMeta}>{c.track_name} · {fmtDate(c.attack_end)}</span>
              <span className={h.pastName}>{c.name}</span>
              {d && win && (
                <span className={h.pastWinner}>
                  <Avatar driver={d} size="sm" />
                  <span>🏆 <b>{nick(d)}</b> <span className={s.num}>{fmtLap(win.best)}</span></span>
                </span>
              )}
              <span className={h.pastFoot}>
                <span className={s.muted}>{c.entrants} drivers · {money(c.pool_cents)} pot</span>
                <span className={h.open}>{ready ? "Results & stats ›" : "Stats on the way"}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// -- the report --------------------------------------------------------------------------------

export function CompetitionReport({ c, data, drivers, onBack }: {
  c: Competition; data: CompetitionStats; drivers: Driver[]; onBack: () => void;
}) {
  const byId = (id: number | null | undefined) => drivers.find((d) => d.id === id);
  const rows = [...data.drivers].sort((a, b) => (a.pos ?? 999) - (b.pos ?? 999));
  const winner = rows.find((r) => r.pos === 1);
  const winD = byId(winner?.driver_id);
  const second = rows.find((r) => r.pos === 2);
  const [pick, setPick] = useState<number | null>(winner?.driver_id ?? rows[0]?.driver_id ?? null);
  const picked = rows.find((r) => r.driver_id === pick) ?? rows[0];
  const choose = (id: number) => {
    setPick(id);
    document.getElementById("lap-by-lap")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className={h.report}>
      <button className={h.back} onClick={onBack}>‹ Stats</button>
      <header className={h.head}>
        <div className={h.kicker}>{c.track_name}{c.track_config ? ` · ${c.track_config}` : ""} · {fmtDate(c.practice_start ?? c.attack_start)} – {fmtDate(c.attack_end)}</div>
        <h1 className={h.title}>{c.name}</h1>
      </header>

      {winner && winD && (
        <section className={`${s.card} ${h.hero}`} style={{ "--c": winD.color } as CSSProperties}>
          <Avatar driver={winD} size="xl" />
          <div className={h.heroText}>
            <span className={h.label}>Winner · takes the {money(c.pool_cents)} pot</span>
            <DriverName driver={winD} size="lg" />
            <span className={s.muted}><CarLabel car={winner.car} /></span>
          </div>
          <div className={h.heroTime}>
            <span className={s.num}>{fmtLap(winner.hot_best)}</span>
            {second?.hot_best != null && winner.hot_best != null && (
              <span className={`${s.muted} ${s.num}`}>by {(second.hot_best - winner.hot_best).toFixed(3)}s over {nick(byId(second.driver_id))}</span>
            )}
          </div>
        </section>
      )}

      <div className={h.tiles}>
        <Tile n={data.totals.drivers} label="drivers" />
        <Tile n={data.totals.all_practice ?? data.totals.practice_laps} label="practice laps · any track" />
        <Tile n={data.totals.hot_laps} label="hot laps" />
        <Tile n={c.attack_laps ? `${c.attack_laps}` : "—"} label="shots each" />
      </div>

      <Awards data={data} byId={byId} />

      <section className={s.card}>
        <h2 className={s.cardTitle}><span>Final results</span><span className={s.small}>tap a driver for their laps</span></h2>
        <table className={`${st.table} ${s.num}`}>
          <thead>
            <tr><th>Driver</th><th>Hot lap</th><th>Gap</th><th className={s.hideSm}>Car</th>
              <th title="Every lap on the sim while the competition ran, any track">Practice</th>
              <th className={s.hideSm} title={`Practice laps at ${c.track_name}`}>Here</th>
              <th title="Hot lap vs their practice best">vs practice</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const d = byId(r.driver_id);
              const gap = winner?.hot_best != null && r.hot_best != null ? r.hot_best - winner.hot_best : null;
              return (
                <tr key={r.driver_id} className={h.click} onClick={() => choose(r.driver_id)}>
                  <td className={st.nameCell}>
                    <span className={h.posName}><span className={`${h.pos} ${r.pos === 1 ? h.p1 : ""}`}>{r.pos ?? "–"}</span>
                      {d ? <DriverName driver={d} inline /> : "?"}</span>
                  </td>
                  <td className={st.strong}>{r.hot_best != null ? fmtLap(r.hot_best) : <span className={s.muted}>DNF</span>}</td>
                  <td className={s.muted}>{gap == null ? "" : gap === 0 ? "—" : `+${gap.toFixed(3)}`}</td>
                  <td className={`${s.hideSm} ${s.muted}`}>{r.car ? <CarLabel car={r.car} /> : ""}</td>
                  <td className={s.muted}>{r.all_practice || "—"}</td>
                  <td className={`${s.hideSm} ${s.muted}`}>{r.practice_laps || "—"}</td>
                  <td className={r.pressure == null ? s.muted : r.pressure < 0 ? h.faster : h.slower}>{sec(r.pressure, true)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className={st.cols}>
        <PracticePayoff c={c} data={data} byId={byId} onPick={choose} />
        <Taper c={c} data={data} />
      </div>

      <Pressure data={data} byId={byId} onPick={choose} />

      {picked && <LapByLap rows={rows} r={picked} byId={byId} onPick={setPick} c={c} />}

      <section className={s.card}>
        <h2 className={s.cardTitle}><span>Learning the track</span><span className={s.small}>lap numbers count practice and hot laps</span></h2>
        <div className={h.scroll}>
          <table className={`${st.table} ${s.num}`}>
            <thead>
              <tr>
                <th>Driver</th><th title="Best of their first 3 clean laps">Start</th><th>Best</th><th>Found</th>
                <th title="The lap they set their best">Best on</th><th title="First lap within half a second of their best">Settled</th>
                <th className={s.hideSm} title="Nights they came to practise">Visits</th>
                <th className={s.hideSm} title="Spread of their last 10 clean laps near their best">Spread</th>
              </tr>
            </thead>
            <tbody>
              {[...rows].filter((r) => r.best != null).sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0)).map((r) => {
                const d = byId(r.driver_id);
                return (
                  <tr key={r.driver_id} className={h.click} onClick={() => choose(r.driver_id)}>
                    <td className={st.nameCell}>{d ? <DriverName driver={d} inline /> : "?"}</td>
                    <td className={s.muted}>{fmtLap(r.start)}</td>
                    <td>{fmtLap(r.best)}</td>
                    <td className={st.strong}>{r.gain ? `−${r.gain.toFixed(3)}` : "—"}</td>
                    <td className={s.muted}>lap {r.lap_of_best}</td>
                    <td className={s.muted}>lap {r.settled_at}</td>
                    <td className={`${s.hideSm} ${s.muted}`}>{r.visits || "—"}</td>
                    <td className={`${s.hideSm} ${s.muted}`}>{r.consistency == null ? "—" : `±${r.consistency.toFixed(2)}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className={h.note}>Start: the best of their first 3 clean laps. Found: start minus best. Settled: the first lap within half a second of their best.</p>
      </section>
    </div>
  );
}

function Tile({ n, label }: { n: number | string; label: string }) {
  return (
    <div className={h.tile}>
      <span className={`${h.tileN} ${s.num}`}>{n}</span>
      <span className={h.label}>{label}</span>
    </div>
  );
}

function awardValue(a: CompetitionStats["awards"][number]) {
  switch (a.key) {
    case "winner": return fmtLap(a.value);
    case "improved": return `−${a.value.toFixed(3)}s`;
    case "learner": return `${a.value.toFixed(3)}s / lap`;
    case "clutch": return sec(a.value, true);
    case "box": return fmtLap(a.value);
    case "steady": return `±${a.value.toFixed(3)}s`;
    default: return String(a.value);
  }
}
const AWARD_ICON: Record<string, string> = { winner: "🏆", improved: "📈", learner: "⚡", box: "🚀", clutch: "🧊", steady: "🎯" };

function Awards({ data, byId }: { data: CompetitionStats; byId: (id: number) => Driver | undefined }) {
  if (!data.awards.length) return null;
  return (
    <div className={h.awards}>
      {data.awards.map((a) => {
        const d = byId(a.driver_id);
        return (
          <div key={a.key} className={`${s.card} ${h.award}`} style={{ "--c": d?.color ?? "var(--line)" } as CSSProperties}>
            <span className={h.label}>{AWARD_ICON[a.key] ?? "★"} {a.label}</span>
            <span className={h.awardWho}><Avatar driver={d} size="sm" /><b>{nick(d)}</b></span>
            <span className={`${h.awardVal} ${s.num}`}>{awardValue(a)}</span>
            <span className={h.awardBlurb}>{a.blurb}</span>
          </div>
        );
      })}
    </div>
  );
}

// -- did practice pay off? (scatter: practice laps against seconds behind the winner) -----------------

const strength = (r: number) => (Math.abs(r) < 0.2 ? "no real link" : Math.abs(r) < 0.4 ? "a weak link" : Math.abs(r) < 0.6 ? "a moderate link" : "a strong link");

function PracticePayoff({ c, data, byId, onPick }: {
  c: Competition; data: CompetitionStats; byId: (id: number) => Driver | undefined; onPick: (id: number) => void;
}) {
  const p = data.practice;
  const [hover, setHover] = useState<number | null>(null);
  const pts = p.points;
  if (pts.length < 3)
    return (
      <section className={s.card}>
        <h2 className={s.cardTitle}><span>Did practice pay off?</span></h2>
        <div className={s.empty}>Needs a few more finishers.</div>
      </section>
    );
  const W = 560, H = 280, L = 44, R = 14, T = 14, B = 30;
  const xMax = Math.max(10, ...pts.map((q) => q.practice_laps)) + 1;
  const yMax = Math.max(1, ...pts.map((q) => q.gap)) * 1.08;
  const x = (v: number) => L + ((W - L - R) * v) / xMax;
  const y = (v: number) => T + ((H - T - B) * v) / yMax; // 0 (the winner) at the top: up is better
  const xTicks = [0, Math.round(xMax / 2), Math.floor(xMax - 1)];
  const yStep = yMax > 6 ? 2 : 1;
  const yTicks = Array.from({ length: Math.floor(yMax / yStep) + 1 }, (_, i) => i * yStep);
  // least-squares trend line
  const n = pts.length, mx = pts.reduce((a, q) => a + q.practice_laps, 0) / n, my = pts.reduce((a, q) => a + q.gap, 0) / n;
  const sxx = pts.reduce((a, q) => a + (q.practice_laps - mx) ** 2, 0);
  const slope = sxx ? pts.reduce((a, q) => a + (q.practice_laps - mx) * (q.gap - my), 0) / sxx : 0;
  const line = (v: number) => Math.max(0, Math.min(yMax, my + slope * (v - mx)));
  const hv = pts.find((q) => q.driver_id === hover);
  const hd = hv ? byId(hv.driver_id) : undefined;
  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}><span>Did practice pay off?</span><span className={s.small}>{pts.length} finishers</span></h2>
      <p className={st.headline}>
        {p.r_result == null ? "Not enough to say." : <>
          {p.split ? <>Drivers who did more than {p.split.median_laps} practice laps (any track) finished <b className={s.num}>{p.split.more_gap.toFixed(2)}s</b> behind the winner on average; the rest <b className={s.num}>{p.split.less_gap.toFixed(2)}s</b>. </> : null}
          That&apos;s {strength(p.r_result)}{Math.abs(p.r_result) >= 0.2 ? (p.r_result < 0 ? ": more practice, closer to the front." : ", and the wrong way round: more practice didn't mean faster.") : "."}
        </>}
      </p>
      <figure className={st.chartFig}>
        <svg viewBox={`0 0 ${W} ${H}`} className={st.chart} role="img" aria-label="Practice laps against seconds behind the winner, one dot per driver"
          onMouseLeave={() => setHover(null)}>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={st.grid} />
              <text x={L - 6} y={y(v) + 3} className={st.axis} textAnchor="end">{v === 0 ? "winner" : `+${v}s`}</text>
            </g>
          ))}
          {xTicks.map((v) => <text key={v} x={x(v)} y={H - 12} className={st.axis} textAnchor="middle">{v}</text>)}
          <text x={W - R} y={H - 1} className={st.axisLabel} textAnchor="end">practice laps, any track →</text>
          <line x1={x(0)} x2={x(xMax - 1)} y1={y(line(0))} y2={y(line(xMax - 1))} className={h.trend} />
          {pts.map((q) => {
            const d = byId(q.driver_id);
            return (
              <g key={q.driver_id} onMouseEnter={() => setHover(q.driver_id)} onClick={() => onPick(q.driver_id)} className={h.click}>
                <circle cx={x(q.practice_laps)} cy={y(q.gap)} r={14} fill="transparent" />
                <circle cx={x(q.practice_laps)} cy={y(q.gap)} r={hover === q.driver_id ? 7 : 5.5} fill={d?.color ?? "var(--muted)"} className={st.ring} />
              </g>
            );
          })}
        </svg>
        <figcaption className={`${st.mapCaption} ${s.num}`}>
          {hv ? (
            <span className={st.who}><i className={st.swatch} style={{ "--c": hd?.color } as CSSProperties} />
              <b>{nick(hd)}</b>&nbsp;<span className={s.muted}>{hv.practice_laps} practice laps (any track) · {hv.gap === 0 ? "won" : `+${hv.gap.toFixed(3)}s behind the winner`}</span></span>
          ) : (
            <span className={s.muted}>One dot per driver · practice counts every track while the competition ran · higher is closer to the winner · dashed: the trend{p.r_result != null ? ` (r = ${p.r_result.toFixed(2)})` : ""}</span>
          )}
        </figcaption>
      </figure>
      {p.r_gain != null && (
        <p className={h.note}>
          Practice laps (any track) against time found at {c.track_name} (start to best): {strength(p.r_gain)} (r = {p.r_gain.toFixed(2)}){Math.abs(p.r_gain) >= 0.2 && p.r_gain > 0 ? ": the more they drove, the more they improved" : ""}.
          One competition and {pts.length} drivers: a hint, not proof.
        </p>
      )}
    </section>
  );
}

// -- when did the time come? (the field's learning curve) ---------------------------------------

function Taper({ c, data }: { c: Competition; data: CompetitionStats }) {
  const t = data.taper;
  const [hover, setHover] = useState<number | null>(null);
  if (!t.curve.length)
    return (
      <section className={s.card}>
        <h2 className={s.cardTitle}><span>When did the time come?</span></h2>
        <div className={s.empty}>Needs a few drivers who improved over 10+ laps.</div>
      </section>
    );
  const W = 560, H = 280, L = 44, R = 14, T = 14, B = 30;
  const N = t.curve.length;
  const x = (i: number) => L + ((W - L - R) * i) / Math.max(1, N - 1); // i: 0-based lap index
  const y = (v: number) => T + (H - T - B) * (1 - v);
  const path = t.curve.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const limit = c.practice_laps;
  const stillGoing = limit && t.most_at && t.most_at >= 0.8 * limit;
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((((e.clientX - r.left) / r.width) * W - L) / (W - L - R)) * (N - 1));
    setHover(i >= 0 && i < N ? i : null);
  };
  const mark = (lap: number | null, label: string) => lap != null && lap <= N && (
    <g>
      <line x1={x(lap - 1)} x2={x(lap - 1)} y1={y(0)} y2={y(t.curve[lap - 1])} className={h.markLine} />
      <circle cx={x(lap - 1)} cy={y(t.curve[lap - 1])} r={5} className={h.markDot} />
      <text x={x(lap - 1) - 8} y={y(t.curve[lap - 1]) - 2} className={st.axis} textAnchor="end">{label} · lap {lap}</text>
    </g>
  );
  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}><span>When did the time come?</span><span className={s.small}>{t.drivers} drivers who improved</span></h2>
      <p className={st.headline}>
        {stillGoing
          ? <>It didn&apos;t really taper. The average driver had found half their time by lap <b>{t.half_at}</b> and 90% by lap <b>{t.most_at}</b>: most were still getting faster when the {limit} practice laps ran out.</>
          : <>It tapered: half the time came by lap <b>{t.half_at}</b> and 90% by lap <b>{t.most_at}</b>. After that, extra laps found little.</>}
      </p>
      <figure className={st.chartFig}>
        <svg viewBox={`0 0 ${W} ${H}`} className={st.chart} role="img" aria-label="Share of their total improvement the average driver had found, lap by lap"
          onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={st.grid} />
              <text x={L - 6} y={y(v) + 3} className={st.axis} textAnchor="end">{v * 100}%</text>
            </g>
          ))}
          {limit && limit <= N && (
            <g>
              <line x1={x(limit - 1)} x2={x(limit - 1)} y1={T} y2={y(0)} className={st.sectorLine} />
              <text x={x(limit - 1) - 4} y={T + 8} className={st.axis} textAnchor="end">practice limit</text>
            </g>
          )}
          <text x={L} y={H - 12} className={st.axis}>lap 1</text>
          <text x={W - R} y={H - 12} className={st.axis} textAnchor="end">lap {N}</text>
          <path d={path} className={h.curve} />
          {mark(t.half_at, "50%")}
          {mark(t.most_at, "90%")}
          {hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={T} y2={y(0)} className={st.cross} />
              <circle cx={x(hover)} cy={y(t.curve[hover])} r={4} className={h.markDot} />
            </g>
          )}
        </svg>
        <figcaption className={`${st.mapCaption} ${s.num}`}>
          {hover != null
            ? <span>Lap {hover + 1}: <b>{Math.round(t.curve[hover] * 100)}%</b> <span className={s.muted}>of their total improvement found, on average</span></span>
            : <span className={s.muted}>Share of each driver&apos;s total improvement (start to best) found by each lap, averaged</span>}
        </figcaption>
      </figure>
    </section>
  );
}

// -- hot laps vs practice (diverging bars: faster on the hot laps to the left) ---------------------

function Pressure({ data, byId, onPick }: { data: CompetitionStats; byId: (id: number) => Driver | undefined; onPick: (id: number) => void }) {
  const rows = data.drivers.filter((d) => d.pressure != null).sort((a, b) => a.pressure! - b.pressure!);
  if (!rows.length) return null;
  const cap = Math.max(1, Math.min(3, ...[Math.max(...rows.map((r) => Math.abs(r.pressure!)))]));
  const pr = data.pressure;
  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}><span>Hot laps vs practice</span><span className={s.small}>best hot lap against best practice lap</span></h2>
      <p className={st.headline}>
        {pr.faster} of {rows.length} drivers went faster when it counted. On average the hot laps were <b className={s.num}>{sec(pr.avg)}</b> {(pr.avg ?? 0) > 0 ? "slower" : "faster"} than practice.
      </p>
      <div className={h.bars}>
        <div className={h.barRow}>
          <span />
          <span className={h.barHeads}><span>← faster on the hot laps</span><span>slower →</span></span>
          <span />
        </div>
        {rows.map((r) => {
          const d = byId(r.driver_id);
          const w = (Math.min(cap, Math.abs(r.pressure!)) / cap) * 50;
          const faster = r.pressure! < 0;
          return (
            <div key={r.driver_id} className={`${h.barRow} ${h.click}`} onClick={() => onPick(r.driver_id)} title={`${nick(d)}: ${sec(r.pressure, true)}`}>
              <span className={h.barName}><i className={st.swatch} style={{ "--c": d?.color } as CSSProperties} />{nick(d)}</span>
              <span className={h.barTrack}>
                <span className={`${h.bar} ${faster ? h.barFast : h.barSlow}`}
                  style={faster ? { right: "50%", width: `${w}%` } : { left: "50%", width: `${w}%` }} />
                <span className={h.barZero} />
              </span>
              <span className={`${h.barVal} ${s.num}`}>{sec(r.pressure, true)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// -- one driver's competition, lap by lap -----------------------------------------------------

function LapByLap({ rows, r, byId, onPick, c }: {
  rows: CompDriverStats[]; r: CompDriverStats; byId: (id: number) => Driver | undefined; onPick: (id: number) => void; c: Competition;
}) {
  const d = byId(r.driver_id);
  const [hover, setHover] = useState<number | null>(null);
  const laps = r.trace;
  const W = 760, H = 260, L = 58, R = 14, T = 14, B = 26;
  const clean = laps.filter((l) => l[2]).map((l) => l[1]);
  const best = clean.length ? Math.min(...clean) : null;
  const top = best != null ? Math.min(Math.max(...laps.map((l) => l[1])), best * 1.05) : 0;
  const lo = best != null ? best - 0.4 : 0;
  const N = laps.length;
  const x = (n: number) => L + ((W - L - R) * (n - 1)) / Math.max(1, N - 1);
  const y = (v: number) => T + ((H - T - B) * (top - Math.min(v, top))) / Math.max(0.5, top - lo); // faster lower, like the Stats tab
  // best so far, as a step line
  let bsf: number | null = null;
  const steps: string[] = [];
  for (const [n, t, ok] of laps) {
    if (ok && (bsf == null || t < bsf)) {
      if (bsf != null) steps.push(`L${x(n).toFixed(1)},${y(bsf).toFixed(1)}`);
      bsf = t;
      steps.push(`${steps.length ? "L" : "M"}${x(n).toFixed(1)},${y(bsf).toFixed(1)}`);
    }
  }
  if (bsf != null && N) steps.push(`L${x(N).toFixed(1)},${y(bsf).toFixed(1)}`);
  const firstHot = laps.find((l) => l[3] === "h")?.[0];
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const n = Math.round(((((e.clientX - b.left) / b.width) * W - L) / (W - L - R)) * (N - 1)) + 1;
    setHover(n >= 1 && n <= N ? n : null);
  };
  const hl = hover != null ? laps[hover - 1] : null;
  const KIND: Record<string, string> = { p: "practice", h: "hot lap", w: "warm-up" };
  return (
    <section className={s.card} id="lap-by-lap">
      <h2 className={s.cardTitle}><span>Lap by lap</span>
        <span className={st.driverPick}>
          <select value={r.driver_id} onChange={(e) => onPick(Number(e.target.value))} aria-label="Driver">
            {rows.filter((x) => x.trace.length).map((x) => <option key={x.driver_id} value={x.driver_id}>{nick(byId(x.driver_id))}</option>)}
          </select>
        </span>
      </h2>
      <div className={h.lapStats}>
        <span><span className={h.label}>Start</span><b className={s.num}>{fmtLap(r.start)}</b></span>
        <span><span className={h.label}>Best</span><b className={s.num}>{fmtLap(r.best)}</b></span>
        <span><span className={h.label}>Found</span><b className={s.num}>{r.gain ? `−${r.gain.toFixed(3)}s` : "—"}</b></span>
        <span><span className={h.label}>Best on</span><b className={s.num}>{r.lap_of_best ? `lap ${r.lap_of_best}` : "—"}</b></span>
        <span><span className={h.label}>Hot lap</span><b className={s.num}>{fmtLap(r.hot_best)}</b></span>
        <span><span className={h.label}>Sim laps before</span><b className={s.num}>{r.prior_laps}</b></span>
      </div>
      {N ? (
        <figure className={st.chartFig}>
          <div className={st.legendRow}>
            <span className={st.legend}>
              <span className={st.who}><i className={`${h.dot} ${h.dotP}`} />practice</span>
              <span className={st.who}><i className={`${h.dot} ${h.dotH}`} />hot lap</span>
              <span className={st.who}><i className={`${h.dot} ${h.dotX}`} />not clean</span>
              <span className={st.who}><i className={h.lineKey} style={{ "--c": d?.color } as CSSProperties} />best so far</span>
            </span>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className={st.chart} role="img" aria-label={`${nick(d)}'s laps in the competition, in order`}
            onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
            {best != null && [best, (best + top) / 2, top].map((v, i) => (
              <g key={i}>
                <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={st.grid} />
                <text x={L - 6} y={y(v) + 3} className={st.axis} textAnchor="end">{i === 2 ? `${fmtLap(v)}+` : fmtLap(v)}</text>
              </g>
            ))}
            {firstHot && (
              <g>
                <line x1={x(firstHot) - 6} x2={x(firstHot) - 6} y1={T} y2={H - B} className={st.sectorLine} />
                <text x={x(firstHot) - 2} y={T + 8} className={st.axis}>race night</text>
              </g>
            )}
            {c.practice_laps && c.practice_laps < (firstHot ?? N + 1) - 1 && (
              <text x={x(c.practice_laps)} y={H - 4} className={st.axis} textAnchor="middle">{c.practice_laps}</text>
            )}
            <text x={L} y={H - 4} className={st.axis}>lap 1</text>
            <text x={W - R} y={H - 4} className={st.axis} textAnchor="end">lap {N}</text>
            <path d={steps.join("")} className={st.series} stroke={d?.color} />
            {laps.map(([n, t, ok, k]) => (
              <circle key={n} cx={x(n)} cy={y(t)} r={hover === n ? 6 : 4.5}
                className={`${h.lapDot} ${!ok ? h.dotX : k === "h" ? h.dotH : h.dotP}`} />
            ))}
            {hover != null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className={st.cross} />}
          </svg>
          <figcaption className={`${st.mapCaption} ${s.num}`}>
            {hl ? <span>Lap {hl[0]} · {KIND[hl[3]]} · <b>{fmtLap(hl[1])}</b> <span className={s.muted}>{hl[2] ? "clean" : "not clean"}{best != null && hl[1] > top ? " (off the top of the chart)" : ""}</span></span>
              : <span className={s.muted}>Every timed lap in order (no out laps) · laps more than 5% off their best sit at the top edge</span>}
          </figcaption>
        </figure>
      ) : <div className={s.empty}>No timed laps.</div>}
    </section>
  );
}
