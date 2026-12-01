"use client";
// app/racing/schedule.tsx: the Schedule tab. Open windows (set by the organiser) split into
// 1-hour slots; tap a free one, pick who you are, and it's yours. Your bookings are remembered in
// this browser (with a cancel token), so you can cancel them yourself.

import { useEffect, useState, type CSSProperties } from "react";
import s from "./racing.module.css";
import c from "./schedule.module.css";
import type { Competition, Driver } from "./lib/types";

interface Win { id: string; start: number; end: number }
interface Booking { id: string; start: number; end: number; name: string; driver_id: number | null }
interface Sched { windows: Win[]; bookings: Booking[] }

const MINE = "racingBookings"; // localStorage: booking id -> cancel token
const SLOT = 3600;
import { addDays, rigDay as day, rigParts, rigTime as time, rigToUnix, rigTzLabel } from "./lib/rigtime";

function readMine(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(MINE) || "{}"); } catch { return {}; }
}

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Error ${res.status}`);
  return json;
}

export function ScheduleView({ drivers, comps = [] }: { drivers: Driver[]; comps?: Competition[] }) {
  const [sched, setSched] = useState<Sched | null>(null);
  const [mine, setMine] = useState<Record<string, string>>({});
  const [picking, setPicking] = useState<number | null>(null); // slot start being booked
  const [who, setWho] = useState<string>("");
  const [other, setOther] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [weekOffset, setWeekOffset] = useState(0);

  useEffect(() => {
    setMine(readMine());
    // The grid needs room: phones start on the list (either can be picked).
    if (!window.matchMedia("(min-width: 760px)").matches) setView("list");
    setWho(localStorage.getItem("racingMe") || "");
    let alive = true;
    const load = () => fetch("/api/racing/schedule", { cache: "no-store" }).then((r) => r.json()).then((j) => alive && setSched(j)).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  // Practice is for the competition: offer its entrants (anyone else can type their name).
  const now0 = Date.now() / 1000;
  const entrantIds = new Set(comps.filter((c) => !c.attack_end || c.attack_end > now0).flatMap((c) => c.standings.map((r) => r.driver_id)));
  const active = drivers.filter((d) => !d.archived && (!entrantIds.size || entrantIds.has(d.id)))
    .sort((x, y) => (x.nickname || x.name).localeCompare(y.nickname || y.name));
  const nick = (d: Driver) => d.nickname || d.name;

  const doBook = async (start: number) => {
    const d = active.find((x) => String(x.id) === who);
    const name = d ? nick(d) : other.trim();
    setBusy(true); setErr(null);
    try {
      const out = await post("/api/racing/schedule/book", { start, name, driver_id: d && d.id > 0 ? d.id : undefined });
      const next = { ...readMine(), [out.booking.id]: out.token };
      localStorage.setItem(MINE, JSON.stringify(next));
      localStorage.setItem("racingMe", who);
      setMine(next); setSched(out.schedule); setPicking(null);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const doCancel = async (id: string) => {
    if (!confirm("Cancel this booking?")) return;
    setBusy(true); setErr(null);
    try {
      const out = await post("/api/racing/schedule/cancel", { id, token: mine[id] });
      const next = { ...readMine() }; delete next[id];
      localStorage.setItem(MINE, JSON.stringify(next));
      setMine(next); setSched(out.schedule);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const bookForm = (start: number) => (
    <span className={c.form}>
      <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who's driving">
        <option value="">Who are you?</option>
        {active.map((d) => <option key={d.id} value={String(d.id)}>{nick(d)}</option>)}
        <option value="other">Someone else…</option>
      </select>
      {who === "other" && <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Your name" maxLength={24} />}
      <button className={c.book} disabled={busy || !who || (who === "other" && !other.trim())} onClick={() => doBook(start)}>Book</button>
      <button className={c.link} onClick={() => setPicking(null)}>Back</button>
    </span>
  );

  if (!sched) return <div className={`${s.card} ${s.empty}`}>Loading the schedule…</div>;
  const now = Date.now() / 1000;
  // Windows -> hourly slots, grouped by day.
  const days = new Map<string, { start: number; bookings: Booking[] }[]>();
  for (const w of sched.windows) {
    for (let t = w.start; t + SLOT <= w.end; t += SLOT) {
      if (t + SLOT <= now) continue;
      const k = day(w.start); // a late window stays under the day it starts, even past midnight
      if (!days.has(k)) days.set(k, []);
      days.get(k)!.push({ start: t, bookings: sched.bookings.filter((b) => b.start === t) });
    }
  }
  const driverColor = (b: Booking) => drivers.find((d) => d.id === b.driver_id)?.color;

  return (
    <>
      <p className={`${s.small} ${s.muted} ${c.intro}`}>
        Book an hour on the sim for practice. Tap a free slot and pick who you are. Several people can book the same hour (you take turns), and you can see who else is coming. You can cancel your own bookings from this device. Times are the rig&apos;s local time ({rigTzLabel()}).
      </p>
      <div className={c.toolbar}>
        <span className={s.seg}>
          <button className={view === "calendar" ? s.segOn : ""} onClick={() => setView("calendar")}>Calendar</button>
          <button className={view === "list" ? s.segOn : ""} onClick={() => setView("list")}>List</button>
        </span>
      </div>
      {err && <div className={`${s.card} ${c.err}`}>{err}</div>}
      {days.size > 0 && view === "calendar" ? (
        <WeekGrid sched={sched} now={now} weekOffset={weekOffset} setWeekOffset={setWeekOffset} mine={mine}
          picking={picking} setPicking={(t) => { setPicking(t); setErr(null); }} bookForm={bookForm}
          onCancel={doCancel} busy={busy} colorOf={driverColor} />
      ) : !days.size ? (
        <div className={`${s.card} ${s.empty}`}>No practice times open right now. Check back soon.</div>
      ) : (
        [...days.entries()].map(([label, slots]) => (
          <section key={label} className={s.card}>
            <h2 className={s.cardTitle}><span>{label}</span><span className={s.small}>{slots.reduce((n, x) => n + x.bookings.length, 0)} booked</span></h2>
            <ul className={c.slots}>
              {slots.map(({ start, bookings }) => {
                const isMine = bookings.some((b) => mine[b.id]);
                return (
                  <li key={start} className={`${c.slot} ${bookings.length ? c.taken : c.free} ${isMine ? c.mine : ""}`}>
                    <span className={`${c.time} ${s.num}`}>{time(start)}–{time(start + SLOT)}</span>
                    {bookings.map((b) => (
                      <span key={b.id} className={c.who} style={{ "--c": driverColor(b) ?? "var(--muted)" } as CSSProperties}>
                        <i className={c.dot} /> {b.name}
                        {mine[b.id] && <button className={c.link} disabled={busy} onClick={() => doCancel(b.id)}>Cancel</button>}
                      </span>
                    ))}
                    {picking === start ? (
                      bookForm(start)
                    ) : (
                      <button className={c.open} onClick={() => { setPicking(start); setErr(null); }}>{bookings.length ? "+ join" : "Open · book it"}</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </>
  );
}

// -- the week grid --------------------------------------------------------------------------

function WeekGrid({ sched, now, weekOffset, setWeekOffset, mine, picking, setPicking, bookForm, onCancel, busy, colorOf }: {
  sched: Sched; now: number; weekOffset: number; setWeekOffset: (n: number) => void; mine: Record<string, string>;
  picking: number | null; setPicking: (t: number | null) => void; bookForm: (start: number) => React.ReactNode;
  onCancel: (id: string) => void; busy: boolean; colorOf: (b: Booking) => string | undefined;
}) {
  // Every open hour (on the rig's clock), keyed "YYYY-MM-DD|hour". Late windows past midnight
  // stay under the evening they start in.
  const cells = new Map<string, number>();
  const openDates = new Set<string>();
  for (const w of sched.windows) {
    const base = rigParts(w.start).date;
    for (let t = w.start; t + SLOT <= w.end; t += SLOT) {
      const p = rigParts(t);
      const hour = p.date === base ? p.hour : p.hour + 24;
      cells.set(`${base}|${hour}`, t);
      openDates.add(base);
    }
  }
  const mondayOf = (date: string) => addDays(date, -rigParts(rigToUnix(date, "12:00")).weekday);
  const weeks = [...new Set([...openDates].map(mondayOf))].sort();
  const thisWeek = mondayOf(rigParts(now).date);
  const firstIdx = Math.max(0, weeks.findIndex((w) => w >= thisWeek));
  const idx = Math.min(weeks.length - 1, Math.max(0, firstIdx + weekOffset));
  const monday = weeks[idx];
  const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const hours = [...cells.keys()].filter((k) => dates.includes(k.split("|")[0])).map((k) => Number(k.split("|")[1]));
  const lo = Math.min(...hours), hi = Math.max(...hours);
  const rows = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const byStart = new Map<number, Booking[]>();
  for (const b of sched.bookings) byStart.set(b.start, [...(byStart.get(b.start) ?? []), b]);
  const label = (d: string) => {
    const at = new Date(rigToUnix(d, "12:00") * 1000);
    const wd = at.toLocaleDateString("en-US", { timeZone: "America/Denver", weekday: "short" });
    return `${wd} ${Number(d.slice(8))}`;
  };
  const hourLabel = (h: number) => { const x = h % 24; return `${x % 12 || 12}${x < 12 ? "am" : "pm"}`; };
  const month = new Date(rigToUnix(monday, "12:00") * 1000).toLocaleDateString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric" });
  const today = rigParts(now).date;
  const past = (t: number) => t + SLOT <= now;
  const picked = picking != null ? byStart.get(picking) ?? [] : [];

  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}>
        <span>Week of {month}</span>
        <span className={c.weekNav}>
          <button className={c.link} disabled={idx <= 0} onClick={() => setWeekOffset(idx - 1 - firstIdx)}>‹ Prev</button>
          <button className={c.link} disabled={idx >= weeks.length - 1} onClick={() => setWeekOffset(idx + 1 - firstIdx)}>Next ›</button>
        </span>
      </h2>
      <div className={c.gridWrap}>
        <div className={c.grid} style={{ gridTemplateColumns: `3.2em repeat(7, minmax(0, 1fr))` }}>
          <div />
          {dates.map((d) => <div key={d} className={`${c.dayHead} ${d === today ? c.today : ""} ${openDates.has(d) ? "" : c.closedHead}`}>{label(d)}</div>)}
          {rows.map((h) => (
            <div key={h} className={c.rowContents}>
              <div className={`${c.hourLabel} ${s.num}`}>{hourLabel(h)}</div>
              {dates.map((d) => {
                const t = cells.get(`${d}|${h}`);
                if (t == null) return <div key={d} className={c.closed} />;
                const bs = byStart.get(t) ?? [];
                const past = t + SLOT <= now;
                const isMine = bs.some((b) => mine[b.id]);
                const sel = picking === t;
                if (bs.length) return (
                  <button key={d} className={`${c.cell} ${c.cellTaken} ${isMine ? c.cellMine : ""} ${sel ? c.cellSel : ""}`}
                    style={{ "--c": colorOf(bs[0]) ?? "var(--muted)" } as CSSProperties}
                    onClick={() => setPicking(sel ? null : t)} title={`${bs.map((b) => b.name).join(", ")} · ${time(t)}`}>
                    <span className={c.cellName}>{bs[0].name}</span>
                    {bs.length > 1 && <span className={c.cellMore}>+{bs.length - 1}</span>}
                  </button>
                );
                return (
                  <button key={d} className={`${c.cell} ${past ? c.cellPast : c.cellFree} ${sel ? c.cellSel : ""}`} disabled={past}
                    onClick={() => setPicking(sel ? null : t)} title={past ? "Passed" : `Book ${time(t)}`}>
                    {!past && <span className={c.cellOpen}>open</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {picking != null && (
        <div className={c.panel}>
          <b>{day(picking)}, {time(picking)}–{time(picking + SLOT)}</b>
          {picked.length > 0 && (
            <span className={c.form}>
              <span>Coming: {picked.map((b, i) => (
                <span key={b.id}>{i ? ", " : ""}<b>{b.name}</b>
                  {mine[b.id] && <button className={c.link} disabled={busy} onClick={() => onCancel(b.id)}>cancel mine</button>}
                </span>
              ))}</span>
            </span>
          )}
          {!past(picking) && bookForm(picking)}
        </div>
      )}
    </section>
  );
}
