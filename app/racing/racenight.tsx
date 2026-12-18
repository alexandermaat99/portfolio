"use client";

// Race night, live, for anyone following on their phone: who's on their shots, who's next, and the hot-lap board as
// the TV at the rig shows it (SimStats hotlaps.py decides: the leader's time stays LOCKED until the last driver is
// done, early runners stay sealed until their turn). Shown at the top of Compete while the hot lap is open, and the
// final result for a day after.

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

function Shots({ used, total }: { used: number; total: number | null }) {
  if (!total) return null;
  return (
    <span className={r.shots} aria-label={`${Math.min(used, total)} of ${total} shots used`}>
      {Array.from({ length: total }, (_, i) => <i key={i} className={i < used ? r.shotUsed : ""} />)}
    </span>
  );
}

export function RaceNightCard({ rn, drivers, live, isLive }: {
  rn: RaceNight; drivers: Driver[]; live: RacingLive | null; isLive: boolean;
}) {
  const byId = (id: number | null | undefined) => drivers.find((d) => d.id === id);
  const order = (status: string) => rn.order.filter((o) => o.status === status);
  const running = rn.phase === "attack" && !rn.final;
  const onTrackId = isLive && live?.car?.on_track ? live.current_driver_id : null;
  // Who's in the car: the driver at the wheel if they're in the run order, else whoever's up.
  const nowId = onTrackId != null && rn.order.some((o) => o.driver_id === onTrackId) ? onTrackId : rn.current;
  const now = byId(nowId);
  const nowRow = rn.order.find((o) => o.driver_id === nowId);
  const next = order("next")[0] ?? order("waiting").find((o) => o.driver_id !== nowId);
  const waiting = rn.order.filter((o) => (o.status === "waiting" || o.status === "next") && o.driver_id !== nowId);
  const winner = rn.final ? rn.leaderboard.find((x) => x.pos === 1) : undefined;
  const winnerD = byId(winner?.driver_id);

  return (
    <section className={`${s.card} ${r.card}`}>
      <h2 className={s.cardTitle}>
        <span>Race night</span>
        <span className={r.state}>
          {running ? <><span className={`${s.dot} ${s.dotLive}`} /> Live</> : rn.final ? "Final" : rn.phase === "paused" ? "⏸ Paused" : "Hot lap closed"}
        </span>
      </h2>

      {winner && winnerD ? (
        <div className={r.winner} style={{ "--c": winnerD.color } as CSSProperties}>
          <Avatar driver={winnerD} size="lg" />
          <div className={r.winnerText}>
            <span className={r.label}>Winner · {rn.name}</span>
            <DriverName driver={winnerD} size="lg" />
          </div>
          <span className={`${r.winnerTime} ${s.num}`}>{fmtLap(winner.best)}</span>
        </div>
      ) : running ? (
        <div className={r.nowRow}>
          <div className={r.now} style={{ "--c": now?.color ?? "var(--line)" } as CSSProperties}>
            <span className={r.label}>{now && onTrackId === nowId ? "On track" : "Up now"}</span>
            {now ? (
              <div className={r.who}>
                <Avatar driver={now} size="md" />
                <div className={r.whoText}>
                  <b>{nick(now)}</b>
                  {nowRow && <span className={s.muted}>{nowRow.shots_used} of {nowRow.shots ?? "?"} shots used</span>}
                </div>
              </div>
            ) : <span className={s.muted}>Waiting for the next driver</span>}
          </div>
          {next && byId(next.driver_id) && (
            <div className={r.next}>
              <span className={r.label}>Up next</span>
              <div className={r.who}>
                <Avatar driver={byId(next.driver_id)} size="sm" />
                <b>{nick(byId(next.driver_id))}</b>
              </div>
            </div>
          )}
        </div>
      ) : null}

      <ol className={r.board}>
        {rn.leaderboard.length === 0 && <li className={r.empty}>Times show up here as people drive.</li>}
        {rn.leaderboard.map((x) => {
          const d = byId(x.driver_id);
          return (
            <li key={x.driver_id} className={`${r.row} ${x.pos === 1 ? r.p1 : ""} ${x.driver_id === onTrackId ? r.driving : ""}`}
              style={{ "--c": d?.color ?? "var(--line)" } as CSSProperties}>
              <span className={`${r.pos} ${s.num}`}>{x.pos ?? "–"}</span>
              <Avatar driver={d} size="sm" />
              <span className={r.name}>
                <b>{d ? nick(d) : "?"}</b>
                {x.early && <span className={r.tag}>ran early</span>}
              </span>
              <Shots used={x.shots_used} total={x.shots} />
              <span className={`${r.time} ${s.num}`}>
                {x.locked ? <span className={r.lock}>🔒 Locked</span>
                  : x.best != null ? fmtLap(x.best)
                  : <span className={s.muted}>{x.dnf ? "DNF" : "no clean lap"}</span>}
              </span>
            </li>
          );
        })}
      </ol>

      {running && waiting.length > 0 && (
        <div className={r.queue}>
          <span className={r.label}>Still to drive · {waiting.length}</span>
          <div className={r.chips}>
            {waiting.map((o) => {
              const d = byId(o.driver_id);
              return d ? (
                <span key={o.driver_id} className={r.chip}>
                  <Avatar driver={d} size="xs" />{nick(d)}{o.sealed && <span title="Ran early: revealed when their turn comes"> 🔒</span>}
                </span>
              ) : null;
            })}
          </div>
        </div>
      )}

      <p className={r.note}>
        {rn.final
          ? "Every time is revealed. Thanks for following along!"
          : "🔒 The leader's time stays hidden until the last driver is done. Everyone else's shows straight away. Updates live."}
      </p>
    </section>
  );
}
