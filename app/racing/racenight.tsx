"use client";

// Race night, live, for anyone following on their phone: the same page as the TV at the rig (SimStats
// static/racenight.js): the hot-lap board, who's up and the run order. SimStats hotlaps.py decides what shows: the
// leader's time stays LOCKED until the last driver is done, early runners stay sealed until their turn. Shown at the
// top of Tonight and Compete while the hot lap is open, and the final result for a day after.

import type { CSSProperties } from "react";
import s from "./racing.module.css";
import r from "./racenight.module.css";
import type { Driver, RaceNight, RacingLive } from "./lib/types";
import { Avatar, DriverName, nick } from "./visuals";

const fmtLap = (t: number | null | undefined) => {
  if (t == null) return "—";
  const m = Math.floor(t / 60);
  return m ? `${m}:${(t - m * 60).toFixed(3).padStart(6, "0")}` : t.toFixed(3);
};
const shots = (used: number, total: number | null) => (total ? `${used}/${total}` : `${used}`);
const ORDER_LABEL: Record<string, string> = { driving: "driving", next: "next", done: "done", removed: "DNF", waiting: "" };

export function RaceNightCard({ rn, drivers, live, isLive }: {
  rn: RaceNight; drivers: Driver[]; live: RacingLive | null; isLive: boolean;
}) {
  const byId = (id: number | null | undefined) => drivers.find((d) => d.id === id);
  const onTrackId = isLive && live?.car?.on_track ? live.current_driver_id : null;
  const left = rn.order.filter((o) => o.status !== "done" && o.status !== "removed").length;
  const title = rn.final ? "Final results" : rn.phase === "attack" ? "Race night" : rn.phase === "paused" ? "Paused" : "Hot laps";

  // The "now" card: the driver at the wheel if they're in the run order, else whoever the order says is up.
  const onRow = !rn.final && onTrackId != null ? rn.order.find((o) => o.driver_id === onTrackId) : undefined;
  const cur = onRow ?? rn.order.find((o) => o.status === "driving");
  const curD = byId(cur?.driver_id);
  const winner = rn.final ? rn.leaderboard[0] : undefined;
  const winnerD = byId(winner?.driver_id);

  return (
    <div className={r.rn}>
      <header className={r.head}>
        <div>
          <div className={r.kicker}>{rn.name} · {rn.track}</div>
          <h1 className={r.title}>{title}</h1>
        </div>
        <div>
          {rn.final ? <span className={`${r.chip} ${r.chipRecord}`}>Final</span>
            : rn.phase === "paused" ? <span className={`${r.chip} ${r.chipBad}`}>⏸ Hot lap paused · laps don&apos;t count</span>
            : rn.phase === "attack" ? <span className={`${r.chip} ${r.chipNight}`}>{left} to go</span>
            : null}
        </div>
      </header>

      <div className={r.grid}>
        <section className={`${s.card} ${r.boardCard}`}>
          <h2 className={s.cardTitle}>
            <span>Hot-lap leaderboard</span>
            <span className={r.sub}>{rn.final ? "everything revealed" : "🔒 leader's time stays hidden until the last driver"}</span>
          </h2>
          <ol className={r.board}>
            {rn.leaderboard.length === 0 && (
              <li className={r.empty}>{rn.phase === "attack" ? "First times show up here as people drive." : "Sealed until race night."}</li>
            )}
            {rn.leaderboard.map((x) => {
              const d = byId(x.driver_id);
              return (
                <li key={x.driver_id} className={`${r.row} ${x.locked ? r.locked : ""} ${x.pos === 1 ? r.p1 : ""}`}
                  style={{ "--c": d?.color ?? "var(--line)" } as CSSProperties}>
                  <span className={`${r.pos} ${s.num}`}>{x.pos ?? "–"}</span>
                  <Avatar driver={d} size="md" />
                  <span className={r.name}>
                    {d ? <DriverName driver={d} /> : <b>?</b>}
                    {x.early && <span className={r.tag}>ran early</span>}
                  </span>
                  <span className={`${r.shots} ${s.num}`}>{shots(x.shots_used, x.shots)}</span>
                  <span className={`${r.time} ${s.num}`}>
                    {x.locked ? <span className={r.lock}>🔒 <span>LOCKED</span></span>
                      : x.best != null ? fmtLap(x.best)
                      : <span className={s.muted}>{x.dnf ? "DNF" : "no clean lap"}</span>}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>

        <div className={r.side}>
          <section className={`${s.card} ${r.now}`}>
            {rn.final ? (
              winner && winnerD ? (
                <>
                  <div className={r.nowLabel}>Winner</div>
                  <div className={r.nowWho}><Avatar driver={winnerD} size="lg" /><DriverName driver={winnerD} size="lg" /></div>
                  <div className={`${r.nowBig} ${s.num}`}>{fmtLap(winner.best)}</div>
                </>
              ) : null
            ) : cur && curD ? (
              <>
                <div className={r.nowLabel}>{onRow ? "On track" : "Up now"}</div>
                <div className={r.nowWho}><Avatar driver={curD} size="lg" /><DriverName driver={curD} size="lg" /></div>
                <div className={`${r.nowShot} ${s.num}`}>
                  {onRow && rn.phase === "attack"
                    ? `HOT LAP ${Math.min(cur.shots_used + 1, cur.shots || 99)}/${cur.shots}`
                    : `Shots ${shots(cur.shots_used, cur.shots)}`}
                </div>
                <div className={`${r.progress} ${onRow ? r.progressOn : ""}`}><span /></div>
              </>
            ) : (
              <>
                <div className={r.nowLabel}>Up next</div>
                <div className={s.muted}>{rn.phase === "attack" ? "Everyone's been out." : "Race night hasn't started yet."}</div>
              </>
            )}
          </section>

          <section className={s.card}>
            <h2 className={s.cardTitle}><span>Run order</span></h2>
            <ol className={r.order}>
              {rn.order.map((o, i) => {
                const d = byId(o.driver_id);
                const status = onRow && o.driver_id !== onRow.driver_id && o.status === "driving" ? "waiting"
                  : onRow && o.driver_id === onRow.driver_id ? "driving" : o.status;
                return (
                  <li key={o.driver_id} className={`${r.o} ${r[status] ?? ""}`} style={{ "--c": d?.color ?? "var(--line)" } as CSSProperties}>
                    <span className={`${r.oN} ${s.num}`}>{i + 1}</span>
                    <Avatar driver={d} size="sm" />
                    <span className={r.oName}>
                      {d ? nick(d) : "?"}
                      {o.sealed ? <span className={r.tag}>🔒 sealed</span> : o.early ? <span className={r.tag}>ran early</span> : null}
                    </span>
                    <span className={r.oSt}>{ORDER_LABEL[status]}</span>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
