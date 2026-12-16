"use client";
// app/racing/schedule.tsx: the Schedule tab. Open windows (set by the organiser) split into
// 1-hour slots; tap one, pick who's coming (one person or a group), and book. Each booking's
// cancel token is remembered in this browser, and emailed to the person (with a cancel link),
// so they can cancel from anywhere. The organiser (admin cookie) can remove any booking.

import { useEffect, useState, type CSSProperties } from "react";
import s from "./racing.module.css";
import c from "./schedule.module.css";
import type { Competition, Driver } from "./lib/types";

interface Win { id: string; start: number; end: number }
interface Booking { id: string; start: number; end: number; name: string; driver_id: number | null }
interface Sched { windows: Win[]; bookings: Booking[]; admin?: boolean }
interface Guest { name: string; email: string }
/** A competition's hot lap: shown on the schedule as race time (not bookable). */
interface Race { start: number; end: number; name: string }

/** Upcoming hot laps of the competitions (the time attack is race time, so practice can't be booked over it). */
function racesOf(comps: Competition[], now: number): Race[] {
  return comps.filter((x) => !(x as { archived?: unknown }).archived && x.attack_start && x.attack_end && x.attack_end > now)
    .map((x) => ({ start: x.attack_start as number, end: x.attack_end as number, name: x.name }))
    .sort((a, z) => a.start - z.start);
}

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
  const [who, setWho] = useState<Set<number>>(new Set()); // drivers ticked for this booking
  const [guests, setGuests] = useState<Guest[]>([]); // anyone else, by name (+ email for a confirmation)
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const [weekOffset, setWeekOffset] = useState(0);

  useEffect(() => {
    setMine(readMine());
    // The grid needs room: phones and tablets (touch, or a narrow window) start on the list.
    // Touch counts too, so a phone in landscape or "desktop site" mode still gets the list.
    if (window.matchMedia("(max-width: 759px), (pointer: coarse)").matches) setView("list");
    const me = Number(localStorage.getItem("racingMe"));
    if (me > 0) setWho(new Set([me]));
    // Opened from the cancel link in a confirmation email: this browser can now cancel that booking.
    const q = new URLSearchParams(window.location.search);
    const cid = q.get("cancel"), tok = q.get("token");
    if (cid && tok) {
      const next = { ...readMine(), [cid]: tok };
      localStorage.setItem(MINE, JSON.stringify(next));
      setMine(next);
      setNote("Your booking is marked below: tap Cancel next to your name to free the slot.");
      window.history.replaceState(null, "", window.location.pathname);
    }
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

  const toggle = (id: number) => setWho((w) => { const n = new Set(w); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const resetForm = () => { setGuests([]); setPicking(null); };

  const doBook = async (start: number) => {
    const people = [
      ...active.filter((d) => who.has(d.id)).map((d) => ({ name: nick(d), driver_id: d.id > 0 ? d.id : undefined })),
      ...guests.filter((g) => g.name.trim()).map((g) => ({ name: g.name.trim(), email: g.email.trim() || undefined })),
    ];
    if (!people.length) return setErr("Pick who's coming");
    setBusy(true); setErr(null); setNote(null);
    try {
      const out = await post("/api/racing/schedule/book", { start, people });
      const next = { ...readMine() };
      for (const b of out.bookings as { booking: Booking; token: string; emailed: boolean }[]) next[b.booking.id] = b.token;
      localStorage.setItem(MINE, JSON.stringify(next));
      if (who.size === 1) localStorage.setItem("racingMe", String([...who][0]));
      const emailed = (out.bookings as { booking: Booking; emailed: boolean }[]).filter((b) => b.emailed).map((b) => b.booking.name);
      setNote([
        `Booked ${(out.bookings as unknown[]).length === 1 ? "" : `${(out.bookings as unknown[]).length} people `}for ${day(start)}, ${time(start)}.`,
        emailed.length ? `Confirmation sent to ${emailed.join(", ")}.` : "",
        out.errors?.length ? `Not booked: ${out.errors.join(" · ")}` : "",
      ].filter(Boolean).join(" "));
      setMine(next); setSched(out.schedule); resetForm();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const doCancel = async (b: Booking) => {
    const own = !!mine[b.id];
    if (!confirm(own ? "Cancel this booking?" : `Remove ${b.name}'s ${time(b.start)} slot? They'll get an email if we have their address.`)) return;
    setBusy(true); setErr(null);
    try {
      const out = await post("/api/racing/schedule/cancel", { id: b.id, token: mine[b.id] });
      const next = { ...readMine() }; delete next[b.id];
      localStorage.setItem(MINE, JSON.stringify(next));
      setMine(next); setSched(out.schedule);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  // Your own bookings (this browser) can be cancelled; the organiser can remove anyone's.
  const cancelBtn = (b: Booking, label = "Cancel") => (mine[b.id] || sched?.admin) ? (
    <button className={c.cancel} disabled={busy} onClick={() => doCancel(b)}>{mine[b.id] ? label : "Remove"}</button>
  ) : null;

  const bookForm = (start: number) => {
    const already = new Set((sched?.bookings ?? []).filter((b) => b.start === start).map((b) => b.driver_id));
    const choices = active.filter((d) => !already.has(d.id));
    const count = [...who].filter((id) => choices.some((d) => d.id === id)).length + guests.filter((g) => g.name.trim()).length;
    return (
      <div className={c.groupForm}>
        <div className={c.pickLabel}>Who&apos;s coming? <span className={s.muted}>pick everyone in your group</span></div>
        <div className={c.chips}>
          {choices.map((d) => (
            <button key={d.id} type="button" className={`${c.chip} ${who.has(d.id) ? c.chipOn : ""}`} aria-pressed={who.has(d.id)}
              style={{ "--c": d.color } as CSSProperties} onClick={() => toggle(d.id)}>
              <i className={c.dot} /> {nick(d)}
            </button>
          ))}
        </div>
        {guests.map((g, i) => (
          <div key={i} className={c.guest}>
            <input value={g.name} placeholder="Name" maxLength={24} aria-label="Guest name"
              onChange={(e) => setGuests((gs) => gs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <input value={g.email} placeholder="Email for a confirmation (optional)" type="email" maxLength={120} aria-label="Guest email"
              onChange={(e) => setGuests((gs) => gs.map((x, j) => (j === i ? { ...x, email: e.target.value } : x)))} />
            <button className={c.link} onClick={() => setGuests((gs) => gs.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <span className={c.form}>
          {guests.length < 6 && <button type="button" className={c.link} onClick={() => setGuests((gs) => [...gs, { name: "", email: "" }])}>+ Someone else</button>}
          <button className={c.book} disabled={busy || !count} onClick={() => doBook(start)}>{count > 1 ? `Book ${count} people` : "Book"}</button>
          <button className={c.link} onClick={resetForm}>Back</button>
        </span>
      </div>
    );
  };

  if (!sched) return <div className={`${s.card} ${s.empty}`}>Loading the schedule…</div>;
  const now = Date.now() / 1000;
  const races = racesOf(comps, now);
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
  // Race days show up even when no practice is open that day.
  const raceDays = new Map<string, Race[]>();
  for (const r of races) raceDays.set(day(r.start), [...(raceDays.get(day(r.start)) ?? []), r]);
  const firstAt = (label: string) => Math.min(days.get(label)?.[0]?.start ?? Infinity, raceDays.get(label)?.[0]?.start ?? Infinity);
  const dayLabels = [...new Set([...days.keys(), ...raceDays.keys()])].sort((a, z) => firstAt(a) - firstAt(z));
  // A booking made under a typed name (or before a new driver reached the PC) has no driver id:
  // match it to the driver by nickname or name so it still gets their color.
  const lower = (x: string | null | undefined) => (x ?? "").trim().toLowerCase();
  const driverOf = (b: Booking) => drivers.find((d) => d.id === b.driver_id)
    ?? drivers.find((d) => !d.archived && (lower(d.nickname) === lower(b.name) || lower(d.name) === lower(b.name)));
  const driverColor = (b: Booking) => driverOf(b)?.color;

  return (
    <>
      <p className={`${s.small} ${s.muted} ${c.intro}`}>
        Book an hour on the sim for practice. Tap a slot and pick who&apos;s coming: just you, or your whole group (several people can share an hour and take turns). Everyone with an email on file gets a confirmation with a calendar invite and a cancel link. Times are the rig&apos;s local time ({rigTzLabel()}).
      </p>
      <div className={c.toolbar}>
        <span className={s.seg}>
          <button className={view === "calendar" ? s.segOn : ""} onClick={() => setView("calendar")}>Calendar</button>
          <button className={view === "list" ? s.segOn : ""} onClick={() => setView("list")}>List</button>
        </span>
      </div>
      {err && <div className={`${s.card} ${c.err}`}>{err}</div>}
      {note && <div className={`${s.card} ${c.note}`}>{note} <button className={c.link} onClick={() => setNote(null)}>OK</button></div>}
      {dayLabels.length > 0 && view === "calendar" ? (
        <WeekGrid sched={sched} races={races} now={now} weekOffset={weekOffset} setWeekOffset={setWeekOffset} mine={mine}
          picking={picking} setPicking={(t) => { setPicking(t); setErr(null); }} bookForm={bookForm}
          cancelBtn={cancelBtn} colorOf={driverColor} />
      ) : !dayLabels.length ? (
        <div className={`${s.card} ${s.empty}`}>No practice times open right now. Check back soon.</div>
      ) : (
        dayLabels.map((label) => { const slots = days.get(label) ?? []; return (
          <section key={label} className={s.card}>
            <h2 className={s.cardTitle}><span>{label}</span><span className={s.small}>{slots.reduce((n, x) => n + x.bookings.length, 0)} booked</span></h2>
            <ul className={c.slots}>
              {[...slots.map((x) => ({ at: x.start, slot: x })), ...(raceDays.get(label) ?? []).map((r) => ({ at: r.start, race: r }))]
                .sort((a, z) => a.at - z.at).map((row) => {
                if ("race" in row && row.race) return (
                  <li key={`race-${row.at}`} className={`${c.slot} ${c.raceRow}`}>
                    <span className={`${c.time} ${s.num}`}>{time(row.race.start)}–{time(row.race.end)}</span>
                    <span className={c.raceTag}>Race</span>
                    <span><b>{row.race.name}</b> <span className={s.muted}>hot lap · no practice bookings</span></span>
                  </li>
                );
                const { start, bookings } = (row as { slot: { start: number; bookings: Booking[] } }).slot;
                const isMine = bookings.some((b) => mine[b.id]);
                return (
                  <li key={start} className={`${c.slot} ${bookings.length ? c.taken : c.free} ${isMine ? c.mine : ""}`}>
                    <span className={`${c.time} ${s.num}`}>{time(start)}–{time(start + SLOT)}</span>
                    {bookings.map((b) => (
                      <span key={b.id} className={c.who} style={{ "--c": driverColor(b) ?? "var(--muted)" } as CSSProperties}>
                        <i className={c.dot} /> {b.name}
                        {cancelBtn(b)}
                      </span>
                    ))}
                    {picking === start ? (
                      bookForm(start)
                    ) : (
                      <button className={c.open} onClick={() => { setPicking(start); setErr(null); }}>{bookings.length ? "+ Add people" : "Open · book it"}</button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ); })
      )}
    </>
  );
}

// -- the week grid --------------------------------------------------------------------------

function WeekGrid({ sched, races, now, weekOffset, setWeekOffset, mine, picking, setPicking, bookForm, cancelBtn, colorOf }: {
  sched: Sched; races: Race[]; now: number; weekOffset: number; setWeekOffset: (n: number) => void; mine: Record<string, string>;
  picking: number | null; setPicking: (t: number | null) => void; bookForm: (start: number) => React.ReactNode;
  cancelBtn: (b: Booking, label?: string) => React.ReactNode; colorOf: (b: Booking) => string | undefined;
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
  // Race hours (a competition's hot lap), keyed the same way: shown as race time, never bookable.
  const raceCells = new Map<string, { race: Race; first: boolean }>();
  for (const r of races) {
    const base = rigParts(r.start).date;
    for (let t = r.start - (r.start % SLOT); t < r.end; t += SLOT) { // (the rig's timezone is whole hours off UTC)
      const p = rigParts(t);
      raceCells.set(`${base}|${p.date === base ? p.hour : p.hour + 24}`, { race: r, first: t <= r.start });
    }
    openDates.add(base);
  }
  const mondayOf = (date: string) => addDays(date, -rigParts(rigToUnix(date, "12:00")).weekday);
  const weeks = [...new Set([...openDates].map(mondayOf))].sort();
  const thisWeek = mondayOf(rigParts(now).date);
  const firstIdx = Math.max(0, weeks.findIndex((w) => w >= thisWeek));
  const idx = Math.min(weeks.length - 1, Math.max(0, firstIdx + weekOffset));
  const monday = weeks[idx];
  const dates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const hours = [...cells.keys(), ...raceCells.keys()].filter((k) => dates.includes(k.split("|")[0])).map((k) => Number(k.split("|")[1]));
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
                const rc = raceCells.get(`${d}|${h}`);
                if (rc) return (
                  <div key={d} className={`${c.cell} ${c.cellRace}`} title={`${rc.race.name} hot lap · ${time(rc.race.start)}–${time(rc.race.end)}`}>
                    <span className={c.cellRaceName}>{rc.first ? "Race" : ""}</span>
                  </div>
                );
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
                  {cancelBtn(b, "Cancel mine")}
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
