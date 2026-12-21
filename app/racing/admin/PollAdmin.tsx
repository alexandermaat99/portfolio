// app/racing/admin/PollAdmin.tsx: the "Up for another cup?" results, plus the private feedback (organiser only).
// Rendered on the server from lib/poll.ts; feedback is never sent to the public poll API.

import s from "../racing.module.css";
import a from "./admin.module.css";
import { POLL, type PublicVote } from "../lib/poll";
import { rigWhen } from "../lib/rigtime";

export interface PollAdminData {
  votes: PublicVote[];
  feedback: { driver_id: number; feedback: string; at: number }[];
}

const label = (opts: readonly { key: string; label: string }[], k: string) => opts.find((o) => o.key === k)?.label ?? k;

export default function PollAdmin({ poll, names }: { poll: PollAdminData; names: Record<number, string> }) {
  const who = (id: number) => names[id] ?? `Driver ${id}`;
  const { votes, feedback } = poll;
  const tracks = POLL.tracks
    .map((t) => ({ ...t, n: votes.filter((v) => v.interest !== "no" && v.tracks.includes(t.key)).length }))
    .filter((t) => t.n > 0)
    .sort((x, y) => y.n - x.n);
  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}>
        <span>Next cup poll</span>
        <span className={s.small}>{votes.length} vote{votes.length === 1 ? "" : "s"}</span>
      </h2>

      <h3 className={s.small}>Feedback <span className={s.muted}>· private, only shows here ({feedback.length})</span></h3>
      {feedback.length ? (
        <ul className={a.list}>
          {feedback.map((f) => (
            <li key={f.driver_id} className={a.row} style={{ display: "block" }}>
              <b>{who(f.driver_id)}</b> <span className={`${s.muted} ${s.small}`}>{rigWhen(f.at)}</span>
              <div style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{f.feedback}</div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.muted}>No feedback yet.</p>
      )}

      <h3 className={s.small} style={{ marginTop: 18 }}>Votes</h3>
      {votes.length ? (
        <>
          <p className={s.small}>
            {POLL.interest.map((o) => `${o.label}: ${votes.filter((v) => v.interest === o.key).length}`).join(" · ")}
            {tracks.length ? <><br />{tracks.map((t) => `${t.label} ${t.n}`).join(" · ")}</> : null}
          </p>
          <ul className={a.list}>
            {votes.map((v) => (
              <li key={v.driver_id} className={a.row}>
                <b>{who(v.driver_id)}</b>
                <span>{label(POLL.interest, v.interest)}</span>
                <span className={s.muted}>{v.tracks.map((k) => (k === "other" ? v.other || "Other" : label(POLL.tracks, k))).join(", ")}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className={s.muted}>No votes yet.</p>
      )}
    </section>
  );
}
