// app/racing/lib/notify.ts: tell the organiser when practice time is booked or cancelled.
//   - an email per booking (Resend), with a calendar invite (.ics) attached;
//   - a private calendar feed of every booking (/api/racing/schedule/calendar?key=...) to subscribe to once.
// Env: RESEND_API_KEY, RACING_NOTIFY_EMAIL (where to send), RACING_EMAIL_FROM (optional sender),
//      RACING_CALENDAR_KEY (secret in the feed URL). Missing ones just turn that part off.

import { RIG_TZ } from "./rigtime";
import type { PublicBooking } from "./schedule";

const SITE = "https://www.alexandermaat.com";
const when = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { timeZone: RIG_TZ, weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const hm = (t: number) => new Date(t * 1000).toLocaleTimeString("en-US", { timeZone: RIG_TZ, hour: "numeric", minute: "2-digit", timeZoneName: "short" });

// -- iCalendar ---------------------------------------------------------------------------

const icsTime = (t: number) => new Date(t * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

function vevent(b: PublicBooking, status: "CONFIRMED" | "CANCELLED" = "CONFIRMED"): string[] {
  return [
    "BEGIN:VEVENT",
    `UID:${b.id}@racing.alexandermaat.com`,
    `DTSTAMP:${icsTime(Date.now() / 1000)}`,
    `DTSTART:${icsTime(b.start)}`,
    `DTEND:${icsTime(b.end)}`,
    `SUMMARY:${icsText(`Sim practice: ${b.name}`)}`,
    `DESCRIPTION:${icsText(`${b.name} booked an hour on the sim.\n${SITE}/racing/schedule`)}`,
    `URL:${SITE}/racing/schedule`,
    `STATUS:${status}`,
    "END:VEVENT",
  ];
}

export function calendar(bookings: PublicBooking[], method: "PUBLISH" | "REQUEST" = "PUBLISH"): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SimStats//Practice schedule//EN", `METHOD:${method}`,
    "X-WR-CALNAME:Sim practice", "X-PUBLISHED-TTL:PT15M", "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    ...bookings.flatMap((b) => vevent(b)),
    "END:VCALENDAR",
  ].join("\r\n") + "\r\n";
}

// -- email ------------------------------------------------------------------------------

/** Send one email (to the organiser unless `to` is given). Quietly does nothing without a key. */
async function send(subject: string, text: string, ics?: string, to?: string): Promise<void> {
  const key = process.env.RESEND_API_KEY, dest = to || process.env.RACING_NOTIFY_EMAIL;
  if (!key || !dest) return;
  const body: Record<string, unknown> = {
    from: process.env.RACING_EMAIL_FROM || "SimStats <racing@alexandermaat.com>",
    to: [dest], subject, text,
  };
  if (ics) body.attachments = [{ filename: "practice.ics", content: Buffer.from(ics).toString("base64"), content_type: "text/calendar; method=PUBLISH" }];
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) console.error("booking email failed", res.status, (await res.text()).slice(0, 200));
}

const names = (bs: PublicBooking[]) => bs.map((b) => b.name).join(", ").replace(/, ([^,]*)$/, " and $1");

/** To the organiser: who just booked (one email for a group booked together). */
export async function notifyBooked(bs: PublicBooking[]): Promise<void> {
  if (!bs.length) return;
  const b = bs[0];
  await send(
    `Sim booked: ${names(bs)}, ${when(b.start)}`,
    `${names(bs)} booked the sim for practice:\n\n${when(b.start)} – ${hm(b.end)}\n\n` +
      `Open the attached invite to add it to your calendar (or subscribe to the practice calendar once and it's automatic).\n` +
      `Schedule: ${SITE}/racing/schedule\nManage: ${SITE}/racing/admin\n`,
    calendar(bs),
  );
}

/** To the person who's booked: the time, a calendar invite and a link to cancel from any device. */
export async function confirmBooking(b: PublicBooking, email: string, token: string, others: string[] = []): Promise<void> {
  const cancelUrl = `${SITE}/racing/schedule?cancel=${encodeURIComponent(b.id)}&token=${encodeURIComponent(token)}`;
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SimStats//Practice schedule//EN", "METHOD:PUBLISH",
    "BEGIN:VEVENT", `UID:${b.id}@racing.alexandermaat.com`, `DTSTAMP:${icsTime(Date.now() / 1000)}`,
    `DTSTART:${icsTime(b.start)}`, `DTEND:${icsTime(b.end)}`, `SUMMARY:${icsText("Sim practice at Alex's")}`,
    `DESCRIPTION:${icsText(`Your practice hour on the sim.\nCancel: ${cancelUrl}`)}`, `URL:${SITE}/racing/schedule`,
    "STATUS:CONFIRMED", "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n") + "\r\n";
  await send(
    `You're booked on the sim: ${when(b.start)}`,
    `Hey ${b.name}, you're down for an hour on the sim:\n\n${when(b.start)} – ${hm(b.end)}\n` +
      (others.length ? `Also coming: ${others.join(", ")}\n` : "") +
      `\nThe invite is attached so it's in your calendar. Can't make it? Cancel here so someone else can take it:\n${cancelUrl}\n\n` +
      `Schedule: ${SITE}/racing/schedule\n`,
    ics, email,
  );
}

/** To the person booked, about 2 hours before their slot; the organiser gets a copy (without their cancel link). */
export async function remindBooking(b: PublicBooking, email: string, token: string, others: string[] = []): Promise<void> {
  const cancelUrl = `${SITE}/racing/schedule?cancel=${encodeURIComponent(b.id)}&token=${encodeURIComponent(token)}`;
  const subject = `Reminder: sim practice today at ${hm(b.start)}`;
  const text = (cancel: string) =>
    `Hey ${b.name}, quick reminder: you're on the sim today.\n\n${when(b.start)} – ${hm(b.end)}\n` +
    (others.length ? `Also coming: ${others.join(", ")}\n` : "") +
    `\nCan't make it? Cancel here so someone else can take it:\n${cancel}\n\nSee you at the sim,\nAlex\n`;
  await send(subject, text(cancelUrl), undefined, email);
  await send(`Copy: ${subject} (to ${b.name})`,
    `This reminder just went to ${b.name} <${email}>:\n\n---\n\n${text("(their own cancel link)")}`);
}

/** To the organiser when someone cancels their own slot. */
export async function notifyCancelled(b: PublicBooking): Promise<void> {
  await send(
    `Sim booking cancelled: ${b.name}, ${when(b.start)}`,
    `${b.name} cancelled their practice slot:\n\n${when(b.start)} – ${hm(b.end)}\n\n` +
      `It's gone from the practice calendar feed; if you added it from the email invite, delete it there.\n${SITE}/racing/schedule\n`,
  );
}

/** To the person booked, when the organiser removes their slot. */
export async function notifyRemoved(b: PublicBooking, email: string): Promise<void> {
  await send(
    `Sim practice cancelled: ${when(b.start)}`,
    `Hey ${b.name}, your practice hour on the sim was cancelled:\n\n${when(b.start)} – ${hm(b.end)}\n\n` +
      `If it's in your calendar, delete it there. Pick another time: ${SITE}/racing/schedule\n`,
    undefined, email,
  );
}
