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

async function send(subject: string, text: string, ics?: string): Promise<void> {
  const key = process.env.RESEND_API_KEY, to = process.env.RACING_NOTIFY_EMAIL;
  if (!key || !to) return;
  const body: Record<string, unknown> = {
    from: process.env.RACING_EMAIL_FROM || "SimStats <racing@alexandermaat.com>",
    to: [to], subject, text,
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

export async function notifyBooked(b: PublicBooking): Promise<void> {
  await send(
    `Sim booked: ${b.name}, ${when(b.start)}`,
    `${b.name} booked the sim for practice:\n\n${when(b.start)} – ${hm(b.end)}\n\n` +
      `Open the attached invite to add it to your calendar (or subscribe to the practice calendar once and it's automatic).\n` +
      `Schedule: ${SITE}/racing/schedule\nManage: ${SITE}/racing/admin\n`,
    calendar([b]),
  );
}

export async function notifyCancelled(b: PublicBooking): Promise<void> {
  await send(
    `Sim booking cancelled: ${b.name}, ${when(b.start)}`,
    `${b.name} cancelled their practice slot:\n\n${when(b.start)} – ${hm(b.end)}\n\n` +
      `It's gone from the practice calendar feed; if you added it from the email invite, delete it there.\n${SITE}/racing/schedule\n`,
  );
}
