// app/racing/lib/schedule.ts: booking practice time on the sim (one rig, one driver at a time).
// The organiser opens windows on the admin page ("Tue 6-10pm"); anyone with the link books a free
// 1-hour slot inside a window under their name. Several people can share an hour; they see each other. Lives entirely on the website (Upstash); the sim PC isn't involved.

import { randomBytes, randomUUID, timingSafeEqual } from "crypto";
import { hashAll, hashDel, hashSet } from "./store";
import { rigParts, rigToUnix } from "./rigtime";

export const SLOT = 3600; // seconds
const WINDOWS = "racing:sched:windows"; // id -> Window
const BOOKINGS = "racing:sched:bookings"; // id -> Booking (with its cancel token)
const SLOTS = "racing:sched:slots"; // slot start (unix s) -> booking id

export interface Window { id: string; start: number; end: number }
// token (to cancel) and email (for the confirmation) are private: they never leave the server.
export interface Booking { id: string; start: number; end: number; name: string; driver_id: number | null; created_at: number; token?: string; email?: string | null; reminded_at?: number }
export type PublicBooking = Omit<Booking, "token" | "email" | "reminded_at">;
const pub = ({ token: _t, email: _e, reminded_at: _r, ...rest }: Booking): PublicBooking => { void _t; void _e; void _r; return rest; };

export const REMIND_AT = "09:00"; // reminder emails go out at 9am (rig time) on the day of the slot...
/** 9am on the rig's clock, on the day of this slot. */
export const remindTime = (start: number) => rigToUnix(rigParts(start).date, REMIND_AT);
// ...to everyone booked by then (book after 9 for later that day and the confirmation is the reminder). If a run is
// missed, they still go out on the next one, until the slot starts.

const parseAll = <T,>(h: Record<string, string>): T[] =>
  Object.values(h).flatMap((v) => { try { return [JSON.parse(v) as T]; } catch { return []; } });

export async function loadSchedule(now = Date.now() / 1000): Promise<{ windows: Window[]; bookings: PublicBooking[] }> {
  const [w, b] = await Promise.all([hashAll(WINDOWS), hashAll(BOOKINGS)]);
  const windows = parseAll<Window>(w).filter((x) => x.end > now).sort((a, z) => a.start - z.start);
  const bookings = parseAll<Booking>(b).filter((x) => x.end > now).sort((a, z) => a.start - z.start).map(pub);
  return { windows, bookings };
}

/** Open one window, or the same window repeated `count` times, `stepDays` apart (1 = daily, 7 = weekly). */
export async function addWindows(start: number, end: number, count = 1, stepDays = 7): Promise<number> {
  if (!(end - start >= SLOT) || end - start > 16 * 3600) throw new Error("A window needs to be 1 to 16 hours long");
  if (end < Date.now() / 1000) throw new Error("That window is already over");
  const n = Math.max(1, Math.min(31, Math.floor(count)));
  const step = stepDays === 1 ? 1 : 7;
  for (let i = 0; i < n; i++) {
    // Same wall-clock time each day/week (an hour shift at a DST change is acceptable here).
    const w: Window = { id: randomUUID(), start: start + i * step * 86400, end: end + i * step * 86400 };
    await hashSet(WINDOWS, w.id, JSON.stringify(w));
  }
  return n;
}

/** Close a window; bookings inside it are cancelled too (returns how many). */
/** Close a window. Bookings inside it are cancelled too, but only when asked (cancelBookings): otherwise it refuses,
 *  so a window can't be closed with someone's booking quietly lost. */
export async function deleteWindow(id: string, cancelBookings = false): Promise<number> {
  const w = parseAll<Window>(await hashAll(WINDOWS)).find((x) => x.id === id);
  if (!w) return 0;
  const inside = parseAll<Booking>(await hashAll(BOOKINGS)).filter((b) => b.start >= w.start && b.end <= w.end);
  if (inside.length && !cancelBookings)
    throw new Error(`That window has ${inside.length} booking(s) (${inside.map((b) => b.name).join(", ")}): cancel them first, or confirm`);
  await hashDel(BOOKINGS, ...inside.map((b) => b.id));
  await hashDel(SLOTS, ...inside.map((b) => String(b.start)));
  await hashDel(WINDOWS, id);
  return inside.length;
}

export async function book(start: number, name: string, driverId: number | null, email: string | null = null): Promise<{ booking: PublicBooking; token: string }> {
  const now = Date.now() / 1000;
  name = name.trim().slice(0, 24);
  if (!name) throw new Error("Pick who's driving");
  if (!Number.isInteger(start) || start + SLOT <= now) throw new Error("That slot has already passed");
  const windows = parseAll<Window>(await hashAll(WINDOWS));
  if (!windows.some((w) => start >= w.start && start + SLOT <= w.end && (start - w.start) % SLOT === 0))
    throw new Error("That time isn't open");
  // Several people can book the same hour (they take turns); just not the same person twice.
  const sameHour = parseAll<Booking>(await hashAll(BOOKINGS)).filter((x) => x.start === start);
  if (sameHour.some((x) => x.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already down for that hour`);
  const token = randomBytes(16).toString("hex");
  const b: Booking = { id: randomUUID(), start, end: start + SLOT, name, driver_id: driverId, created_at: now, token, email };
  await hashSet(BOOKINGS, b.id, JSON.stringify(b));
  return { booking: pub(b), token };
}

/** Cancel with the token the booker got back (kept in their browser / their email link), or as
 *  the admin. Returns the cancelled booking and the booker's email (or null if there wasn't one). */
export async function cancel(id: string, token: string | null, admin: boolean): Promise<{ booking: PublicBooking; email: string | null } | null> {
  const b = parseAll<Booking>(await hashAll(BOOKINGS)).find((x) => x.id === id);
  if (!b) return null;
  if (!admin) {
    const ok = !!token && !!b.token && token.length === b.token.length && timingSafeEqual(Buffer.from(token), Buffer.from(b.token));
    if (!ok) throw new Error("Only the person who booked it (or the organiser) can cancel");
  }
  await hashDel(BOOKINGS, id);
  await hashDel(SLOTS, String(b.start));
  return { booking: pub(b), email: b.email ?? null };
}

/** Bookings due a reminder now (private: with email and cancel token). Marked as reminded, so each
 *  booking gets at most one, even if the timer fires twice. */
export async function takeDueReminders(now = Date.now() / 1000): Promise<{ booking: PublicBooking; email: string; token: string; others: string[] }[]> {
  const all = parseAll<Booking>(await hashAll(BOOKINGS));
  const due = all.filter((b) => {
    if (!b.email || !b.token || b.reminded_at || b.start <= now) return false;
    const at = remindTime(b.start);
    return now >= at && b.created_at < at;
  });
  const out = [];
  for (const b of due) {
    await hashSet(BOOKINGS, b.id, JSON.stringify({ ...b, reminded_at: now }));
    const others = all.filter((x) => x.start === b.start && x.id !== b.id).map((x) => x.name);
    out.push({ booking: pub(b), email: b.email as string, token: b.token as string, others });
  }
  return out;
}

/** Every booking from the last 60 days on (for the organiser's calendar feed). */
export async function allBookings(now = Date.now() / 1000): Promise<PublicBooking[]> {
  return parseAll<Booking>(await hashAll(BOOKINGS)).filter((b) => b.end > now - 60 * 86400).sort((a, z) => a.start - z.start).map(pub);
}
