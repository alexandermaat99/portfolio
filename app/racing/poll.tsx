"use client";

// "Up for another cup?" (top of the Compete tab): pick your name, say if you're in, and which track. One vote per
// driver; this browser keeps a token so it can change its own vote (lib/poll.ts). Results update for everyone.

import { useEffect, useState, type CSSProperties } from "react";
import s from "./racing.module.css";
import p from "./poll.module.css";
import type { Driver } from "./lib/types";
import { Avatar, nick } from "./visuals";

interface Option { key: string; label: string }
interface Vote { driver_id: number; interest: string; tracks: string[]; other: string | null; at: number }
interface PollData { poll: { id: string; question: string; interest: Option[]; tracks: Option[] }; votes: Vote[];
  feedback?: { driver_id: number; feedback: string; at: number }[] } // feedback: only for the organiser

const tokensKey = (id: string) => `racingPoll:${id}`;
const loadTokens = (id: string): Record<string, string> => {
  try { return JSON.parse(localStorage.getItem(tokensKey(id)) || "{}"); } catch { return {}; }
};

export function NextCupPoll({ drivers }: { drivers: Driver[] }) {
  const [data, setData] = useState<PollData | null>(null);
  const [me, setMe] = useState<number | null>(null);
  const [interest, setInterest] = useState<string | null>(null);
  const [picks, setPicks] = useState<string[]>([]);
  const [other, setOther] = useState("");
  const [feedback, setFeedback] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tokens, setTokens] = useState<Record<string, string>>({});

  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/racing/poll", { cache: "no-store" }).then((r) => r.json())
      .then((j: PollData) => alive && setData(j)).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  useEffect(() => {
    if (!data) return;
    const tk = loadTokens(data.poll.id);
    setTokens(tk);
    const mine = Object.keys(tk).map(Number).find((id) => data.votes.some((v) => v.driver_id === id));
    const remembered = Number(localStorage.getItem("racingMe")) || null;
    setMe((cur) => cur ?? mine ?? remembered);
  }, [data]);

  if (!data) return null;
  const { poll, votes } = data;
  const byId = (id: number) => drivers.find((d) => d.id === id);
  const people = drivers.filter((d) => d.id > 0 && !d.archived).sort((a, b) => nick(a).localeCompare(nick(b)));
  const myVote = me != null ? votes.find((v) => v.driver_id === me) : undefined;
  const canChange = me != null && !!tokens[String(me)];
  const showForm = editing || !myVote || !canChange;
  const label = (opts: Option[], k: string | null) => opts.find((o) => o.key === k)?.label ?? "";

  const startEdit = () => {
    setInterest(myVote?.interest ?? null);
    setPicks(myVote?.tracks ?? []);
    setOther(myVote?.other ?? "");
    setEditing(true);
  };
  const submit = async () => {
    if (me == null) return setError("Pick your name");
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/racing/poll", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ driver_id: me, interest, tracks: interest === "no" ? [] : picks, other, feedback, token: tokens[String(me)] ?? null }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Couldn't save that");
      const next = { ...loadTokens(poll.id), [String(me)]: j.token };
      localStorage.setItem(tokensKey(poll.id), JSON.stringify(next));
      localStorage.setItem("racingMe", String(me));
      setTokens(next);
      setData({ poll, votes: j.votes, feedback: j.feedback });
      setEditing(false);
      setFeedback("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that");
    } finally {
      setBusy(false);
    }
  };

  // results
  const inCount = (k: string) => votes.filter((v) => v.interest === k);
  const keen = votes.filter((v) => v.interest !== "no");
  const trackVotes = poll.tracks.map((t) => ({ ...t, who: keen.filter((v) => v.tracks.includes(t.key)) }))
    .sort((a, b) => b.who.length - a.who.length || poll.tracks.indexOf(a) - poll.tracks.indexOf(b));
  const toggle = (k: string) => setPicks((cur) =>
    k === "any" ? (cur.includes("any") ? [] : ["any"])
      : cur.includes(k) ? cur.filter((x) => x !== k) : [...cur.filter((x) => x !== "any"), k]);
  const taken = me != null && votes.some((v) => v.driver_id === me) && !canChange;

  return (
    <section className={`${s.card} ${p.card}`}>
      <h2 className={s.cardTitle}><span>Next cup</span><span className={s.small}>{votes.length} vote{votes.length === 1 ? "" : "s"}</span></h2>
      <h3 className={p.question}>{poll.question}</h3>

      {showForm ? (
        <div className={p.form}>
          <label className={p.field}>
            <span className={p.label}>Your name</span>
            <select value={me ?? ""} onChange={(e) => { setMe(e.target.value ? Number(e.target.value) : null); setError(null); setEditing(false); }}>
              <option value="">Pick your name…</option>
              {people.map((d) => (
                <option key={d.id} value={d.id}>{nick(d)}{d.nickname && d.name !== d.nickname ? ` (${d.name})` : ""}{votes.some((v) => v.driver_id === d.id) ? " · voted" : ""}</option>
              ))}
            </select>
          </label>
          {taken ? (
            <p className={p.note}>{nick(byId(me!))} has already voted. Only the device they voted from can change it. Not you? Ask Alex.</p>
          ) : (
            <>
              <div className={p.field}>
                <span className={p.label}>Are you in?</span>
                <div className={p.choices}>
                  {poll.interest.map((o) => (
                    <button key={o.key} type="button" className={`${p.choice} ${interest === o.key ? p.on : ""}`} onClick={() => setInterest(o.key)}>{o.label}</button>
                  ))}
                </div>
              </div>
              {interest && interest !== "no" && (
                <div className={p.field}>
                  <span className={p.label}>Which tracks? Pick as many as you like</span>
                  <div className={p.choices}>
                    {poll.tracks.map((o) => (
                      <button key={o.key} type="button" aria-pressed={picks.includes(o.key)} className={`${p.choice} ${picks.includes(o.key) ? p.on : ""}`}
                        onClick={() => toggle(o.key)}>{picks.includes(o.key) ? "✓ " : ""}{o.label}</button>
                    ))}
                  </div>
                  {picks.includes("other") && (
                    <input className={p.other} value={other} maxLength={40} placeholder="Which one?" onChange={(e) => setOther(e.target.value)} autoFocus />
                  )}
                </div>
              )}
              {interest && (
                <label className={p.field}>
                  <span className={p.label}>Feedback on the last cup? Optional · only Alex sees it</span>
                  <textarea className={p.feedback} value={feedback} maxLength={600} rows={3}
                    placeholder={myVote ? "Leave empty to keep what you wrote before" : "What worked, what didn't, what you'd change…"}
                    onChange={(e) => setFeedback(e.target.value)} />
                </label>
              )}
              <div className={p.actions}>
                <button type="button" className={p.submit} disabled={busy || me == null || !interest || (interest !== "no" && (!picks.length || (picks.includes("other") && !other.trim())))}
                  onClick={submit}>{busy ? "Saving…" : myVote ? "Change my vote" : "Vote"}</button>
                {editing && <button type="button" className={p.cancel} onClick={() => setEditing(false)}>Cancel</button>}
                {error && <span className={p.error}>{error}</span>}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={p.mine}>
          <span>You voted as <b>{nick(byId(me!))}</b>: <b>{label(poll.interest, myVote!.interest)}</b>
            {myVote!.tracks.length ? <> · {myVote!.tracks.map((k) => (k === "other" ? myVote!.other : label(poll.tracks, k))).join(", ")}</> : null}</span>
          <button type="button" className={p.cancel} onClick={startEdit}>Change</button>
        </div>
      )}

      {data.feedback && data.feedback.length > 0 && (
        <div className={p.inbox}>
          <span className={p.label}>Feedback · only you see this ({data.feedback.length})</span>
          {data.feedback.map((f) => (
            <div key={f.driver_id} className={p.fb}>
              <span className={p.fbWho}><Avatar driver={byId(f.driver_id)} size="xs" /><b>{nick(byId(f.driver_id))}</b></span>
              <p>{f.feedback}</p>
            </div>
          ))}
        </div>
      )}

      {votes.length > 0 && (
        <div className={p.results}>
          <div>
            <span className={p.label}>Who&apos;s in</span>
            {poll.interest.map((o) => {
              const who = inCount(o.key);
              return (
                <div key={o.key} className={p.row}>
                  <span className={p.rowLabel}>{o.label}</span>
                  <span className={p.track}><span className={`${p.bar} ${p[`bar_${o.key}`] ?? ""}`} style={{ width: `${(who.length / Math.max(1, votes.length)) * 100}%` }} /></span>
                  <span className={`${p.count} ${s.num}`}>{who.length}</span>
                  <Faces who={who} byId={byId} />
                </div>
              );
            })}
          </div>
          {keen.length > 0 && (
            <div>
              <span className={p.label}>Tracks · votes from the {keen.length} who are in or maybe</span>
              {trackVotes.filter((t) => t.who.length).map((t) => (
                <div key={t.key} className={p.row}>
                  <span className={p.rowLabel}>{t.label}</span>
                  <span className={p.track}><span className={p.bar} style={{ width: `${(t.who.length / Math.max(1, keen.length)) * 100}%` }} /></span>
                  <span className={`${p.count} ${s.num}`}>{t.who.length}</span>
                  <Faces who={t.who} byId={byId} others={t.key === "other"} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function Faces({ who, byId, others = false }: { who: Vote[]; byId: (id: number) => Driver | undefined; others?: boolean }) {
  return (
    <span className={p.faces}>
      {who.map((v) => {
        const d = byId(v.driver_id);
        return (
          <span key={v.driver_id} className={p.face} title={`${nick(d)}${others && v.other ? `: ${v.other}` : ""}`} style={{ "--c": d?.color } as CSSProperties}>
            <Avatar driver={d} size="xs" />{others && v.other ? <span className={p.otherName}>{v.other}</span> : null}
          </span>
        );
      })}
    </span>
  );
}
